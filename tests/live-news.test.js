import test from "node:test";
import assert from "node:assert/strict";
import liveNews, { resetLiveNewsCache } from "../api/live-news.js";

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

const makeRss = items => `<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Feed</title>${items}</channel></rss>`;

test("live-news validates category and sets Cache-Control for normal vs refresh=true", async t => {
  resetLiveNewsCache();
  const prevKey = process.env.SEARCH_API_KEY;
  process.env.SEARCH_API_KEY = "tavily-test-key";
  t.after(() => {
    if (prevKey === undefined) delete process.env.SEARCH_API_KEY;
    else process.env.SEARCH_API_KEY = prevKey;
  });

  const badRes = mockRes();
  await liveNews({ method: "GET", query: { category: "sports" } }, badRes);
  assert.equal(badRes.statusCode, 400);

  const older = new Date(Date.now() - 6 * 3_600_000).toUTCString();
  const newer = new Date(Date.now() - 1 * 3_600_000).toUTCString();
  let tavilyDays = null;

  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    if (parsed.hostname === "api.tavily.com") {
      const payload = JSON.parse(init.body);
      assert.equal(payload.topic, "news");
      tavilyDays = payload.days;
      return Response.json({
        results: [{
          title: "UP Cabinet clears new civic infrastructure policy - Amar Ujala",
          url: "https://www.amarujala.com/lucknow/up-cabinet-policy?utm_source=test",
          content: "Lucknow: Uttar Pradesh approves urban civic project.",
          published_date: new Date(Date.now() - 30 * 60_000).toISOString(),
        }],
      });
    }
    if (parsed.hostname.endsWith("newsonair.gov.in")) {
      return new Response(makeRss(`<item>
        <title>UP government launches digital ration portal in Lucknow</title>
        <link>https://www.newsonair.gov.in/up-ration-portal</link>
        <description>Uttar Pradesh residents can update ration cards online.</description>
        <pubDate>${older}</pubDate>
        <media:content url="https://www.newsonair.gov.in/media/ration.jpg" medium="image" />
      </item>`));
    }
    if (parsed.hostname.endsWith("pib.gov.in")) {
      return new Response(makeRss(`<item>
        <title>UP government launches digital ration portal in Lucknow</title>
        <link>https://pib.gov.in/PressReleaseIframePage.aspx?PRID=4242</link>
        <description>Official Uttar Pradesh portal release.</description>
        <pubDate>${newer}</pubDate>
      </item>`));
    }
    throw new Error("Simulated feed timeout: " + url);
  });

  const res = mockRes();
  await liveNews({ method: "GET", query: { category: "up", limit: "10" } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(tavilyDays, 2);
  assert.equal(res.headers.get("Cache-Control"), "s-maxage=900, stale-while-revalidate=300");
  assert.equal(res.body.ok, true);
  assert.equal(res.body.category, "up");
  assert.equal(res.body.count, 2);
  // Deduplicated duplicate headline keeps official PIB + newer date + fallback imageUrl from NewsOnAir.
  assert.equal(res.body.articles[0].sourceName, "Amar Ujala");
  assert.equal(res.body.articles[1].sourceName, "PIB");
  assert.equal(res.body.articles[1].imageUrl, "https://www.newsonair.gov.in/media/ration.jpg");

  const refreshRes = mockRes();
  await liveNews({ method: "GET", query: { category: "up", refresh: "true" } }, refreshRes);
  assert.equal(refreshRes.statusCode, 200);
  assert.equal(refreshRes.headers.get("Cache-Control"), "no-store, no-cache, must-revalidate");
});
