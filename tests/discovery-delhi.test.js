import test from "node:test";
import assert from "node:assert/strict";
import { executeSearch } from "../api/search.js";
import { provider } from "../server/discovery.js";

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

test("new Delhi scheme triggers live Tavily discovery using TAVILY_API_KEY even without Gemini, saves, and returns results", async t => {
  withEnv(t, {
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SEARCH_API_KEY: undefined,
    TAVILY_API_KEY: "tvly-fallback-key",
    GEMINI_API_KEY: undefined,
    HF_TOKEN: undefined,
  });

  assert.equal(provider(), "tavily");

  let savedPayload = null;
  let tavilyAuth = "";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    if (parsed.hostname === "test.supabase.co") {
      if (init.method === "POST") {
        savedPayload = JSON.parse(init.body);
        assert.equal(new Headers(init.headers).get("apikey"), "service-key");
        return new Response(null, { status: 201 });
      }
      return Response.json([]);
    }
    if (parsed.hostname === "api.tavily.com") {
      tavilyAuth = new Headers(init.headers).get("authorization");
      return Response.json({
        results: [
          {
            title: "Delhi Ladli Scheme | myScheme",
            url: "https://www.myscheme.gov.in/schemes/ladli-delhi",
            content: "Delhi Ladli Scheme provides financial assistance to eligible girl children born in Delhi. Residents of Delhi with family income below Rs. 1 lakh can apply online.",
          },
          {
            title: "Mukhyamantri Mahila Samman Yojana",
            url: "https://delhi.gov.in/schemes/mahila-samman",
            content: "Financial welfare support for eligible women residents of Delhi above 18 years.",
          },
        ],
      });
    }
    throw new Error("Unexpected fetch: " + url);
  });

  const { status, body } = await executeSearch({ q: "new Delhi scheme", state: "", category: "" });
  assert.equal(status, 200);
  assert.equal(tavilyAuth, "Bearer tvly-fallback-key");
  assert.equal(body.discovered, 2);
  assert.equal(body.schemes.length, 2);
  assert.equal(body.schemes[0].state, "Delhi");
  assert.equal(body.schemes[0].source_type, "live_discovered");
  assert.ok(Array.isArray(savedPayload) && savedPayload.length === 2);
  assert.ok(savedPayload.every(row => typeof row.last_updated === "string" && row.source_type === "live_discovered"));
});

test("discovery falls back to direct Tavily official hits when Gemini fails", async t => {
  withEnv(t, {
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    SEARCH_API_KEY: "tvly-primary-key",
    TAVILY_API_KEY: undefined,
    GEMINI_API_KEY: "gemini-broken-key",
    HF_TOKEN: undefined,
  });

  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    if (parsed.hostname === "test.supabase.co") {
      return init.method === "POST" ? new Response(null, { status: 201 }) : Response.json([]);
    }
    if (parsed.hostname === "api.tavily.com") {
      return Response.json({
        results: [
          {
            title: "Delhi Electric Vehicle Policy",
            url: "https://ev.delhi.gov.in/policy",
            content: "Subsidy benefits for eligible Delhi residents purchasing electric two-wheelers.",
          },
        ],
      });
    }
    if (parsed.hostname === "generativelanguage.googleapis.com") {
      return new Response(null, { status: 404 });
    }
    throw new Error("Unexpected fetch: " + url);
  });

  const { status, body } = await executeSearch({ q: "new Delhi scheme" });
  assert.equal(status, 200);
  assert.equal(body.discovered, 1);
  assert.equal(body.schemes[0].title, "Delhi Electric Vehicle Policy");
  assert.equal(body.schemes[0].state, "Delhi");
  assert.equal(body.schemes[0].category, "Energy");
});
