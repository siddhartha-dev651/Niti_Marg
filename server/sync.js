import { XMLParser } from "fast-xml-parser";
import { decode } from "he";

const feeds = {
  // Without reg, PIB redirects according to the server's location, sometimes to an empty feed.
  PIB: "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1&reg=1",
  "Google News": "https://news.google.com/rss/search?" + new URLSearchParams({
    q: 'India ("government scheme" OR "govt scheme" OR yojana OR "PM-KISAN") (eligibility OR launches OR deadline OR applications OR benefits OR subsidy OR beneficiaries OR payment OR registration) when:7d',
    hl: "en-IN", gl: "IN", ceid: "IN:en",
  }),
};

const parser = new XMLParser({
  processEntities: false, parseTagValue: false, isArray: name => name === "item",
});
const scheme = /\b(?:schemes?|yojana|yojna|scholarships?|pensions?|subsid(?:y|ies)|PM[- ]?(?:KISAN|JAY|AY|Vishwakarma)|Ayushman Bharat)\b/i;
const update = /\b(?:eligib\w*|apply|applications?|registr\w*|enrol\w*|deadline|last date|beneficiar\w*|benefits?|instal+ments?|payments?|subsid(?:y|ies)|launch\w*|roll\w* out|extend\w*|expan\w*|announc\w*|revis\w*|increas\w*|grant\w*|payouts?|disburs\w*)\b/i;

async function fetchText(url, timeout) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error("Unavailable source");
  const decoder = new TextDecoder();
  let text = "", bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 2_000_000) throw new Error("Source too large");
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

function clean(value) {
  if (typeof value !== "string") return "";
  return decode(decode(value)).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/[\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, " ").trim();
}

function summarize(description, title) {
  const sentences = description.split(/(?<=[.!?])(?<!\bRs\.)\s+/i).filter(s => s.length >= 15 && s !== title);
  const text = sentences.find(s => /\b(?:eligib\w*|can apply|who may apply)\b/i.test(s))
    || sentences.find(s => update.test(s)) || sentences[0] || title;
  return text.length <= 280 ? text : text.slice(0, 279).replace(/\s+\S*$/, "") + "…";
}

function articleUrl(link, feed) {
  if (typeof link !== "string" || link.length > 1800) return;
  let url;
  try { url = new URL(decode(link)); } catch { return; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return;
  if (/^(www\.)?pib\.gov\.in$/.test(url.hostname)) {
    const id = url.searchParams.get("PRID");
    if (/^\d{1,12}$/.test(id)) {
      return "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=" + id + "&reg=1&lang=1";
    }
  }
  if (feed === "Google News" && url.hostname === "news.google.com" && /^\/(rss\/)?articles\/[\w-]+$/.test(url.pathname)) {
    return "https://news.google.com/rss/articles/" + url.pathname.split("/").pop();
  }
}

async function readFeed([feed, url]) {
  const xml = await fetchText(url, 7000);
  if (/<!DOCTYPE/i.test(xml)) throw new Error("Unexpected document type");
  const channel = parser.parse(xml, true).rss?.channel;
  if (!channel) throw new Error("Missing RSS channel");
  const rows = [];
  for (const item of channel.item || []) {
    const official_url = articleUrl(item.link, feed);
    if (!official_url) continue;
    const publisher = feed === "Google News" && clean(item.source).slice(0, 80);
    let title = clean(item.title);
    if (publisher && title.endsWith(" - " + publisher)) title = title.slice(0, -publisher.length - 3);
    let body = clean(item.description);
    // Google descriptions usually repeat the headline and publisher as linked HTML.
    if (body.startsWith(title)) body = body.slice(title.length).trim();
    if (publisher && body.endsWith(publisher)) body = body.slice(0, -publisher.length).trim();
    body = body.replace(/^[-–—:|\s]+|[-–—:|\s]+$/g, "");
    const topic = title + " " + body;
    if (!title || !scheme.test(topic) || (feed === "Google News" && !update.test(topic))) continue;
    const detail = title.match(/^(.{8,120}?)(?:: |; | – | — )(.{20,})$/);
    if (!body && detail && scheme.test(detail[1])) [, title, body] = detail;
    const date = Date.parse(item.pubDate);
    rows.push({
      title: title.slice(0, 320), summary: summarize(body, title), official_url,
      source: publisher ? feed + " · " + publisher : feed,
      published_at: Number.isFinite(date) ? new Date(date).toISOString() : null,
    });
  }
  return rows;
}

// PIB currently publishes only a title and PRID. Read the release itself for the
// posting time (IST) and an extract. Only fixed-host URLs built from numeric IDs reach here.
async function enrichRelease(row) {
  const html = await fetchText(row.official_url, 3500);
  const posted = /Posted On:\s*(\d{1,2} [a-z]{3} \d{4} \d{1,2}:\d\d)\s*([AP]M)/i.exec(html);
  if (!posted) return;
  const date = Date.parse(posted[1] + " " + posted[2] + " +0530");
  if (Number.isFinite(date)) row.published_at = new Date(date).toISOString();
  const intro = html.slice(posted.index, posted.index + 12000).split(/<table\b/i)[0];
  const text = Array.from(intro.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi), m => clean(m[1])).join(" ");
  if (text) row.summary = summarize(text.replace(/^[A-Za-z ]{2,50}:\s*\d{1,2} [A-Za-z]+ \d{4}\s+/, ""), row.title);
}

export async function syncUpdates(db) {
  const results = await Promise.allSettled(Object.entries(feeds).map(readFeed));
  const failedFeeds = [], unique = new Map();
  for (const [i, result] of results.entries()) {
    if (result.status === "rejected") failedFeeds.push(Object.keys(feeds)[i]);
    else for (const row of result.value) {
      if (!unique.has(row.official_url)) unique.set(row.official_url, row);
    }
  }
  if (failedFeeds.length === results.length) throw new Error("No RSS feeds available");
  const rows = [...unique.values()];
  const releases = rows.filter(r => r.source === "PIB" && !r.published_at).slice(0, 6);
  for (let i = 0; i < releases.length; i += 3) {
    await Promise.allSettled(releases.slice(i, i + 3).map(enrichRelease));
  }
  // A transient release-page failure must not erase a previously extracted date or summary.
  for (const incomplete of [false, true]) {
    const batch = rows.filter(r => (r.published_at === null) === incomplete);
    if (!batch.length) continue;
    const { error } = await db.from("scheme_updates").upsert(batch, {
      onConflict: "official_url", ignoreDuplicates: incomplete,
    });
    if (error) throw new Error("Update write failed");
  }
  return { processed: rows.length, failedFeeds };
}
