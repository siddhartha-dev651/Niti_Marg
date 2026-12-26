import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { decode } from "he";
import { database } from "./db.js";
import { cosineSimilarity, embedTexts, hasHfToken } from "./hf.js";

export const PIB_RSS_URL = "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3";
export const PIB_RSS_URLS = [
  { name: "PIB", url: PIB_RSS_URL },
  { name: "PIB Regional", url: "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=1&reg=1" },
];
export const SIMILARITY_DEDUP_THRESHOLD = 0.88;
export const MAX_AGE_DAYS = 45;
export const MAX_AGE_MS = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;
export const SYNC_COOLDOWN_MS = 10 * 60 * 1000;
export const STALE_REFRESH_COOLDOWN_MS = 30 * 1000;
export const LIVE_SYNC_TIMEOUT_MS = 12000;
export const TAVILY_NEWS_DAYS = 5;

const RETRY_BACKOFF_MS = 45 * 1000;
const SOURCE_TIMEOUT_MS = 4500;
const FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;
const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 2_000_000;

const USER_AGENT = "NitiMargBot/1.0 (+https://nitimarg.vercel.app)";
const EXCLUDED_DOMAINS = [
  "youtube.com", "youtu.be", "facebook.com", "instagram.com", "x.com",
  "twitter.com", "reddit.com", "quora.com", "pinterest.com", "linkedin.com",
  "t.me", "telegram.me", "whatsapp.com", "tiktok.com", "wikipedia.org",
];

const PUBLISHER_NAMES = new Map([
  ["pib.gov.in", "PIB"],
  ["ddnews.gov.in", "DD News"],
  ["newsonair.gov.in", "AIR News"],
  ["thehindu.com", "The Hindu"],
  ["indianexpress.com", "Indian Express"],
  ["newindianexpress.com", "New Indian Express"],
  ["economictimes.indiatimes.com", "Economic Times"],
  ["timesofindia.indiatimes.com", "Times of India"],
  ["navbharattimes.indiatimes.com", "Navbharat Times"],
  ["maharashtratimes.com", "Maharashtra Times"],
  ["indiatimes.com", "IndiaTimes"],
  ["hindustantimes.com", "Hindustan Times"],
  ["livemint.com", "LiveMint"],
  ["business-standard.com", "Business Standard"],
  ["businesstoday.in", "Business Today"],
  ["ndtv.com", "NDTV"],
  ["news18.com", "News18"],
  ["indiatoday.in", "India Today"],
  ["indiatvnews.com", "India TV"],
  ["moneycontrol.com", "Moneycontrol"],
  ["financialexpress.com", "Financial Express"],
  ["deccanherald.com", "Deccan Herald"],
  ["deccanchronicle.com", "Deccan Chronicle"],
  ["tribuneindia.com", "The Tribune"],
  ["amarujala.com", "Amar Ujala"],
  ["jagran.com", "Dainik Jagran"],
  ["livehindustan.com", "Live Hindustan"],
  ["bhaskar.com", "Dainik Bhaskar"],
  ["aajtak.in", "Aaj Tak"],
  ["zeenews.india.com", "Zee News"],
  ["zeebiz.com", "Zee Business"],
  ["abplive.com", "ABP Live"],
  ["news24online.com", "News24"],
  ["aninews.in", "ANI News"],
  ["ptinews.com", "PTI News"],
  ["firstpost.com", "Firstpost"],
  ["theprint.in", "ThePrint"],
  ["scroll.in", "Scroll"],
  ["outlookindia.com", "Outlook India"],
  ["cnbctv18.com", "CNBC-TV18"],
  ["telegraphindia.com", "The Telegraph"],
  ["oneindia.com", "OneIndia"],
  ["india.com", "India.com"],
  ["dnaindia.com", "DNA India"],
  ["freepressjournal.in", "Free Press Journal"],
  ["thestatesman.com", "The Statesman"],
  ["dailypioneer.com", "The Pioneer"],
  ["theweek.in", "The Week"],
  ["etvbharat.com", "ETV Bharat"],
  ["lokmat.com", "Lokmat"],
  ["loksatta.com", "Loksatta"],
  ["prabhatkhabar.com", "Prabhat Khabar"],
  ["patrika.com", "Patrika"],
  ["naidunia.com", "NaiDunia"],
  ["punjabkesari.in", "Punjab Kesari"],
  ["mathrubhumi.com", "Mathrubhumi"],
  ["onmanorama.com", "Onmanorama"],
  ["thenewsminute.com", "The News Minute"],
  ["telanganatoday.com", "Telangana Today"],
  ["assamtribune.com", "Assam Tribune"],
  ["greaterkashmir.com", "Greater Kashmir"],
  ["dailyexcelsior.com", "Daily Excelsior"],
  ["orissapost.com", "OrissaPOST"],
  ["timesnownews.com", "Times Now"],
  ["goodreturns.in", "GoodReturns"],
  ["republicworld.com", "Republic World"],
  ["swarajyamag.com", "Swarajya"],
  ["anandabazar.com", "Anandabazar Patrika"],
  ["news.google.com", "Google News"],
]);

const TRUSTED_NEWS_HOSTS = [...PUBLISHER_NAMES.keys()];

const TRACKING_PARAMS = new Set([
  "oc", "ref", "ref_src", "src", "source", "output", "amp", "fbclid", "gclid",
  "guccounter", "guce_referrer", "ns_mchannel", "ns_source", "ns_campaign",
]);

