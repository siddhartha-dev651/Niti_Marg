import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { decode } from "he";
import { publicGet } from "../server/http.js";

const VALID_CATEGORIES = new Set(["top", "up", "sarkari", "jobs", "economy"]);
const SOURCE_TIMEOUT_MS = 4000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 60 * 1000;
const MAX_RESPONSE_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;
const FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;
const USER_AGENT = "NitiMargNewsBot/1.0 (+https://nitimarg.vercel.app)";

const RSS_FEEDS = {
  newsonair: {
    name: "NewsOnAir",
    url: "https://www.newsonair.gov.in/feed/",
    allowedHosts: ["newsonair.gov.in"],
  },
  ddnews: {
    name: "DD News",
    url: "https://ddnews.gov.in/en/feed/",
    allowedHosts: ["ddnews.gov.in"],
  },
  pib: {
    name: "PIB",
    url: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3",
    allowedHosts: ["pib.gov.in"],
  },
  hinduNational: {
    name: "The Hindu",
    url: "https://www.thehindu.com/news/national/feeder/default.rss",
    allowedHosts: ["thehindu.com"],
  },
  hinduEconomy: {
    name: "The Hindu",
    url: "https://www.thehindu.com/business/Economy/feeder/default.rss",
    allowedHosts: ["thehindu.com"],
  },
};

const CATEGORY_FEEDS = {
  top: [RSS_FEEDS.newsonair, RSS_FEEDS.ddnews, RSS_FEEDS.pib, RSS_FEEDS.hinduNational],
  up: [RSS_FEEDS.newsonair, RSS_FEEDS.ddnews, RSS_FEEDS.pib],
  sarkari: [RSS_FEEDS.pib, RSS_FEEDS.newsonair, RSS_FEEDS.ddnews],
  jobs: [RSS_FEEDS.pib, RSS_FEEDS.newsonair, RSS_FEEDS.hinduNational],
  economy: [RSS_FEEDS.hinduEconomy, RSS_FEEDS.newsonair, RSS_FEEDS.pib],
};

const CATEGORY_FILTERS = {
  up: /\b(?:uttar pradesh|lucknow|prayagraj|varanasi|noida|kanpur|agra|meerut|gorakhpur|ayodhya|up govt|up government|up cm|up cabinet|up police|up scholarship|up board|uppsc|upsssc|uppbpb|yogi)\b/i,
  sarkari: /\b(?:schemes?|yojana|yojna|subsid(?:y|ies)|scholarships?|pensions?|welfare|kalyan|awas|bima|pm[- ]?(?:kisan|jay|ay|awas|fby|uy|sby|jjby|jdy|vishwakarma|surya ghar|svanidhi)|pradhan mantri|mukhyamantri|ayushman|ration card|e-?shram|dbt|beneficiar\w*|cabinet approves|policy|portal|aadhaar|digilocker|epfo)\b/i,
  jobs: /\b(?:jobs?|recruit\w*|vacanc(?:y|ies)|hiring|employment|rozgar|rojgar|bharti|ssc|upsc|rrb|railways?\s+(?:exam|recruit|job)|ibps|sbi\s+(?:po|clerk)|bank\s+exam|admit card|exam\s+date|notification|result|ctet|neet|jee|cut[- ]?off|apprentice)\b/i,
  economy: /\b(?:econom(?:y|ic)|gdp|inflation|cpi|wpi|rbi|repo rate|interest rate|gst|tax|budget|fiscal|rupee|forex|export\w*|import\w*|trade|bank\w*|upi|npci|digital payment|msme|tariff|sensex|nifty|manufacturing|agriculture\s+growth|msp|subsid(?:y|ies)|income tax|epfo)\b/i,
};

const EXCLUDED_DOMAINS = [
  "youtube.com", "youtu.be", "facebook.com", "instagram.com", "x.com",
  "twitter.com", "reddit.com", "quora.com", "pinterest.com", "linkedin.com",
  "t.me", "telegram.me", "whatsapp.com", "tiktok.com", "wikipedia.org",
];

