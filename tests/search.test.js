import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import search from "../netlify/functions/search.js";
import updates from "../netlify/functions/updates.js";
import askAI from "../api/ask-ai.js";

Object.assign(process.env, {
  SUPABASE_URL: "https://project.supabase.co/rest/v1/",
  SUPABASE_ANON_KEY: "public-test-key",
  SUPABASE_SERVICE_ROLE_KEY: "backend-test-key",
  SEARCH_API_KEY: "tavily-test-key",
  GEMINI_API_KEY: "gemini-test-key",
});
const offline = JSON.parse(readFileSync("assets/offline-fallback-schemes.json"));
const request = (path, method = "GET") => new Request("https://example.org/api/" + path, {
  method, headers: { origin: "https://localhost" },
});
const run = async params => (await search(request("search?" + new URLSearchParams(params)))).json();

const hit = {
  url: "https://www.myscheme.gov.in/schemes/solar-grant", title: "Solar Grant",
  content: "Solar Grant provides funding for rooftop panels. Eligible households in Maharashtra can apply with proof of residence.",
};
const item = {
  source: 0, title: hit.title, category: "Energy", state: "Maharashtra",
  eligibility: "Eligible households in Maharashtra can apply with proof of residence.",
  benefits: "Funding for rooftop panels", documents_required: ["proof of residence", "unsupported document"],
  keywords: ["solar", "not in source"], official_url: "https://untrusted.invalid", source_type: "seed",
};

function mockServices(t, { full = [], fuzzy = [], hits = [hit], extracted = [item], failure, grounding } = {}) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const { hostname, pathname, searchParams } = new URL(input);
    const method = init.method;
    const headers = new Headers(init.headers);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ hostname, pathname, searchParams, method, body, headers });
    if (failure === hostname || (hostname === "project.supabase.co" && failure === method)) return new Response("redacted", { status: 503 });
    if (hostname === "project.supabase.co") {
      if (method === "POST") return new Response(null, { status: 201 });
      if (pathname === "/rest/v1/scheme_updates") return Response.json([{ title: "Announcement" }]);
      return Response.json(searchParams.has("search_vector") ? full : fuzzy);
    }
    if (hostname === "api.tavily.com") return Response.json({ results: hits });
    if (hostname === "generativelanguage.googleapis.com") {
      if (grounding === 429) return new Response(null, { status: 429 });
      if (grounding) return Response.json({ candidates: [grounding] });
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(extracted) }] } }] });
    }
    throw new Error("Unexpected host");
  });
  return calls;
}

test("public endpoints accept WebView preflight and reject unsupported methods", async () => {
  for (const fn of [search, updates]) {
    const res = await fn(request("test", "OPTIONS"));
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
    assert.equal((await fn(request("test", "POST"))).status, 405);
  }
  const res = await askAI.fetch(request("ask-ai", "OPTIONS"));
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://localhost");
});

function withoutTavily(t) {
  const previous = process.env.SEARCH_API_KEY;
  t.after(() => { process.env.SEARCH_API_KEY = previous; });
  process.env.SEARCH_API_KEY = "your-search-api-key";
}

test("Gemini backup displays only complete official citations and never writes grounded results", async t => {
  withoutTavily(t);
  const text = "Solar Grant provides funding for rooftop panels.";
  const meta = {
    groundingChunks: [{ web: { uri: hit.url } }],
    groundingSupports: [{ segment: { text }, groundingChunkIndices: [0] }],
    searchEntryPoint: { renderedContent: "<div>Google Search</div>" },
  };
  const grounding = { finishReason: "STOP", content: { parts: [{ text }] }, groundingMetadata: meta };
  const calls = mockServices(t, { grounding });
  assert.equal((await run({ q: "solar", phase: "instant" })).needsLive, true);
  assert.equal(calls.length, 2);
  const data = await run({ q: "solar" });
  assert.equal(data.answer.text, text);
  assert.equal(data.answer.sources[0].url, hit.url);
  assert.equal(data.answer.suggestions, meta.searchEntryPoint.renderedContent);
  assert.equal(data.schemes.length, 0);
  assert.deepEqual(calls.at(-1).body.tools, [{ googleSearch: {} }]);
  meta.groundingChunks[0].web.uri = "https://www.gov.in.fake.example/a";
  assert.equal((await run({ q: "solar" })).answer, null);
  meta.groundingChunks[0].web.uri = hit.url;
  grounding.content.parts[0].text += " Unverified extra claim.";
  assert.equal((await run({ q: "solar" })).answer, null);
  assert.ok(calls.every(c => c.method === "GET" || c.hostname === "generativelanguage.googleapis.com"));
});

test("Gemini quota errors leave instant results available", async t => {
  withoutTavily(t);
  mockServices(t, { full: [offline[0]], grounding: 429 });
  const data = await run({ q: "kisan" });
  assert.equal(data.warning, "busy");
  assert.equal(data.schemes.length, 1);
});

test("a single common word on the page does not justify saving an unrelated scheme", async t => {
  const calls = mockServices(t, { hits: [{ ...hit, content: hit.content + " See also housing grants." }] });
  assert.equal((await run({ q: "housing grant" })).discovered, 0);
  assert.equal(calls.at(-1).hostname, "generativelanguage.googleapis.com");
});

