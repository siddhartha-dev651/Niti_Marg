import test from "node:test";
import assert from "node:assert/strict";
import { syncUpdates } from "../server/sync.js";
import handler from "../api/sync-updates.js";

const rss = items => `<rss version="2.0"><channel><title>Updates</title>${items}</channel></rss>`;
const pib = `<item><title>Farmers &amp; families scheme</title>
  <link>https://pib.gov.in/PressReleaseIframePage.aspx?PRID=123</link></item>`;
const news = `<item><title>Education Yojana: Applications extended until May 31 - Paper</title>
  <source url="https://example.org">Paper</source>
  <link>https://news.google.com/rss/articles/abc?oc=5</link>
  <description>&lt;a&gt;Education Yojana: Applications extended until May 31&lt;/a&gt;&amp;nbsp;Paper</description>
  <pubDate>Fri, 01 May 2026 06:30:00 GMT</pubDate></item>`;

function mockFeeds(t, pibFeed, newsFeed, article = "") {
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => {
    calls.push(url);
    const { hostname, pathname } = new URL(url);
    if (hostname === "news.google.com") return new Response(newsFeed);
    if (pathname === "/RssMain.aspx") return new Response(pibFeed);
    return new Response(article, { status: article ? 200 : 503 });
  });
  return calls;
}

function mockDatabase(error = null) {
  const writes = [];
  return {
    writes,
    from(table) {
      return { upsert(rows, options) { writes.push({ table, rows, options }); return { error }; } };
    },
  };
}

test("sync normalizes URLs, extracts an IST-dated PIB release and cleans Google News summaries", async t => {
  const calls = mockFeeds(t, rss(pib + pib.replace("pib.gov.in", "www.pib.gov.in")),
    rss(news + news.replace("oc=5", "utm_source=test")),
    "<div>Posted On:\n 21 DEC 2026 4:09PM by PIB Delhi</div>" +
    "<p>The Minister launched a scheme today.</p><p>Eligible farmers &amp; families <b>can apply</b> online.</p>");
  const db = mockDatabase();
  assert.deepEqual(await syncUpdates(db), { processed: 2, failedFeeds: [] });
  assert.equal(calls.length, 3);
  assert.equal(db.writes.length, 1);
  const [{ table, options, rows }] = db.writes;
  assert.equal(table, "scheme_updates");
  assert.deepEqual(options, { onConflict: "official_url", ignoreDuplicates: false });
  assert.deepEqual(rows, [
    {
      title: "Farmers & families scheme", summary: "Eligible farmers & families can apply online.",
      source: "PIB", official_url: "https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=123&reg=1&lang=1",
      published_at: "2026-12-21T10:39:00.000Z",
    },
    {
      title: "Education Yojana", summary: "Applications extended until May 31",
      source: "Google News · Paper", official_url: "https://news.google.com/rss/articles/abc",
      published_at: "2026-05-01T06:30:00.000Z",
    },
  ]);
});

test("ignores unrelated headlines, untrusted links and forged PIB hosts without fetching them", async t => {
  const calls = mockFeeds(t, rss(pib.replace("pib.gov.in", "pib.gov.in.invalid") +
    pib.replace("PRID=123", "PRID=bad") + pib.replace("Farmers &amp; families scheme", "Minister visits Delhi")),
    rss(news.replace("news.google.com", "news.google.com@evil.invalid") +
      news.replaceAll("Education Yojana", "Cinema")));
  const db = mockDatabase();
  assert.deepEqual(await syncUpdates(db), { processed: 0, failedFeeds: [] });
  assert.equal(calls.length, 2);
  assert.equal(db.writes.length, 0);
});

test("one malformed feed and an inaccessible PIB page still permit a safe insert", async t => {
  mockFeeds(t, rss(pib), "<html>no news</html>");
  const db = mockDatabase();
  assert.deepEqual(await syncUpdates(db), { processed: 1, failedFeeds: ["Google News"] });
  const [{ rows: [row], options }] = db.writes;
  assert.equal(options.ignoreDuplicates, true);
  assert.equal(row.published_at, null);
  assert.equal(row.summary, "Farmers & families scheme");
});

test("does not report success for two broken feeds or a failed Supabase write", async t => {
  mockFeeds(t, "<!DOCTYPE rss>" + rss(pib), "");
  await assert.rejects(syncUpdates(mockDatabase()), /No RSS/);
  t.mock.restoreAll();
  mockFeeds(t, rss(""), rss(news));
  await assert.rejects(syncUpdates(mockDatabase({ message: "test error" })), /write failed/);
});

test("sync endpoint requires POST and a configured matching bearer token before any network calls", async t => {
  const previous = process.env.SYNC_SECRET;
  t.after(() => {
    if (previous === undefined) delete process.env.SYNC_SECRET;
    else process.env.SYNC_SECRET = previous;
  });
  const calls = mockFeeds(t, "", "");
  const res = { setHeader() {}, status(code) { return { json: () => code }; } };
  const post = { method: "POST", headers: { authorization: "Bearer wrong" } };
  delete process.env.SYNC_SECRET;
  assert.equal(await handler(post, res), 503);
  process.env.SYNC_SECRET = "tests";
  assert.equal(await handler({ method: "GET" }, res), 405);
  assert.equal(await handler({ method: "POST", headers: {} }, res), 401);
  assert.equal(await handler(post, res), 401);
  assert.equal(calls.length, 0);
});

test("authorized sync uses service credentials only for the Supabase upsert", async t => {
  const config = {
    SUPABASE_URL: "https://test.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-db-key", SYNC_SECRET: "test-sync",
  };
  for (const [key, value] of Object.entries(config)) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
    process.env[key] = value;
  }
  const calls = [];
  t.mock.method(globalThis, "fetch", async (path, init) => {
    const url = new URL(path), key = new Headers(init.headers).get("apikey");
    calls.push({ url, key });
    if (url.hostname === "test.invalid") return new Response(null, { status: 201 });
    return new Response(rss(url.hostname === "news.google.com" ? news : ""));
  });
  const res = { setHeader() {}, status(code) { return { json: body => ({ code, body }) }; } };
  const result = await handler({ method: "POST", headers: { authorization: "Bearer test-sync" } }, res);
  assert.deepEqual(result, { code: 200, body: { ok: true, processed: 1, failedFeeds: [] } });
  assert.deepEqual(calls.map(call => call.key), [null, null, "test-db-key"]);
  assert.equal(calls[2].url.pathname, "/rest/v1/scheme_updates");
  assert.equal(calls[2].url.searchParams.get("on_conflict"), "official_url");
});

test("multiple Google News URL forms share a row and the eligibility snippet survives a repeated headline", async t => {
  const description = "Eligible students can apply for Rs. 5000 before May 31.";
  const story = news.replace("&lt;/a&gt;&amp;nbsp;Paper", "&lt;/a&gt;&amp;nbsp;" + description + " Paper");
  mockFeeds(t, rss(""), rss(story + story.replace("/rss/articles/abc?oc=5", "/articles/abc?hl=en")));
  const db = mockDatabase();
  assert.equal((await syncUpdates(db)).processed, 1);
  assert.equal(db.writes[0].rows[0].summary, description);
  assert.equal(db.writes[0].rows[0].official_url, "https://news.google.com/rss/articles/abc");
});