const TRACKING_PARAMS = new Set([
  "oc", "ref", "ref_src", "src", "source", "output", "amp", "fbclid", "gclid",
  "guccounter", "guce_referrer", "ns_mchannel", "ns_source", "ns_campaign",
]);

const PUBLISHER_NAMES = new Map([
  ["pib.gov.in", "PIB"],
  ["ddnews.gov.in", "DD News"],
  ["newsonair.gov.in", "NewsOnAir"],
  ["thehindu.com", "The Hindu"],
  ["indianexpress.com", "Indian Express"],
  ["newindianexpress.com", "New Indian Express"],
  ["economictimes.indiatimes.com", "Economic Times"],
  ["timesofindia.indiatimes.com", "Times of India"],
  ["navbharattimes.indiatimes.com", "Navbharat Times"],
  ["hindustantimes.com", "Hindustan Times"],
  ["livemint.com", "LiveMint"],
  ["business-standard.com", "Business Standard"],
  ["ndtv.com", "NDTV"],
  ["news18.com", "News18"],
  ["indiatoday.in", "India Today"],
  ["moneycontrol.com", "Moneycontrol"],
  ["financialexpress.com", "Financial Express"],
  ["amarujala.com", "Amar Ujala"],
  ["jagran.com", "Dainik Jagran"],
  ["livehindustan.com", "Live Hindustan"],
  ["bhaskar.com", "Dainik Bhaskar"],
  ["aninews.in", "ANI News"],
  ["ptinews.com", "PTI News"],
  ["deccanherald.com", "Deccan Herald"],
  ["tribuneindia.com", "The Tribune"],
  ["abplive.com", "ABP Live"],
  ["aajtak.in", "Aaj Tak"],
  ["zeenews.india.com", "Zee News"],
  ["firstpost.com", "Firstpost"],
  ["etvbharat.com", "ETV Bharat"],
]);

const PUBLISHER_SUFFIX = /\s+(?:[-–—|])\s+(?:the\s+)?(?:hindu|indian express|new indian express|times of india|toi|economic times|et|hindustan times|ht|mint|livemint|business standard|ndtv|news18|india today|moneycontrol|financial express|amar ujala|dainik jagran|jagran|live hindustan|dainik bhaskar|aaj tak|zee news|ani(?: news)?|pti(?: news)?|dd news|air news|newsonair|pib|abp live|deccan herald|tribune(?: india)?|etv bharat|navbharat times|firstpost)\s*$/i;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  processEntities: false,
  parseTagValue: false,
  isArray: name => name === "item" || name === "entry" || name === "media:content" || name === "media:thumbnail",
});

// Per-category warm cache (avoids hammering RSS feeds & Tavily credits).
const categoryCache = new Map();

export function resetLiveNewsCache() {
  categoryCache.clear();
}

function parseLimit(raw) {
  if (raw === undefined || raw === null || raw === "") return 20;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return 20;
  return Math.min(50, Math.max(1, Number.parseInt(text, 10)));
}

function getTavilyKey() {
  const key = (process.env.SEARCH_API_KEY || process.env.TAVILY_API_KEY || "").trim();
  return key && !key.startsWith("your-") ? key : "";
}

function textOf(value) {
  if (typeof value === "string") return value;
  if (value && typeof value["#text"] === "string") return value["#text"];
  return "";
}

function cleanText(value) {
  if (typeof value !== "string") return "";
  return decode(decode(value))
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/[\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, " ")
    .trim();
}

function truncateSummary(raw, title) {
  const cleaned = cleanText(raw).replace(/^[-–—:|\s]+|[-–—:|\s]+$/g, "");
  if (!cleaned || cleaned === title) return "";
  return cleaned.length <= 260 ? cleaned : cleaned.slice(0, 259).replace(/\s+\S*$/, "") + "…";
}