test("invalid and private queries stop before any provider request", async t => {
  const calls = mockServices(t);
  for (const query of ["q=%2B%26%21", "q=123456789012", "state=%25", "q=" + "x".repeat(161)]) {
    assert.equal((await search(request("search?" + query))).status, 400);
  }
  assert.equal(calls.length, 0);
});

test("two keyword hits skip providers and preserve state and category filters", async t => {
  const calls = mockServices(t, { full: [offline[1], offline[0]] });
  const data = await run({ q: "kisan", state: "Central", category: "Agriculture" });
  assert.equal(data.schemes[0].slug, offline[0].slug);
  assert.equal(data.needsLive, false);
  assert.equal(calls.length, 1);
  const [read] = calls;
  assert.equal(read.pathname, "/rest/v1/schemes");
  assert.equal(read.headers.get("apikey"), "public-test-key");
  assert.equal(read.searchParams.get("state"), "ilike.Central");
  assert.equal(read.searchParams.get("category"), "ilike.Agriculture");
  assert.equal(read.searchParams.get("search_vector"), "fts(simple).kisan:*");
});

test("typos match the keyword array, and a blank browse never triggers discovery", async t => {
  const calls = mockServices(t, { fuzzy: offline.slice(0, 3) });
  const data = await run({ q: "kisna" });
  assert.equal(data.schemes.length, 3);
  assert.equal(calls.length, 2);
  const result = await run({ state: "others" });
  assert.equal(result.needsLive, false);
  assert.deepEqual(calls.at(-1).searchParams.getAll("state"), ["neq.Central", "neq.Uttar Pradesh"]);
  assert.equal(calls.length, 3);
});

test("one match returns immediately, then a direct search adds only a sourced, filtered discovery", async t => {
  const prior = { ...offline[23], state: "Maharashtra" };
  const calls = mockServices(t, {
    full: [prior], fuzzy: [prior],
    hits: [{ ...hit, url: "https://myscheme.gov.in.example.org/a", content: "bad domain" }, hit],
    extracted: [item, { ...item, source: 99 }, { ...item, title: "Invented Grant" }, item],
  });
  const query = { q: "solar", category: "Energy", state: "Maharashtra" };
  const instant = await run({ ...query, phase: "instant" });
  assert.equal(instant.needsLive, true);
  assert.equal(instant.schemes.length, 1);
  assert.equal(calls.length, 2);
  const data = await run(query);
  assert.equal(data.discovered, 1);
  assert.equal(data.schemes.length, 2);
  const [tavily, gemini, write] = calls.slice(-3);
  assert.deepEqual(tavily.body.include_domains, ["gov.in", "nic.in", "myscheme.gov.in", "pib.gov.in"]);
  assert.equal(tavily.headers.get("authorization"), "Bearer tavily-test-key");
  assert.equal(gemini.headers.get("x-goog-api-key"), "gemini-test-key");
  assert.ok(!JSON.stringify(gemini.body).includes("bad domain"));
  assert.equal(write.method, "POST");
  assert.equal(write.headers.get("apikey"), "backend-test-key");
  assert.match(write.headers.get("prefer"), /ignore-duplicates/);
  assert.equal(write.searchParams.get("on_conflict"), "slug");
  assert.deepEqual(write.body, [{
    slug: "solar-grant", title: hit.title, state: "Maharashtra", category: "Energy",
    eligibility: item.eligibility, benefits: item.benefits, keywords: ["solar"],
    documents_required: ["proof of residence"], official_url: hit.url, source_type: "live_discovered",
  }]);
  assert.doesNotMatch(JSON.stringify(data), /test-key|untrusted/);
});

test("unofficial sites, missing evidence, mismatched filters and model-only links never cause writes", async t => {
  const calls = mockServices(t, { hits: ["https://gov.in@bad.example/", "https://badgov.in/", "http://pib.gov.in/", "file:///"].map(url => ({ ...hit, url })) });
  assert.equal((await run({ q: "solar" })).discovered, 0);
  assert.equal(calls.at(-1).hostname, "api.tavily.com");
  t.mock.restoreAll();
  const second = mockServices(t, { extracted: [item, { ...item, state: "Central", eligibility: "fiction", benefits: "fiction" }] });
  assert.equal((await run({ q: "solar", state: "Central" })).discovered, 0);
  assert.equal(second.at(-1).hostname, "generativelanguage.googleapis.com");
});

test("provider and write failures retain available results, while database outages signal offline mode", async t => {
  mockServices(t, { full: [offline[0]], failure: "api.tavily.com" });
  const result = await run({ q: "kisan" });
  assert.equal(result.warning, "unavailable");
  assert.equal(result.schemes.length, 1);
  t.mock.restoreAll();
  mockServices(t, { failure: "POST" });
  const unsaved = await run({ q: "solar" });
  assert.equal(unsaved.warning, "save_failed");
  assert.equal(unsaved.discovered, 1);
  t.mock.restoreAll();
  mockServices(t, { failure: "GET" });
  assert.equal((await search(request("search?q=solar"))).status, 503);
  assert.equal((await updates(request("updates"))).status, 503);
});

test("announcements are read with the public key, newest first", async t => {
  const calls = mockServices(t);
  const result = await (await updates(request("updates"))).json();
  assert.equal(result.updates[0].title, "Announcement");
  assert.equal(calls[0].searchParams.get("order"), "published_at.desc.nullslast,created_at.desc");
  assert.equal(calls[0].headers.get("apikey"), "public-test-key");
});
