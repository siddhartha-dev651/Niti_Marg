import test from "node:test";
import assert from "node:assert/strict";
import {
  PIB_RSS_URL,
  classifyUpdate,
  ensureFreshUpdates,
  filterRecentRows,
  parseIsoTimestamp,
  resetSyncState,
  sortByNewest,
  syncUpdates,
} from "../server/sync.js";
import syncHandler from "../api/sync-updates.js";
import updatesHandler from "../api/updates.js";
import releasesHandler from "../api/releases.js";
import liveUpdatesHandler from "../api/live-updates.js";

const rss = items => `<rss version="2.0"><channel><title>PIB Updates</title>${items}</channel></rss>`;
const isoDaysAgo = days => new Date(Date.now() - days * 86_400_000).toISOString();
const recentRssDate = new Date(Date.now() - 3 * 3_600_000).toUTCString();
const oldRssDate = new Date(Date.now() - 60 * 86_400_000).toUTCString();

function withEnv(t, vars) {
  const previous = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function mockDatabase({ rows = [], error = null, includeSelect = true } = {}) {
  const writes = [];
  return {
    writes,
    from(table) {
      const api = {
        upsert(batch, options) {
          writes.push({ table, rows: batch, options });
          return { error };
        },
      };
      if (includeSelect) {
        api.select = () => ({
          order: () => ({
            order: () => ({
              limit: async () => ({ data: rows, error: null }),
            }),
          }),
        });
      }
      return api;
    },
  };
}

function mockRes() {
  const headers = new Map();
  const res = {
    headers,
    statusCode: 200,
    body: null,
    setHeader(name, value) { headers.set(name, value); },
    status(code) {
      res.statusCode = code;
      return {
        json(payload) { res.body = payload; return { statusCode: code, headers, body: payload }; },
        end() { res.body = null; return { statusCode: code, headers, body: null }; },
      };
    },
  };
  return res;
}

test("parseIsoTimestamp handles ISO, RFC2822, PIB IST and Indian numeric dates strictly", () => {
  assert.equal(parseIsoTimestamp("2026-12-21T10:39:00Z"), "2026-12-21T10:39:00.000Z");
  assert.equal(parseIsoTimestamp("21 DEC 2026 4:09PM"), "2026-12-21T10:39:00.000Z");
  assert.equal(parseIsoTimestamp("21-12-2026"), "2026-12-20T18:30:00.000Z");
  assert.equal(parseIsoTimestamp("31-02-2026"), null);
  assert.equal(parseIsoTimestamp("not-a-date"), null);
  assert.equal(parseIsoTimestamp(""), null);
});

test("syncUpdates fetches PIB Regid=3 RSS + 2 Tavily News queries in parallel, dedupes, and filters >45d", async t => {
  resetSyncState();
  withEnv(t, { SEARCH_API_KEY: "tavily-test-key" });

  const calls = [];
  const pibFresh = `<item><title>PM-KISAN 21st Instalment Scheme Update</title>
    <link>https://pib.gov.in/PressReleaseIframePage.aspx?PRID=5001</link>
    <pubDate>${recentRssDate}</pubDate></item>`;
  const pibDup = `<item><title>PM-KISAN 21st Instalment Scheme Update</title>
    <link>https://www.pib.gov.in/PressReleasePage.aspx?PRID=5001</link></item>`;
  const pibOld = `<item><title>Old 2023 Subsidy Scheme Notice</title>
    <link>https://pib.gov.in/PressReleaseIframePage.aspx?PRID=1001</link>
    <pubDate>${oldRssDate}</pubDate></item>`;

  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    calls.push({ url: parsed.href, body: init?.body ? JSON.parse(init.body) : null });
    if (parsed.hostname.endsWith("pib.gov.in")) {
      return new Response(rss(pibFresh + pibDup + pibOld));
    }
    if (parsed.hostname === "api.tavily.com") {
      const payload = JSON.parse(init.body);
      assert.equal(payload.topic, "news");
      assert.equal(payload.days, 5);
      if (payload.query.includes("Uttar Pradesh")) {
        return Response.json({
          results: [
            {
              title: "UP Scholarship Scheme Deadline Extended Till 31 Jan - Amar Ujala",
              url: "https://www.amarujala.com/education/up-scholarship-deadline?utm_source=test",
              content: "Eligible Uttar Pradesh students can apply before the last date.",
              published_date: isoDaysAgo(1),
            },
            {
              title: "Stale 2023 State Yojana Launch",
              url: "https://indianexpress.com/article/old-yojana-2023",
              content: "Old state yojana article.",
              published_date: isoDaysAgo(90),
            },
          ],
        });
      }
      return Response.json({
        results: [
          {
            title: "PM-KISAN 21st Instalment Scheme Update - Economic Times",
            url: "https://economictimes.indiatimes.com/news/pm-kisan-21",
            content: "Coverage of the same PIB announcement.",
            published_date: isoDaysAgo(0.5),
          },
          {
            title: "Maharashtra Ladki Bahin Yojana New Registration Opens - The Hindu",
            url: "https://www.thehindu.com/news/maharashtra-ladki-bahin",
            content: "Eligible women in Maharashtra can register for benefits.",
            published_date: isoDaysAgo(2),
          },
          {
            title: "Untrusted Blog Scheme Fake",
            url: "https://random-spam-blog.example/free-money",
            content: "Free subsidy scheme.",
            published_date: isoDaysAgo(1),
          },
        ],
      });
    }
    throw new Error("Unexpected URL: " + url);
  });

  const db = mockDatabase();
  const res = await syncUpdates(db);
  assert.equal(res.failedFeeds.length, 0);
  assert.equal(res.processed, 3);
  assert.equal(calls.some(c => c.url === PIB_RSS_URL), true);
  assert.equal(calls.filter(c => c.url === "https://api.tavily.com/search").length, 2);

  const written = db.writes[0].rows;
  assert.equal(written.length, 3);
  assert.ok(written.some(r => r.source === "PIB" && r.official_url.includes("PRID=5001")));
  assert.ok(written.some(r => r.source === "Amar Ujala" && r.title === "UP Scholarship Scheme Deadline Extended Till 31 Jan"));
  assert.ok(written.some(r => r.source === "The Hindu" && r.title === "Maharashtra Ladki Bahin Yojana New Registration Opens"));
  assert.ok(written.every(r => !r.title.includes("Old 2023") && !r.official_url.includes("random-spam")));
});