const CENTRAL_PORTAL_HOSTS = [
  "pib.gov.in", "ddnews.gov.in", "newsonair.gov.in", "myscheme.gov.in",
  "india.gov.in", "pmkisan.gov.in", "pmaymis.gov.in", "pmfby.gov.in",
  "pmsuryaghar.gov.in", "pmvishwakarma.gov.in", "beneficiary.nha.gov.in",
  "scholarships.gov.in", "uidai.gov.in", "digilocker.gov.in", "epfindia.gov.in",
  "ssc.gov.in", "upsc.gov.in", "eshram.gov.in", "nrega.nic.in",
];

const STATE_MATCHERS = [
  ["Andhra Pradesh", /\b(?:andhra pradesh|amaravati|annadata sukhibhava|thalliki vandanam|ap\.gov\.in)\b/i],
  ["Arunachal Pradesh", /\b(?:arunachal pradesh|itanagar|arunachalpradesh\.gov\.in)\b/i],
  ["Assam", /\b(?:assam|guwahati|orunodoi|assam\.gov\.in)\b/i],
  ["Bihar", /\b(?:bihar|patna|bpsc|bihar\.gov\.in)\b/i],
  ["Chhattisgarh", /\b(?:chhattisgarh|raipur|mahatari vandan|cgstate\.gov\.in|chhattisgarh\.gov\.in)\b/i],
  ["Delhi", /(?<!new\s)\b(?:delhi govt|delhi government|delhi cm|delhi chief minister|delhi cabinet|delhi state|delhi scheme|delhi yojana|delhi portal|nct of delhi|delhi\.gov\.in|edistrict\.delhigovt)\b/i],
  ["Goa", /\b(?:goa|panaji|goa\.gov\.in)\b/i],
  ["Gujarat", /\b(?:gujarat|gandhinagar|ahmedabad|gujarat\.gov\.in)\b/i],
  ["Haryana", /\b(?:haryana|lado lakshmi|haryana\.gov\.in)\b/i],
  ["Himachal Pradesh", /\b(?:himachal pradesh|himachal|shimla|himachal\.nic\.in|hp\.gov\.in)\b/i],
  ["Jammu & Kashmir", /\b(?:jammu\s*(?:&|and)\s*kashmir|j&k|srinagar|jk\.gov\.in)\b/i],
  ["Jharkhand", /\b(?:jharkhand|ranchi|maiya samman|jharkhand\.gov\.in)\b/i],
  ["Karnataka", /\b(?:karnataka|bengaluru|gruha lakshmi|yuva nidhi|gruha jyothi|anna bhagya|karnataka\.gov\.in)\b/i],
  ["Kerala", /\b(?:kerala|thiruvananthapuram|kerala\.gov\.in)\b/i],
  ["Ladakh", /\b(?:ladakh|leh|ladakh\.gov\.in)\b/i],
  ["Madhya Pradesh", /\b(?:madhya pradesh|bhopal|ladli behna|mp\.gov\.in)\b/i],
  ["Maharashtra", /\b(?:maharashtra|mumbai|ladki bahin|majhi ladki|maharashtra\.gov\.in)\b/i],
  ["Manipur", /\b(?:manipur|imphal|manipur\.gov\.in)\b/i],
  ["Meghalaya", /\b(?:meghalaya|shillong|meghalaya\.gov\.in)\b/i],
  ["Mizoram", /\b(?:mizoram|aizawl|mizoram\.gov\.in)\b/i],
  ["Nagaland", /\b(?:nagaland|kohima|nagaland\.gov\.in)\b/i],
  ["Odisha", /\b(?:odisha|orissa|bhubaneswar|subhadra yojana|odisha\.gov\.in)\b/i],
  ["Puducherry", /\b(?:puducherry|pondicherry|py\.gov\.in)\b/i],
  ["Punjab", /\b(?:punjab|amritsar|ludhiana|punjab\.gov\.in)\b/i],
  ["Rajasthan", /\b(?:rajasthan|jaipur|rajasthan\.gov\.in)\b/i],
  ["Sikkim", /\b(?:sikkim|gangtok|sikkim\.gov\.in)\b/i],
  ["Tamil Nadu", /\b(?:tamil nadu|chennai|kalaignar|magalir urimai|tn\.gov\.in)\b/i],
  ["Telangana", /\b(?:telangana|hyderabad|rythu bharosa|indiram{1,2}a|mahalakshmi scheme|telangana\.gov\.in)\b/i],
  ["Tripura", /\b(?:tripura|agartala|tripura\.gov\.in)\b/i],
  ["Uttarakhand", /\b(?:uttarakhand|dehradun|uk\.gov\.in|uttarakhand\.gov\.in)\b/i],
  ["West Bengal", /\b(?:west bengal|kolkata|lakshmir bhandar|kanyashree|yuvasathi|wb\.gov\.in)\b/i],
];

