import { XMLParser } from "fast-xml-parser";
import { decode } from "he";
import { allowed } from "./sources.js";

const feeds = {
  // Without reg, PIB redirects according to the server's location, sometimes to an empty feed.
  PIB: "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1&reg=1",
};

const officialDomains = ["pib.gov.in", "gov.in", "nic.in"];
const parser = new XMLParser({
  processEntities: false, parseTagValue: false, isArray: name => name === "item",
});
const scheme = /\b(?:schemes?|yojana|yojna|scholarships?|pensions?|subsid(?:y|ies)|PM[- ]?(?:KISAN|JAY|AY|Vishwakarma|MY|FBY|UY|SY|SVANidhi|KSY)|Ayushman Bharat)\b/i;
const update = /\b(?:eligib\w*|apply|applications?|registr\w*|enrol\w*|deadline|last date|beneficiar\w*|benefits?|instal+ments?|payments?|subsid(?:y|ies)|launch\w*|roll\w* out|extend\w*|expan\w*|announc\w*|revis\w*|increas\w*|grant\w*|payouts?|disburs\w*)\b/i;

const hasKey = key => key?.trim() && !key.trim().startsWith("your-");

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

function articleUrl(link) {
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
  return allowed(url.href, false)?.url;
}

async function readFeed([feed, url]) {
  const xml = await fetchText(url, 7000);
  if (/<!DOCTYPE/i.test(xml)) throw new Error("Unexpected document type");
  const channel = parser.parse(xml, true).rss?.channel;
  if (!channel) throw new Error("Missing RSS channel");
  const rows = [];
  for (const item of channel.item || []) {
    const official_url = articleUrl(item.link);
    if (!official_url) continue;
    let title = clean(item.title);
    let body = clean(item.description).replace(/^[-–—:|\s]+|[-–—:|\s]+$/g, "");
    const topic = title + " " + body;
    if (!title || !scheme.test(topic)) continue;
    const detail = title.match(/^(.{8,120}?)(?:: |; | – | — )(.{20,})$/);
    if (!body && detail && scheme.test(detail[1])) [, title, body] = detail;
    const date = Date.parse(item.pubDate);
    rows.push({
      title: title.slice(0, 320),
      summary: summarize(body, title),
      official_url,
      source: feed,
      published_at: Number.isFinite(date) ? new Date(date).toISOString() : null,
    });
  }
  return rows;
}

async function fetchTavilyReleases() {
  if (!hasKey(process.env.SEARCH_API_KEY)) return [];
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.SEARCH_API_KEY.trim(),
    },
    body: JSON.stringify({
      query: "India latest government scheme yojana release subsidy eligibility benefits PIB",
      include_domains: officialDomains,
      include_domains_mode: "restrict",
      max_results: 8,
      search_depth: "basic",
      include_answer: false,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Tavily releases fetch failed (" + response.status + ")");
  }
  const result = await response.json();
  if (!Array.isArray(result.results)) throw new Error("Missing Tavily results");
  const rows = [];
  for (const hit of result.results.slice(0, 8)) {
    const valid = allowed(hit?.url, false);
    if (!valid) continue;
    const title = clean(hit?.title);
    const body = clean(hit?.content);
    const topic = title + " " + body;
    if (!title || !scheme.test(topic)) continue;
    const publishedMs = Date.parse(hit?.published_date || hit?.date || "");
    rows.push({
      title: title.slice(0, 320),
      summary: summarize(body, title),
      official_url: valid.url,
      source: valid.host.endsWith("pib.gov.in") ? "PIB" : valid.host,
      published_at: Number.isFinite(publishedMs) ? new Date(publishedMs).toISOString() : null,
    });
  }
  return rows;
}

// PIB currently publishes only a title and PRID. Read the release itself for the
// posting time (IST) and an extract. Only fixed-host URLs built from numeric IDs reach here.
async function enrichRelease(row) {
  if (!row.official_url.startsWith("https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=")) return;
  const html = await fetchText(row.official_url, 4000);
  const posted = /Posted On:\s*(\d{1,2} [a-z]{3} \d{4} \d{1,2}:\d\d)\s*([AP]M)/i.exec(html);
  if (!posted) return;
  const date = Date.parse(posted[1] + " " + posted[2] + " +0530");
  if (Number.isFinite(date)) row.published_at = new Date(date).toISOString();
  const intro = html.slice(posted.index, posted.index + 12000).split(/<table\b/i)[0];
  const text = Array.from(intro.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi), m => clean(m[1])).join(" ");
  if (text) row.summary = summarize(text.replace(/^[A-Za-z ]{2,50}:\s*\d{1,2} [A-Za-z]+ \d{4}\s+/, ""), row.title);
}

export async function syncUpdates(db) {
  const tasks = [
    ...Object.entries(feeds).map(entry => ({ name: entry[0], run: readFeed(entry) })),
  ];
  if (hasKey(process.env.SEARCH_API_KEY)) {
    tasks.push({ name: "Tavily", run: fetchTavilyReleases() });
  }

  const results = await Promise.allSettled(tasks.map(t => t.run));
  const failedFeeds = [], unique = new Map();
  for (const [i, result] of results.entries()) {
    if (result.status === "rejected") failedFeeds.push(tasks[i].name);
    else for (const row of result.value) {
      const prev = unique.get(row.official_url);
      if (!prev || (!prev.published_at && row.published_at)) {
        unique.set(row.official_url, row);
      }
    }
  }
  if (failedFeeds.length === results.length) throw new Error("No official release feeds available");

  const rows = [...unique.values()];
  const releases = rows.filter(r => r.source === "PIB" && !r.published_at).slice(0, 10);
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
    if (error) {
      console.error("scheme_updates upsert error:", error.message);
      throw new Error("Update write failed");
    }
  }
  return { processed: rows.length, failedFeeds };
}