test("classifyUpdate assigns category, state, badge, and isOfficial accurately", () => {
  const pib = classifyUpdate({
    title: "Cabinet approves PM Surya Ghar Phase 2",
    summary: "Subsidy scheme for households across India.",
    source: "PIB",
    official_url: "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=99&reg=1&lang=1",
  });
  assert.equal(pib.category, "central");
  assert.equal(pib.state, "Central");
  assert.equal(pib.badge, "OFFICIAL PIB");
  assert.equal(pib.isOfficial, true);

  const up = classifyUpdate({
    title: "UP govt expands Kanya Sumangala Yojana benefits",
    summary: "Eligible families in Uttar Pradesh receive higher grants.",
    source: "LiveMint",
    official_url: "https://www.livemint.com/news/up-kanya-sumangala",
  });
  assert.equal(up.category, "up");
  assert.equal(up.state, "Uttar Pradesh");
  assert.equal(up.badge, "UP LIVE");
  assert.equal(up.isOfficial, false);

  const deadline = classifyUpdate({
    title: "UP Scholarship last date extended till 31 January",
    summary: "Students must apply before the closing date.",
    source: "scholarship.up.gov.in",
    official_url: "https://scholarship.up.gov.in/notice",
  });
  assert.equal(deadline.category, "deadlines");
  assert.equal(deadline.state, "Uttar Pradesh");
  assert.equal(deadline.badge, "DEADLINE");
  assert.equal(deadline.isOfficial, true);

  const delhiDateline = classifyUpdate({
    title: "New Delhi: Govt launches new scholarship portal for college students",
    summary: "National portal helps eligible students apply online.",
    source: "Indian Express",
    official_url: "https://indianexpress.com/article/scholarship-portal",
  });
  assert.equal(delhiDateline.category, "central");
  assert.equal(delhiDateline.state, "Central");
  assert.equal(delhiDateline.badge, "NEW SCHEME");
});