const UP_REGEX = /\b(?:uttar pradesh|lucknow|prayagraj|varanasi|noida|kanpur|yogi adityanath|up govt|up government|up cm|up chief minister|up cabinet|up state|up scheme|up yojana|up yojna|up scholarship|up police|up pension|up kisan|up anudan|up bharti|up portal|kanya sumangala|abhyudaya|uppsc|uppbpb|upsssc|sspy-up|agridarshan\.up|edistrict\.up|mksy\.up)\b/i;
const DEADLINE_REGEX = /\b(?:last date|deadline|apply by|apply before|extended (?:till|until|to|by)|registration closes|closes on|closing date|window closes|final date|last day to apply|due date|cut[- ]?off date|portal closes|application ends|applications? close)\b/i;
const CENTRAL_REGEX = /\b(?:central govt|central government|union cabinet|union government|government of india|govt of india|pradhan mantri|pm[- ]?(?:kisan|jay|ay|awas|fby|uy|sby|jjby|jdy|mvy|kvy|svanidhi|vishwakarma|surya ghar|sym|egp|ksy)|atal pension|ayushman bharat|sukanya samriddhi|kisan credit card|national scholarship|ministry of|centre launches|centre approves|cabinet approves|pan[- ]india|nationwide|across india)\b/i;

const SCHEME_OR_DEADLINE = /\b(?:schemes?|yojana|yojna|scholarships?|chhatravritti|pensions?|subsid(?:y|ies)|anudan|grants?|welfare|kalyan|awas|aawas|bima|samman nidhi|instal+ments?|ration card|e-?shram|atal pension|ayushman|pradhan mantri|mukhyamantri|pm[- ]?(?:kisan|jay|ay|awas|fby|uy|sby|jjby|jdy|mvy|kvy|svanidhi|vishwakarma|surya ghar|sym|egp|ksy|my)|kisan credit card|kcc|mudra|ujjwala|sukanya|ladli|ladki|kanya sumangala|lakhpati didi|subhadra|mahatari|gruha lakshmi|last date|deadline|apply by|registration|cabinet|notification|initiative|mission|abhiyan|portal|beneficiar\w*|programme|program|stipend|relief)\b/i;
const UPDATE_VERB = /\b(?:eligib\w*|apply|applications?|registr\w*|enrol\w*|deadline|last date|beneficiar\w*|benefits?|instal+ments?|payments?|subsid(?:y|ies)|launch\w*|roll\w* out|extend\w*|expan\w*|announc\w*|revis\w*|increas\w*|grant\w*|payouts?|disburs\w*|approv\w*|open\w*)\b/i;

const PUBLISHER_SUFFIX = /\s+(?:[-–—|])\s+(?:the\s+)?(?:hindu|indian express|new indian express|times of india|toi|economic times|et|hindustan times|ht|mint|livemint|business standard|business today|ndtv|news18|india today|india tv|moneycontrol|financial express|amar ujala|dainik jagran|jagran|live hindustan|dainik bhaskar|aaj tak|zee news|zee business|ani(?: news)?|pti(?: news)?|dd news|air news|pib|abp live|oneindia|cnbc[- ]?tv18|deccan herald|deccan chronicle|tribune(?: india)?|etv bharat|times now|navbharat times|google news|india\.com|firstpost|print|scroll|outlook india|telegraph india|states?man|pioneer|week|freepressjournal|dna india|republic world)\s*$/i;

const parser = new XMLParser({
  processEntities: false,
  parseTagValue: false,
  isArray: name => name === "item",
});

// In-memory cooldown & singleflight state (protects Tavily credits on warm serverless instances).
let lastSyncSuccessAt = 0;
let lastSyncAttemptAt = 0;
let lastSyncFailed = false;
let inFlightSync = null;

export function resetSyncState() {
  lastSyncSuccessAt = 0;
  lastSyncAttemptAt = 0;
  lastSyncFailed = false;
  inFlightSync = null;
}

const hasKey = key => typeof key === "string" && key.trim().length > 0 && !key.trim().startsWith("your-");
const getTavilyKey = () => (hasKey(process.env.SEARCH_API_KEY) ? process.env.SEARCH_API_KEY : hasKey(process.env.TAVILY_API_KEY) ? process.env.TAVILY_API_KEY : "").trim();

const textOf = value => {
  if (typeof value === "string") return value;
  if (value && typeof value["#text"] === "string") return value["#text"];
  return "";
};

function clean(value) {
  if (typeof value !== "string") return "";
  return decode(decode(value))
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/[\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, " ")
    .trim();
}

function stripPublisherSuffix(title, sourceName = "") {
  let out = title.trim();
  if (sourceName) {
    const escaped = sourceName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp("\\s+[-–—|]\\s+" + escaped + "\\s*$", "i"), "");
  }
  return out.replace(PUBLISHER_SUFFIX, "").trim();
}

function summarize(description, title) {
  const sentences = description
    .split(/(?<=[.!?])(?<!\bRs\.)\s+/i)
    .filter(s => s.length >= 15 && s !== title);
  const text = sentences.find(s => /\b(?:eligib\w*|can apply|who may apply|last date|deadline)\b/i.test(s))
    || sentences.find(s => UPDATE_VERB.test(s))
    || sentences[0]
    || title;
  return text.length <= 280 ? text : text.slice(0, 279).replace(/\s+\S*$/, "") + "…";
}

function isOfficialHost(host) {
  return /^(?:[a-z\d-]+\.)*(?:gov|nic)\.in$/i.test(host);
}

function isTrustedNewsHost(host) {
  return TRUSTED_NEWS_HOSTS.some(domain => host === domain || host.endsWith("." + domain));
}