function stripPublisherSuffix(title, sourceName = "") {
  let out = title.trim();
  if (sourceName) {
    const escaped = sourceName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp("\\s+[-–—|]\\s+" + escaped + "\\s*$", "i"), "");
  }
  return out.replace(PUBLISHER_SUFFIX, "").trim();
}

function safeHttpsUrl(raw, upgradeHttp = false) {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  let value = decode(raw).trim();
  if (upgradeHttp && value.startsWith("http://")) {
    value = "https://" + value.slice(7);
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  try {
    if (/(?:https?:|\/\/|\\)/i.test(decodeURIComponent(url.pathname + url.search))) return null;
  } catch {
    return null;
  }
  return url.href;
}

function canonicalArticleUrl(raw) {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  let url;
  try {
    url = new URL(decode(raw).trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return null;
  const bare = url.hostname.toLowerCase().replace(/^www\./, "");
  if (bare === "pib.gov.in") {
    const prid = url.searchParams.get("PRID");
    if (/^\d{1,12}$/.test(prid || "")) {
      return `https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=${prid}&reg=1&lang=1`;
    }
  }
  return safeHttpsUrl(url.href, true);
}

function normalizeDedupUrl(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^(?:www|amp)\./, "");
    if (host === "pib.gov.in") {
      const prid = url.searchParams.get("PRID");
      if (/^\d{1,12}$/.test(prid || "")) return "pib:" + prid;
    }
    for (const key of [...url.searchParams.keys()]) {
      if (key.toLowerCase().startsWith("utm_") || TRACKING_PARAMS.has(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }
    const sortedParams = [...url.searchParams.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join("&");
    const pathname = url.pathname.replace(/\/amp\/?$/i, "").replace(/\/+$/, "").toLowerCase() || "/";
    return host + pathname + (sortedParams ? "?" + sortedParams : "");
  } catch {
    return String(raw || "").trim().toLowerCase();
  }
}

function normalizeDedupTitle(title) {
  return stripPublisherSuffix(cleanText(title))
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

function sourceNameForUrl(rawUrl, fallback = "News") {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    if (PUBLISHER_NAMES.has(host)) return PUBLISHER_NAMES.get(host);
    for (const [domain, label] of PUBLISHER_NAMES) {
      if (host.endsWith("." + domain)) return label;
    }
    return host || fallback;
  } catch {
    return fallback;
  }
}

function parseIsoTimestamp(value) {
  if (typeof value !== "string") return null;
  const raw = cleanText(value);
  if (!raw) return null;
  const ms = Date.parse(raw.replace(/\bIST\b/i, "+0530"));
  if (!Number.isFinite(ms) || ms < Date.UTC(2020, 0, 1) || ms > Date.now() + FUTURE_SKEW_MS) {
    return null;
  }
  return new Date(ms).toISOString();
}

function extractImageUrl(item, rawHtmlBody = "") {
  const mediaContents = Array.isArray(item?.["media:content"]) ? item["media:content"] : [];
  for (const media of mediaContents) {
    const url = safeHttpsUrl(media?.["@_url"]);
    if (url) return url;
  }
  const thumbs = Array.isArray(item?.["media:thumbnail"]) ? item["media:thumbnail"] : [];
  for (const thumb of thumbs) {
    const url = safeHttpsUrl(thumb?.["@_url"]);
    if (url) return url;
  }
  const enclosure = item?.enclosure;
  if (enclosure && typeof enclosure === "object") {
    const encType = String(enclosure["@_type"] || "").toLowerCase();
    const encUrl = String(enclosure["@_url"] || "");
    if (encType.startsWith("image/") || /\.(?:jpe?g|png|webp)(?:\?|$)/i.test(encUrl)) {
      const url = safeHttpsUrl(encUrl);
      if (url) return url;
    }
  }
  if (rawHtmlBody) {
    const decoded = decode(rawHtmlBody);
    const imgMatch = /<img\b[^>]*\bsrc=["'](https:\/\/[^"'<>]+)["']/i.exec(decoded);
    if (imgMatch) return safeHttpsUrl(imgMatch[1]);
  }
  return null;
}

function isAllowedRedirectHost(host, allowedHosts) {
  const bare = String(host || "").toLowerCase().replace(/^www\./, "");
  return allowedHosts.some(domain => bare === domain || bare.endsWith("." + domain));
}

async function fetchXmlWithSafeRedirects(feed, timeoutMs = SOURCE_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;
  let currentUrl = feed.url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const remaining = deadline - Date.now();
    if (remaining <= 50) throw new Error("Feed timed out");
    const response = await fetch(currentUrl, {
      redirect: "manual",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
      },
      signal: AbortSignal.timeout(remaining),
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || hop === MAX_REDIRECTS) throw new Error("Too many redirects");
      const next = new URL(location, currentUrl);
      if (next.protocol !== "https:" || next.username || next.password || next.port ||
          !isAllowedRedirectHost(next.hostname, feed.allowedHosts)) {
        throw new Error("Disallowed redirect");
      }
      currentUrl = next.href;
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Feed HTTP ${response.status}`);
    }
    if (!response.body) return "";
    const decoder = new TextDecoder();
    let text = "";
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > MAX_RESPONSE_BYTES) throw new Error("Feed too large");
      text += decoder.decode(chunk, { stream: true });
    }
    return text + decoder.decode();
  }
  throw new Error("Too many redirects");
}

function getAtomLink(linkField) {
  if (typeof linkField === "string") return linkField;
  if (Array.isArray(linkField)) {
    const alt = linkField.find(l => l?.["@_rel"] === "alternate" && l?.["@_href"]) || linkField[0];
    return typeof alt === "string" ? alt : alt?.["@_href"] || "";
  }
  if (linkField && typeof linkField === "object") return linkField["@_href"] || textOf(linkField);
  return "";
}

async function fetchRssFeed(feed, category) {
  const xml = await fetchXmlWithSafeRedirects(feed, SOURCE_TIMEOUT_MS);
  if (/<!DOCTYPE/i.test(xml)) throw new Error("Unexpected DOCTYPE");
  const doc = parser.parse(xml, true);
  const items = doc?.rss?.channel?.item || doc?.feed?.entry || [];
  if (!Array.isArray(items) || !items.length) return [];

  const filterRegex = CATEGORY_FILTERS[category];
  const articles = [];
  for (const item of items.slice(0, 30)) {
    const rawLink = getAtomLink(item?.link);
    const sourceUrl = canonicalArticleUrl(rawLink);
    if (!sourceUrl) continue;

    const rawTitle = cleanText(textOf(item?.title));
    const title = stripPublisherSuffix(rawTitle, feed.name).slice(0, 280);
    if (!title) continue;

    const rawBody = textOf(item?.["content:encoded"]) || textOf(item?.description) || textOf(item?.summary);
    const summary = truncateSummary(rawBody, title);

    if (filterRegex && !filterRegex.test(`${title} ${summary}`)) continue;

    const publishedAt = parseIsoTimestamp(textOf(item?.pubDate) || textOf(item?.updated) || textOf(item?.published));
    const imageUrl = extractImageUrl(item, rawBody);

    articles.push({
      id: createHash("sha256").update(normalizeDedupUrl(sourceUrl)).digest("hex").slice(0, 16),
      title,
      summary,
      sourceName: feed.name,
      sourceUrl,
      imageUrl,
      category,
      publishedAt,
    });
  }
  return articles;
}

function tavilyQueryForCategory(category) {
  const year = new Date().getUTCFullYear();
  switch (category) {
    case "up":
      return `Uttar Pradesh UP government policy civic news Lucknow ${year}`;
    case "sarkari":
      return `India sarkari yojana government scheme cabinet policy announcement ${year}`;
    case "jobs":
      return `India government jobs recruitment notification SSC UPSC RRB ${year}`;
    case "economy":
      return `India economy RBI GST budget inflation UPI policy news ${year}`;
    default:
      return `India government policy civic utility news ${year}`;
  }
}

async function fetchTavilyNews(category) {
  const apiKey = getTavilyKey();
  if (!apiKey) return [];
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + apiKey,
    },
    body: JSON.stringify({
      query: tavilyQueryForCategory(category),
      topic: "news",
      days: 2,
      max_results: 10,
      search_depth: "basic",
      include_answer: false,
      exclude_domains: EXCLUDED_DOMAINS,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Tavily HTTP ${response.status}`);
  }
  const payload = await response.json();
  if (!Array.isArray(payload?.results)) return [];

  const articles = [];
  for (const hit of payload.results.slice(0, 10)) {
    const sourceUrl = canonicalArticleUrl(hit?.url);
    if (!sourceUrl) continue;
    const sourceName = sourceNameForUrl(sourceUrl, "News");
    const title = stripPublisherSuffix(cleanText(textOf(hit?.title)), sourceName).slice(0, 280);
    if (!title) continue;
    const summary = truncateSummary(textOf(hit?.content), title);
    const publishedAt = parseIsoTimestamp(textOf(hit?.published_date) || textOf(hit?.date));
    const imageUrl = safeHttpsUrl(typeof hit?.image === "string" ? hit.image : null);

    articles.push({
      id: createHash("sha256").update(normalizeDedupUrl(sourceUrl)).digest("hex").slice(0, 16),
      title,
      summary,
      sourceName,
      sourceUrl,
      imageUrl,
      category,
      publishedAt,
    });
  }
  return articles;
}

function preferArticle(a, b) {
  const aHost = new URL(a.sourceUrl).hostname.toLowerCase();
  const bHost = new URL(b.sourceUrl).hostname.toLowerCase();
  const aOfficial = /\.?(?:gov|nic)\.in$/i.test(aHost) ? 1 : 0;
  const bOfficial = /\.?(?:gov|nic)\.in$/i.test(bHost) ? 1 : 0;
  if (aOfficial !== bOfficial) return aOfficial > bOfficial;
  const aPib = /(?:^|\.)pib\.gov\.in$/i.test(aHost) ? 1 : 0;
  const bPib = /(?:^|\.)pib\.gov\.in$/i.test(bHost) ? 1 : 0;
  if (aPib !== bPib) return aPib > bPib;
  const aDate = a.publishedAt ? Date.parse(a.publishedAt) : 0;
  const bDate = b.publishedAt ? Date.parse(b.publishedAt) : 0;
  if (aDate !== bDate) return aDate > bDate;
  const aImg = a.imageUrl ? 1 : 0;
  const bImg = b.imageUrl ? 1 : 0;
  if (aImg !== bImg) return aImg > bImg;
  return (a.summary?.length || 0) >= (b.summary?.length || 0);
}

function dedupeArticles(candidates) {
  const kept = [];
  for (const article of candidates) {
    const urlKey = normalizeDedupUrl(article.sourceUrl);
    const titleKey = normalizeDedupTitle(article.title);
    const matches = [];
    for (let i = 0; i < kept.length; i++) {
      const existing = kept[i];
      if (existing.urlKey === urlKey || (titleKey && existing.titleKey === titleKey)) {
        matches.push(i);
      }
    }
    if (!matches.length) {
      kept.push({ article: { ...article }, urlKey, titleKey });
      continue;
    }
    let winner = { article: { ...article }, urlKey, titleKey };
    let fallbackDate = article.publishedAt;
    let fallbackImage = article.imageUrl;
    for (const idx of matches) {
      const prev = kept[idx];
      if (!fallbackDate && prev.article.publishedAt) fallbackDate = prev.article.publishedAt;
      if (!fallbackImage && prev.article.imageUrl) fallbackImage = prev.article.imageUrl;
      if (preferArticle(prev.article, winner.article)) {
        winner = { article: { ...prev.article }, urlKey: prev.urlKey, titleKey: prev.titleKey };
      }
    }
    if (!winner.article.publishedAt && fallbackDate) winner.article.publishedAt = fallbackDate;
    if (!winner.article.imageUrl && fallbackImage) winner.article.imageUrl = fallbackImage;
    kept[matches[0]] = winner;
    for (let j = matches.length - 1; j >= 1; j--) kept.splice(matches[j], 1);
  }
  return kept.map(entry => entry.article);
}

function sortByPublishedDesc(articles) {
  return [...articles].sort((a, b) => {
    const aTime = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const bTime = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return bTime - aTime;
  });
}

async function collectCategoryNews(category, limit) {
  const feeds = CATEGORY_FEEDS[category] || CATEGORY_FEEDS.top;
  const shouldAlwaysSupplement = category === "up" || category === "sarkari";
  const tasks = feeds.map(feed => fetchRssFeed(feed, category));
  if (shouldAlwaysSupplement && getTavilyKey()) {
    tasks.push(fetchTavilyNews(category));
  }

  const results = await Promise.allSettled(tasks);
  let succeeded = 0;
  let collected = [];
  for (const result of results) {
    if (result.status === "fulfilled") {
      succeeded++;
      collected.push(...result.value);
    }
  }

  // Fallback to Tavily News (days: 2) when RSS returns too few articles for other categories.
  if (!shouldAlwaysSupplement && getTavilyKey() && dedupeArticles(collected).length < Math.min(5, limit)) {
    try {
      const supplemental = await fetchTavilyNews(category);
      succeeded++;
      collected.push(...supplemental);
    } catch {
      // Non-fatal: return whatever RSS yielded.
    }
  }

  if (succeeded === 0 && collected.length === 0) {
    throw new Error("All news sources unavailable");
  }

  return sortByPublishedDesc(dedupeArticles(collected));
}

export default async function liveNews(req, res) {
  if (!publicGet(req, res)) return;

  const category = String(req.query?.category ?? "top").trim().toLowerCase() || "top";
  if (!VALID_CATEGORIES.has(category)) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(400).json({ ok: false, error: "invalid_category" });
  }

  const limit = parseLimit(req.query?.limit);
  const bypassCache = String(req.query?.refresh || "").toLowerCase() === "true";
  const now = Date.now();
  const cached = categoryCache.get(category);

  const canServeCached = cached && (
    (!bypassCache && (now - cached.fetchedAt) < CACHE_TTL_MS) ||
    (bypassCache && (now - cached.fetchedAt) < REFRESH_COOLDOWN_MS)
  );

  let entry = cached;
  if (!canServeCached) {
    try {
      const articles = await collectCategoryNews(category, limit);
      entry = {
        fetchedAt: Date.now(),
        lastSyncedAt: new Date().toISOString(),
        articles,
      };
      categoryCache.set(category, entry);
    } catch (err) {
      console.error("Failed to fetch live news:", err?.message || err);
      if (!cached) {
        res.setHeader("Cache-Control", "no-store");
        return res.status(503).json({ ok: false, error: "news_unavailable" });
      }
      entry = cached;
    }
  }

  const items = entry.articles.slice(0, limit);
  res.setHeader(
    "Cache-Control",
    bypassCache
      ? "no-store, no-cache, must-revalidate"
      : "s-maxage=900, stale-while-revalidate=300"
  );
  return res.status(200).json({
    ok: true,
    lastSyncedAt: entry.lastSyncedAt,
    category,
    count: items.length,
    articles: items,
  });
}