test("filterRecentRows and sortByNewest exclude >45d rows and keep published_at descending nulls last", () => {
  const rows = [
    { id: "old", published_at: isoDaysAgo(50), created_at: isoDaysAgo(1) },
    { id: "undated-new", published_at: null, created_at: isoDaysAgo(0.1) },
    { id: "dated-newer", published_at: isoDaysAgo(1), created_at: isoDaysAgo(2) },
    { id: "dated-older", published_at: isoDaysAgo(5), created_at: isoDaysAgo(0.2) },
  ];
  const recent = filterRecentRows(rows, 45);
  assert.deepEqual(recent.map(r => r.id), ["undated-new", "dated-newer", "dated-older"]);
  assert.deepEqual(sortByNewest(recent).map(r => r.id), ["dated-newer", "dated-older", "undated-new"]);
});

test("ensureFreshUpdates enforces 10-minute cooldown and 7s timeout protection", async () => {
  resetSyncState();
  let runs = 0;
  const syncFn = async () => { runs++; return { processed: 2, failedFeeds: [] }; };
  const first = await ensureFreshUpdates([], { forceRefresh: true, dbFactory: () => ({}), syncFn });
  assert.equal(first.synced, true);
  assert.equal(first.refreshed, true);
  const second = await ensureFreshUpdates([], { forceRefresh: true, dbFactory: () => ({}), syncFn });
  assert.equal(second.reason, "cooldown");
  assert.equal(runs, 1);

  resetSyncState();
  const slow = await ensureFreshUpdates([], {
    forceRefresh: true,
    timeoutMs: 40,
    dbFactory: () => ({}),
    syncFn: () => new Promise(resolve => setTimeout(() => resolve({ processed: 1 }), 250)),
  });
  assert.equal(slow.synced, false);
  assert.equal(slow.reason, "timeout");
});

test("live-updates endpoint filters, paginates, sets Cache-Control, and preserves releases compatibility", async t => {
  resetSyncState();
  withEnv(t, {
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SEARCH_API_KEY: undefined,
    TAVILY_API_KEY: undefined,
  });
  const stored = [
    {
      id: "1",
      title: "Cabinet approves PM Surya Ghar scheme expansion",
      summary: "Solar subsidy across India.",
      official_url: "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=1&reg=1&lang=1",
      source: "PIB",
      published_at: isoDaysAgo(0.1),
      created_at: isoDaysAgo(0.05),
    },
    {
      id: "2",
      title: "UP govt launches new Kisan scheme",
      summary: "Uttar Pradesh farmers benefit.",
      official_url: "https://www.amarujala.com/up-kisan",
      source: "Amar Ujala",
      published_at: isoDaysAgo(0.2),
      created_at: isoDaysAgo(0.05),
    },
    {
      id: "3",
      title: "Old 2023 Yojana",
      summary: "Should be filtered out.",
      official_url: "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=999&reg=1&lang=1",
      source: "PIB",
      published_at: isoDaysAgo(300),
      created_at: isoDaysAgo(0.05),
    },
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(stored));

  const resUp = mockRes();
  await liveUpdatesHandler({ method: "GET", query: { category: "up", limit: "1", offset: "0" } }, resUp);
  assert.equal(resUp.statusCode, 200);
  assert.equal(resUp.headers.get("Cache-Control"), "s-maxage=900, stale-while-revalidate=300");
  assert.equal(resUp.body.ok, true);
  assert.equal(resUp.body.count, 1);
  assert.equal(resUp.body.items[0].category, "up");
  assert.equal(resUp.body.items[0].badge, "UP LIVE");

  const resAll = mockRes();
  await liveUpdatesHandler({ method: "GET", query: { category: "all", limit: "20", offset: "0" } }, resAll);
  assert.equal(resAll.statusCode, 200);
  assert.equal(resAll.body.ok, true);
  assert.equal(resAll.body.count, 2);
  assert.equal(resAll.body.items[0].badge, "OFFICIAL PIB");
  assert.equal(resAll.body.items[1].badge, "UP LIVE");

  const resBad = mockRes();
  await liveUpdatesHandler({ method: "GET", query: { category: "invalid" } }, resBad);
  assert.equal(resBad.statusCode, 400);

  const legacyRes = mockRes();
  assert.equal(releasesHandler, updatesHandler);
  await releasesHandler({ method: "GET", query: { refresh: "true" } }, legacyRes);
  assert.equal(legacyRes.statusCode, 200);
  assert.equal(legacyRes.headers.get("Cache-Control"), "no-store, no-cache, must-revalidate");
  assert.equal(legacyRes.body.updates.length, 2);
  assert.ok(typeof legacyRes.body.last_updated === "string");
});