function sourceNameForHost(host) {
  const bare = String(host || "").toLowerCase().replace(/^www\./, "");
  if (PUBLISHER_NAMES.has(bare)) return PUBLISHER_NAMES.get(bare);
  for (const [domain, label] of PUBLISHER_NAMES) {
    if (bare.endsWith("." + domain)) {
      return isOfficialHost(bare) ? bare : label;
    }
  }
  return bare || "Official Source";
}

function parseUrlHost(raw) {
  try {
    return new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function parseIsoTimestamp(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    return ms > Date.UTC(1990, 0, 1) ? new Date(ms).toISOString() : null;
  }
  if (typeof value !== "string") return null;
  const raw = clean(value);
  if (!raw) return null;

  // Indian numeric date formats: DD-MM-YYYY or DD/MM/YYYY (interpreted as IST start of day).
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(raw);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
      return null;
    }
    return new Date(check.getTime() - 330 * 60_000).toISOString();
  }

  // PIB / Indian text timestamps without explicit timezone offset: treat as IST (+0530).
  const dmyText = /^(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?)\s*([AP]M)?)?$/i.exec(raw);
  if (dmyText) {
    const timePart = dmyText[2] ? " " + dmyText[2] + (dmyText[3] ? " " + dmyText[3].toUpperCase() : "") : " 00:00:00";
    const ms = Date.parse(dmyText[1] + timePart + " +0530");
    return Number.isFinite(ms) && ms > Date.UTC(1990, 0, 1) ? new Date(ms).toISOString() : null;
  }

  const normalized = raw.replace(/\bIST\b/i, "+0530");
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) && ms > Date.UTC(1990, 0, 1) ? new Date(ms).toISOString() : null;
}

export function isFreshEnough(publishedAt, createdAt, maxAgeDays = MAX_AGE_DAYS, { allowUndated = false } = {}) {
  const now = Date.now();
  const cutoff = now - maxAgeDays * 24 * 60 * 60 * 1000;
  const maxFuture = now + FUTURE_SKEW_MS;

  if (publishedAt !== null && publishedAt !== undefined && publishedAt !== "") {
    const iso = parseIsoTimestamp(publishedAt);
    if (!iso) return false;
    const ms = Date.parse(iso);
    return ms >= cutoff && ms <= maxFuture;
  }
  if (createdAt !== null && createdAt !== undefined && createdAt !== "") {
    const iso = parseIsoTimestamp(createdAt);
    if (!iso) return false;
    const ms = Date.parse(iso);
    return ms >= cutoff && ms <= maxFuture;
  }
  return allowUndated;
}

export function filterRecentRows(rows, maxAgeDays = MAX_AGE_DAYS, options = {}) {
  if (!Array.isArray(rows)) return [];
  return rows.filter(row => isFreshEnough(row?.published_at, row?.created_at, maxAgeDays, options));
}

export function sortByNewest(rows) {
  if (!Array.isArray(rows)) return [];
  return [...rows].sort((a, b) => {
    const aPub = parseIsoTimestamp(a?.published_at);
    const bPub = parseIsoTimestamp(b?.published_at);
    if (aPub && bPub) {
      const diff = Date.parse(bPub) - Date.parse(aPub);
      if (diff !== 0) return diff;
    } else if (aPub !== bPub) {
      return aPub ? -1 : 1;
    }
    const aCreated = Date.parse(parseIsoTimestamp(a?.created_at) || "") || 0;
    const bCreated = Date.parse(parseIsoTimestamp(b?.created_at) || "") || 0;
    return bCreated - aCreated;
  });
}

function validUpdateUrl(raw) {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  let url;
  try {
    url = new URL(decode(raw).trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  try {
    if (/(?:https?:|\/\/|\\)/i.test(decodeURIComponent(url.pathname + url.search))) return null;
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!isOfficialHost(host) && !isTrustedNewsHost(host)) return null;
  return { url: url.href, host, isOfficial: isOfficialHost(host) };
}

function pibArticleUrl(link) {
  if (typeof link !== "string" || link.length > 1800) return null;
  let url;
  try {
    url = new URL(decode(link).trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return null;
  if (/^(?:www\.)?pib\.gov\.in$/i.test(url.hostname)) {
    const id = url.searchParams.get("PRID");
    if (/^\d{1,12}$/.test(id || "")) {
      return "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=" + id + "&reg=1&lang=1";
    }
  }
  if (url.protocol === "https:" && isOfficialHost(url.hostname.toLowerCase())) {
    return validUpdateUrl(url.href)?.url || null;
  }
  return null;
}

function normalizeDedupUrl(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^(?:www|amp)\./, "");
    if (host === "pib.gov.in") {
      const prid = url.searchParams.get("PRID");
      if (/^\d{1,12}$/.test(prid || "")) return "pib:" + prid;
    }
    if (host === "news.google.com") {
      const article = url.pathname.match(/^(?:\/rss)?(\/articles\/[^/]+)/);
      if (article) return host + article[1];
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
  const cleaned = stripPublisherSuffix(clean(title))
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
  return cleaned.length >= 20 ? cleaned : "";
}

function compareRows(a, b) {
  const aOfficial = isOfficialHost(parseUrlHost(a.official_url));
  const bOfficial = isOfficialHost(parseUrlHost(b.official_url));
  if (aOfficial !== bOfficial) return aOfficial ? -1 : 1;
  const aHasDate = Boolean(a.published_at);
  const bHasDate = Boolean(b.published_at);
  if (aHasDate !== bHasDate) return aHasDate ? -1 : 1;
  if (a.published_at && b.published_at && a.published_at !== b.published_at) {
    return Date.parse(b.published_at) - Date.parse(a.published_at);
  }
  const aLen = a.summary?.length || 0;
  const bLen = b.summary?.length || 0;
  if (aLen !== bLen) return bLen - aLen;
  return 0;
}

function preferRow(a, b) {
  return compareRows(a, b) <= 0;
}

function dedupeRows(candidates) {
  const kept = [];
  for (const row of candidates) {
    const urlKey = normalizeDedupUrl(row.official_url);
    const titleKey = normalizeDedupTitle(row.title);
    const matches = [];
    for (let i = 0; i < kept.length; i++) {
      const existing = kept[i];
      if (existing.urlKey === urlKey || (titleKey && existing.titleKey === titleKey)) {
        matches.push(i);
      }
    }
    if (!matches.length) {
      kept.push({ row, urlKey, titleKey });
      continue;
    }
    let winner = { row: { ...row }, urlKey, titleKey };
    let fallbackDate = row.published_at;
    for (const idx of matches) {
      const candidate = kept[idx];
      if (!fallbackDate && candidate.row.published_at) fallbackDate = candidate.row.published_at;
      if (preferRow(candidate.row, winner.row)) {
        winner = { row: { ...candidate.row }, urlKey: candidate.urlKey, titleKey: candidate.titleKey };
      }
    }
    if (!winner.row.published_at && fallbackDate) winner.row.published_at = fallbackDate;
    kept[matches[0]] = winner;
    for (let j = matches.length - 1; j >= 1; j--) kept.splice(matches[j], 1);
  }
  return kept.map(entry => entry.row);
}

export function classifyUpdate(row) {
  const sourceUrl = String(row?.official_url || "");
  const host = parseUrlHost(sourceUrl);
  const isOfficial = isOfficialHost(host);
  const isPib = host === "pib.gov.in" || host.endsWith(".pib.gov.in") || String(row?.source || "").trim().toUpperCase() === "PIB";
  const sourceName = (typeof row?.source === "string" && row.source.trim() && !row.source.includes("·"))
    ? row.source.trim()
    : sourceNameForHost(host);
  const text = `${row?.title || ""} ${row?.summary || ""} ${host}`;

  const isDeadline = DEADLINE_REGEX.test(text);
  const isUP = /(?:^|\.)up\.(?:gov|nic)\.in$/i.test(host) || UP_REGEX.test(text);
  const isCentralPortal = CENTRAL_PORTAL_HOSTS.some(d => host === d || host.endsWith("." + d));

  let state = "Central";
  if (isUP) {
    state = "Uttar Pradesh";
  } else if (!isPib && !isCentralPortal && !CENTRAL_REGEX.test(text)) {
    const matchedState = STATE_MATCHERS.find(([, pattern]) => pattern.test(text));
    if (matchedState) state = matchedState[0];
  } else {
    const matchedState = STATE_MATCHERS.find(([, pattern]) => pattern.test(row?.title || ""));
    if (matchedState && !isPib && !CENTRAL_REGEX.test(row?.title || "")) {
      state = matchedState[0];
    }
  }

  let category = "central";
  if (isDeadline) category = "deadlines";
  else if (state === "Uttar Pradesh") category = "up";
  else if (state !== "Central") category = "state";

  let badge = "NEW SCHEME";
  if (isDeadline) badge = "DEADLINE";
  else if (isPib) badge = "OFFICIAL PIB";
  else if (state === "Uttar Pradesh") badge = "UP LIVE";

  return { sourceName, sourceUrl, category, state, badge, isOfficial };
}

export function toLiveUpdateItem(row) {
  const { sourceName, sourceUrl, category, state, badge, isOfficial } = classifyUpdate(row);
  const id = row?.id ?? createHash("sha256").update(sourceUrl).digest("hex").slice(0, 16);
  const title = String(row?.title || "").trim();
  const summary = String(row?.summary || "").trim() || title;
  const publishedAt = parseIsoTimestamp(row?.published_at) || parseIsoTimestamp(row?.created_at) || null;
  return {
    id,
    title,
    summary,
    sourceName,
    sourceUrl,
    category,
    state,
    badge,
    isOfficial,
    publishedAt,
  };
}

export function getLastSyncedAt(rows = []) {
  let latest = lastSyncSuccessAt;
  if (Array.isArray(rows)) {
    for (const row of rows) {
      const created = Date.parse(parseIsoTimestamp(row?.created_at) || "") || 0;
      const published = Date.parse(parseIsoTimestamp(row?.published_at) || "") || 0;
      if (created > latest) latest = created;
      if (published > latest) latest = published;
    }
  }
  return new Date(latest || Date.now()).toISOString();
}

function isDbStale(rows, staleAfterMs = STALE_AFTER_MS) {
  if (!Array.isArray(rows) || !rows.length) return true;
  const recent = filterRecentRows(rows, MAX_AGE_DAYS, { allowUndated: false });
  if (!recent.length) return true;
  let newestPublished = 0;
  for (const row of recent) {
    const published = Date.parse(parseIsoTimestamp(row?.published_at) || "") || 0;
    if (published > newestPublished) newestPublished = published;
  }
  // Check published_at specifically so an old release (e.g. 21 Dec 2026) with a newer created_at
  // never tricks the endpoint into skipping a fresh sync.
  return newestPublished === 0 || (Date.now() - newestPublished) > staleAfterMs;
}

function withTimeout(promise, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(new Error("Live sync timed out"), { name: "TimeoutError" }));
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function fetchPibText(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let currentUrl = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const remaining = deadline - Date.now();
    if (remaining <= 50) throw Object.assign(new Error("PIB fetch timed out"), { name: "TimeoutError" });
    const response = await fetch(currentUrl, {
      redirect: "manual",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/rss+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5",
      },
      signal: AbortSignal.timeout(remaining),
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || hop === MAX_REDIRECTS) throw new Error("Too many redirects");
      const next = new URL(location, currentUrl);
      if (next.protocol !== "https:" || next.username || next.password || next.port ||
          !/^(?:www\.)?pib\.gov\.in$/i.test(next.hostname)) {
        throw new Error("Disallowed redirect");
      }
      currentUrl = next.href;
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Unavailable source (" + response.status + ")");
    }
    if (!response.body) return "";
    const decoder = new TextDecoder();
    let text = "";
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > MAX_RESPONSE_BYTES) throw new Error("Source too large");
      text += decoder.decode(chunk, { stream: true });
    }
    return text + decoder.decode();
  }
  throw new Error("Too many redirects");
}