test("live-updates auto-syncs when newest published_at is >6h old even if created_at is fresh and survives PIB timeout", async t => {
  resetSyncState();
  withEnv(t, {
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SEARCH_API_KEY: "tavily-test-key",
    HF_TOKEN: undefined,
  });

  const staleRow = {
    id: "old-21",
    title: "PM-KISAN 21 Dec announcement",
    summary: "Older release.",
    official_url: "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2112&reg=1&lang=1",
    source: "PIB",
    published_at: "2026-12-21T10:00:00.000Z",
    created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  };
  const freshIso = new Date(Date.now() - 20 * 60_000).toISOString();
  let dbRows = [staleRow];
  let upserted = 0;

  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    if (parsed.hostname.endsWith("pib.gov.in")) {
      throw new Error("Simulated PIB RSS timeout");
    }
    if (parsed.hostname === "api.tavily.com") {
      const payload = JSON.parse(init.body);
      assert.equal(payload.topic, "news");
      assert.equal(payload.days, 5);
      if (payload.query.includes("Uttar Pradesh")) {
        return Response.json({ results: [] });
      }
      return Response.json({
        results: [{
          title: "New Central Yojana Portal Launched Today",
          url: "https://www.myscheme.gov.in/schemes/new-yojana-today",
          content: "Official launch of a new government scheme portal for citizens.",
          published_date: freshIso,
        }],
      });
    }
    if (parsed.hostname === "test.supabase.co") {
      if (init?.method === "POST") {
        const batch = JSON.parse(init.body);
        upserted += batch.length;
        dbRows = [...batch.map((r, i) => ({ id: "new-" + i, created_at: freshIso, ...r })), ...dbRows];
        return new Response(null, { status: 201 });
      }
      return Response.json(dbRows);
    }
    throw new Error("Unexpected URL: " + url);
  });

  const res = mockRes();
  await liveUpdatesHandler({ method: "GET", query: { category: "all" } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(upserted, 1);
  assert.equal(res.body.items[0].title, "New Central Yojana Portal Launched Today");
  assert.equal(res.body.items[0].publishedAt, freshIso);
  assert.equal(res.body.items[1].id, "old-21");
});

test("sync endpoint requires POST and a configured matching bearer token", async t => {
  withEnv(t, { SYNC_SECRET: undefined });
  const res = mockRes();
  const post = { method: "POST", headers: { authorization: "Bearer wrong" } };
  await syncHandler(post, res);
  assert.equal(res.statusCode, 503);
  process.env.SYNC_SECRET = "tests";
  await syncHandler({ method: "GET", headers: {} }, res);
  assert.equal(res.statusCode, 405);
  await syncHandler({ method: "POST", headers: {} }, res);
  assert.equal(res.statusCode, 401);
  await syncHandler(post, res);
  assert.equal(res.statusCode, 401);
});