function extractDateFromText(text) {
  if (typeof text !== "string" || !text) return null;
  const match = /\b(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+20\d{2})\b/i.exec(text)
    || /\b((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+20\d{2})\b/i.exec(text)
    || /\b(20\d{2}-\d{2}-\d{2})\b/.exec(text);
  return match ? parseIsoTimestamp(match[1]) : null;
}

async function fetchPibRss(timeoutMs, feedUrl = PIB_RSS_URL) {
  const xml = await fetchPibText(feedUrl, timeoutMs);
  if (/<!DOCTYPE/i.test(xml)) throw new Error("Unexpected document type");
  const channel = parser.parse(xml, true)?.rss?.channel;
  if (!channel) throw new Error("Missing RSS channel");
  const rows = [];
  for (const item of channel.item || []) {
    const official_url = pibArticleUrl(textOf(item?.link));
    if (!official_url) continue;
    let title = clean(textOf(item?.title));
    let body = clean(textOf(item?.description)).replace(/^[-–—:|\s]+|[-–—:|\s]+$/g, "");
    const topic = title + " " + body;
    if (!title || !SCHEME_OR_DEADLINE.test(topic)) continue;
    const detail = title.match(/^(.{8,120}?)(?:: |; | – | — )(.{20,})$/);
    if (!body && detail && SCHEME_OR_DEADLINE.test(detail[1])) [, title, body] = detail;
    const published_at = parseIsoTimestamp(textOf(item?.pubDate)) || extractDateFromText(body);
    rows.push({
      title: title.slice(0, 320),
      summary: summarize(body, title),
      official_url,
      source: "PIB",
      published_at,
    });
  }
  return rows;
}

async function fetchTavilyNews(query, timeoutMs, days = TAVILY_NEWS_DAYS) {
  const apiKey = getTavilyKey();
  if (!apiKey) return [];
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + apiKey,
    },
    body: JSON.stringify({
      query,
      topic: "news",
      days,
      max_results: 10,
      search_depth: "basic",
      include_answer: false,
      exclude_domains: EXCLUDED_DOMAINS,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Tavily news fetch failed (" + response.status + ")");
  }
  const result = await response.json();
  if (!Array.isArray(result?.results)) throw new Error("Missing Tavily results");
  const rows = [];
  for (const hit of result.results.slice(0, 10)) {
    const valid = validUpdateUrl(hit?.url);
    if (!valid) continue;
    const source = sourceNameForHost(valid.host);
    const title = stripPublisherSuffix(clean(textOf(hit?.title)), source);
    const body = clean(textOf(hit?.content)).replace(/^[-–—:|\s]+|[-–—:|\s]+$/g, "");
    if (!title || !SCHEME_OR_DEADLINE.test(title + " " + body)) continue;
    const published_at = parseIsoTimestamp(textOf(hit?.published_date) || textOf(hit?.date))
      || extractDateFromText(body)
      || extractDateFromText(title);
    rows.push({
      title: title.slice(0, 320),
      summary: summarize(body, title),
      official_url: valid.url,
      source,
      published_at,
    });
  }
  return rows;
}

// PIB RSS often omits pubDate and description. Read the release iframe page for the
// IST posting time and summary, strictly on PIB's fixed host built from numeric PRIDs.
async function enrichPibRelease(row, timeoutMs) {
  if (!row.official_url.startsWith("https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=")) return;
  const html = await fetchPibText(row.official_url, timeoutMs);
  const posted = /Posted On:\s*(\d{1,2}\s+[a-z]{3,9}\s+\d{4}\s+\d{1,2}:\d{2}(?::\d{2})?)\s*([AP]M)?/i.exec(html);
  if (!posted) return;
  const iso = parseIsoTimestamp(posted[1] + (posted[2] ? " " + posted[2].toUpperCase() : ""));
  if (iso) row.published_at = iso;
  const intro = html.slice(posted.index, posted.index + 12000).split(/<table\b/i)[0];
  const text = Array.from(intro.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi), m => clean(m[1])).join(" ");
  if (text) {
    row.summary = summarize(text.replace(/^[A-Za-z ]{2,50}:\s*\d{1,2}\s+[A-Za-z]+\s+\d{4}\s+/, ""), row.title);
  }
}

export async function syncUpdates(db, options = {}) {
  const {
    timeoutMs = 25000,
    sourceTimeoutMs = SOURCE_TIMEOUT_MS,
    enrichLimit = 8,
    includeRows = false,
  } = options;
  const deadline = Date.now() + timeoutMs;
  const year = new Date().getUTCFullYear();
  const perSourceMs = Math.max(200, Math.min(sourceTimeoutMs, deadline - Date.now() - 2000));

  const tasks = PIB_RSS_URLS.map(feed => ({
    name: feed.name,
    run: fetchPibRss(perSourceMs, feed.url),
  }));
  if (getTavilyKey()) {
    tasks.push(
      {
        name: "Tavily Central Official",
        run: fetchTavilyNews(
          `site:pib.gov.in OR site:myscheme.gov.in OR "PIB" India central government scheme yojana launch ${year} deadline apply`,
          perSourceMs,
          TAVILY_NEWS_DAYS
        ),
      },
      {
        name: "Tavily UP & State Schemes",
        run: fetchTavilyNews(
          `Uttar Pradesh UP government scheme yojana launch ${year} official apply benefit deadline`,
          perSourceMs,
          TAVILY_NEWS_DAYS
        ),
      }
    );
  }

  lastSyncAttemptAt = Date.now();
  const results = await Promise.allSettled(tasks.map(t => t.run));
  const failedFeeds = [];
  const candidates = [];
  for (const [i, result] of results.entries()) {
    if (result.status === "rejected") {
      console.error(`Feed failed (${tasks[i].name}):`, result.reason?.message || result.reason);
      failedFeeds.push(tasks[i].name);
    } else {
      for (const row of result.value) candidates.push(row);
    }
  }
  if (failedFeeds.length === results.length) {
    lastSyncFailed = true;
    throw new Error("No official release feeds available");
  }

  // Drop items whose explicit date is older than 45 days before spending budget enriching them.
  const preFiltered = candidates.filter(row => !row.published_at || isFreshEnough(row.published_at, null, MAX_AGE_DAYS));
  const deduped = dedupeRows(preFiltered);

  // Time-budgeted enrichment for PIB items missing published_at. Always reserve >= 3s
  // so a slow PIB iframe page never prevents fresh Tavily releases from being saved.
  const pendingPib = deduped.filter(r => r.source === "PIB" && !r.published_at).slice(0, enrichLimit);
  for (let i = 0; i < pendingPib.length; i += 4) {
    const remaining = deadline - Date.now() - 3000;
    if (remaining < 700) break;
    const perPageMs = Math.min(2000, remaining);
    await Promise.allSettled(pendingPib.slice(i, i + 4).map(row => enrichPibRelease(row, perPageMs)));
  }

  // Re-filter after enrichment so newly extracted pre-45-day PIB releases are excluded.
  const freshRows = dedupeRows(
    deduped.filter(row => !row.published_at || isFreshEnough(row.published_at, null, MAX_AGE_DAYS))
  );

  // Fetch recent stored rows for cross-sync title + embedding similarity deduplication.
  let existingRows = [];
  try {
    const table = db.from("scheme_updates");
    if (typeof table.select === "function") {
      const existingQuery = await table
        .select("official_url,title,summary,published_at")
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(120);
      if (!existingQuery?.error && Array.isArray(existingQuery?.data)) {
        existingRows = existingQuery.data;
      }
    }
  } catch {
    // Non-fatal: proceed with in-batch deduplicated upsert.
  }

  const existingByTitle = new Map();
  for (const existing of existingRows) {
    const titleKey = normalizeDedupTitle(existing?.title);
    if (!titleKey) continue;
    const prev = existingByTitle.get(titleKey);
    const isOfficial = isOfficialHost(parseUrlHost(existing?.official_url));
    if (!prev || (!prev.isOfficial && isOfficial)) {
      existingByTitle.set(titleKey, { official_url: existing.official_url, isOfficial });
    }
  }

  let rowsToWrite = freshRows.filter(row => {
    const titleKey = normalizeDedupTitle(row.title);
    if (!titleKey) return true;
    const existing = existingByTitle.get(titleKey);
    if (!existing) return true;
    if (normalizeDedupUrl(existing.official_url) === normalizeDedupUrl(row.official_url)) return true;
    // Always allow an official source to be stored even if news already covered the headline.
    return isOfficialHost(parseUrlHost(row.official_url)) && !existing.isOfficial;
  });

  // Pass 2: Embedding cosine similarity (> 0.88) deduplication when HF_TOKEN is configured
  // and plenty of time budget remains for the Supabase upsert.
  const embedBudgetMs = Math.min(2500, deadline - Date.now() - 2000);
  if (hasHfToken() && rowsToWrite.length > 0 && embedBudgetMs >= 1200) {
    try {
      const toEmbedText = row => {
        const title = String(row?.title || "").trim();
        const summary = String(row?.summary || "").trim();
        return summary && summary !== title ? `${title}. ${summary.slice(0, 180)}` : title;
      };
      const recentExisting = existingRows.slice(0, 40);
      const allTexts = [
        ...rowsToWrite.map(toEmbedText),
        ...recentExisting.map(toEmbedText),
      ];
      const vectors = await embedTexts(allTexts, { kind: "passage", timeoutMs: embedBudgetMs });
      if (vectors.length === allTexts.length) {
        const candidateVecs = vectors.slice(0, rowsToWrite.length);
        const existingVecs = vectors.slice(rowsToWrite.length);

        // Process strongest rows first (official > dated > newer > richer summary).
        const ranked = rowsToWrite
          .map((row, idx) => ({
            row,
            vec: candidateVecs[idx],
            isOfficial: isOfficialHost(parseUrlHost(row.official_url)),
            urlKey: normalizeDedupUrl(row.official_url),
          }))
          .sort((a, b) => compareRows(a.row, b.row));

        const semanticKept = [];
        for (const item of ranked) {
          // 1) Intra-batch cosine duplicate check (> 0.88).
          const dupInBatch = semanticKept.some(prev => cosineSimilarity(item.vec, prev.vec) > SIMILARITY_DEDUP_THRESHOLD);
          if (dupInBatch) continue;

          // 2) Cross-sync cosine duplicate check against recent Supabase rows (> 0.88).
          let dupInDb = false;
          for (let j = 0; j < recentExisting.length; j++) {
            const existing = recentExisting[j];
            if (normalizeDedupUrl(existing?.official_url) === item.urlKey) continue;
            const existingOfficial = isOfficialHost(parseUrlHost(existing?.official_url));
            if (item.isOfficial && !existingOfficial) continue;
            if (cosineSimilarity(item.vec, existingVecs[j]) > SIMILARITY_DEDUP_THRESHOLD) {
              dupInDb = true;
              break;
            }
          }
          if (!dupInDb) semanticKept.push(item);
        }
        rowsToWrite = semanticKept.map(entry => entry.row);
      }
    } catch (err) {
      console.warn("Embedding dedup skipped:", err?.message || err);
    }
  }

  // A transient release-page failure must not erase a previously extracted date or summary.
  for (const incomplete of [false, true]) {
    const batch = rowsToWrite.filter(r => (r.published_at === null) === incomplete);
    if (!batch.length) continue;
    const { error } = await db.from("scheme_updates").upsert(batch, {
      onConflict: "official_url",
      ignoreDuplicates: incomplete,
    });
    if (error) {
      lastSyncFailed = true;
      console.error("scheme_updates upsert error:", error.message);
      throw new Error("Update write failed");
    }
  }

  lastSyncSuccessAt = Date.now();
  lastSyncFailed = false;
  const output = { processed: rowsToWrite.length, failedFeeds };
  if (includeRows) output.rows = sortByNewest(rowsToWrite);
  return output;
}

export async function ensureFreshUpdates(currentRows, options = {}) {
  const {
    forceRefresh = false,
    timeoutMs = LIVE_SYNC_TIMEOUT_MS,
    staleAfterMs = STALE_AFTER_MS,
    dbFactory = () => database(true),
    syncFn = syncUpdates,
  } = options;

  if (inFlightSync) {
    try {
      const result = await withTimeout(inFlightSync, timeoutMs);
      return {
        synced: true,
        refreshed: (result?.processed || 0) > 0,
        reason: "coalesced",
        freshRows: Array.isArray(result?.rows) ? result.rows : [],
        result,
      };
    } catch {
      return { synced: false, refreshed: false, reason: "timeout", freshRows: [] };
    }
  }

  const now = Date.now();
  const stale = isDbStale(currentRows, staleAfterMs);
  // Protect Tavily credits with a 10m cooldown when the DB is fresh,
  // but allow faster recovery (30s anti-spam) if the DB is still stuck on old dates (> 6h)
  // or a previous sync failed.
  const cooldownMs = lastSyncFailed
    ? RETRY_BACKOFF_MS
    : (stale && forceRefresh ? STALE_REFRESH_COOLDOWN_MS : SYNC_COOLDOWN_MS);
  if (lastSyncAttemptAt > 0 && (now - lastSyncAttemptAt) < cooldownMs) {
    return { synced: false, refreshed: false, reason: "cooldown", freshRows: [] };
  }

  if (!forceRefresh && !stale) {
    return { synced: false, refreshed: false, reason: "fresh", freshRows: [] };
  }

  lastSyncAttemptAt = now;
  const run = (async () => {
    const db = dbFactory();
    return await syncFn(db, {
      timeoutMs,
      sourceTimeoutMs: SOURCE_TIMEOUT_MS,
      enrichLimit: 8,
      includeRows: true,
    });
  })();
  inFlightSync = run;
  run.then(
    () => {
      lastSyncSuccessAt = Date.now();
      lastSyncFailed = false;
    },
    err => {
      lastSyncFailed = true;
      console.error("On-demand live sync failed:", err?.message || err);
    }
  ).finally(() => {
    if (inFlightSync === run) inFlightSync = null;
  });

  try {
    const result = await withTimeout(run, timeoutMs);
    return {
      synced: true,
      refreshed: (result?.processed || 0) > 0,
      reason: "synced",
      freshRows: Array.isArray(result?.rows) ? result.rows : [],
      result,
    };
  } catch (err) {
    const reason = err?.name === "TimeoutError" ? "timeout" : "error";
    if (reason === "timeout") {
      console.warn(`On-demand live sync exceeded ${timeoutMs}ms safety timeout; serving stored rows.`);
    }
    return { synced: false, refreshed: false, reason, freshRows: [] };
  }
}
