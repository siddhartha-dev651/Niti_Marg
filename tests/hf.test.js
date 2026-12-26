import test from "node:test";
import assert from "node:assert/strict";
import {
  EMBEDDING_DIM,
  HF_EMBED_URL,
  HF_WHISPER_URL,
  cosineSimilarity,
  embedText,
  toPgVector,
} from "../server/hf.js";
import { mergeSchemes, semanticLookup } from "../server/catalog.js";
import { executeSearch } from "../api/search.js";
import voiceSearch from "../api/voice-search.js";
import { resetSyncState, syncUpdates } from "../server/sync.js";

function withEnv(t, vars) {
  const previous = {};
  for (const [k, v] of Object.entries(vars)) {
    previous[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  t.after(() => {
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

function makeVec(seed) {
  const vec = new Array(EMBEDDING_DIM).fill(0);
  vec[seed % EMBEDDING_DIM] = 1;
  return vec;
}

function makeWavBuffer() {
  const buf = Buffer.alloc(128);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(120, 4);
  buf.write("WAVE", 8, "ascii");
  return buf;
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

test("embedText handles pooled and token-level E5 outputs and cosineSimilarity is exact", async t => {
  withEnv(t, { HF_TOKEN: "hf_test_token" });
  const a = makeVec(0);
  const b = makeVec(1);
  assert.equal(cosineSimilarity(a, a), 1);
  assert.equal(cosineSimilarity(a, b), 0);
  assert.ok(toPgVector(a).startsWith("[1,0,"));

  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, HF_EMBED_URL);
    const body = JSON.parse(init.body);
    assert.equal(body.inputs[0], "query: kisan ke liye paisa");
    // Return token-level matrix [2][384] to exercise mean pooling.
    return Response.json([[a, a]]);
  });

  const vec = await embedText("kisan ke liye paisa");
  assert.equal(vec.length, EMBEDDING_DIM);
  assert.ok(Math.abs(cosineSimilarity(vec, a) - 1) < 1e-6);
});

test("semanticLookup calls match_schemes RPC and strips similarity before merging", async () => {
  let rpcArgs = null;
  const db = {
    async rpc(name, args) {
      assert.equal(name, "match_schemes");
      rpcArgs = args;
      return {
        data: [{ slug: "pm-kisan", title: "PM-KISAN", similarity: 0.87 }],
        error: null,
      };
    },
  };
  const semantic = await semanticLookup(db, { state: "Central", category: "Agriculture" }, makeVec(0));
  assert.equal(rpcArgs.filter_state, "Central");
  assert.equal(rpcArgs.filter_category, "Agriculture");
  assert.equal("similarity" in semantic[0], false);
  const merged = mergeSchemes([{ slug: "pm-kisan", title: "PM-KISAN Keyword" }, { slug: "kcc", title: "KCC" }], semantic);
  assert.deepEqual(merged.map(r => r.slug), ["pm-kisan", "kcc"]);
});

test("semantic search satisfies Hinglish query before Tavily fallback", async t => {
  withEnv(t, {
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    HF_TOKEN: "hf_test_token",
    SEARCH_API_KEY: "tavily-key",
    GEMINI_API_KEY: "gemini-key",
  });
  let tavilyCalled = false;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    if (parsed.hostname === "api.tavily.com") {
      tavilyCalled = true;
      return Response.json({ results: [] });
    }
    if (url === HF_EMBED_URL) return Response.json([makeVec(0)]);
    if (parsed.pathname === "/rest/v1/rpc/match_schemes") {
      return Response.json([
        { slug: "pm-kisan", title: "PM-KISAN", state: "Central", category: "Agriculture", similarity: 0.86 },
        { slug: "pm-fasal-bima", title: "PM Fasal Bima", state: "Central", category: "Agriculture", similarity: 0.82 },
      ]);
    }
    if (parsed.pathname === "/rest/v1/schemes") return Response.json([]);
    throw new Error("Unexpected fetch: " + url + " " + init?.method);
  });

  const { status, body } = await executeSearch({ q: "gareeb kisan ke liye madad", state: "", category: "" });
  assert.equal(status, 200);
  assert.equal(body.schemes.length, 2);
  assert.equal(body.needsLive, false);
  assert.equal(tavilyCalled, false);
});

test("voice-search accepts base64 WAV, transcribes with Whisper, and runs search pipeline", async t => {
  withEnv(t, {
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
    HF_TOKEN: "hf_test_token",
    SEARCH_API_KEY: undefined,
    GEMINI_API_KEY: undefined,
  });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === HF_WHISPER_URL) {
      assert.equal(init.headers["Content-Type"], "audio/wav");
      return Response.json({ text: "PM Kisan Yojana" });
    }
    if (url === HF_EMBED_URL) return Response.json([makeVec(2)]);
    if (String(url).includes("/rest/v1/rpc/match_schemes")) {
      return Response.json([
        { slug: "kcc", title: "Kisan Credit Card", state: "Central", category: "Agriculture", keywords: ["kisan"], eligibility: "", benefits: "", similarity: 0.84 },
      ]);
    }
    if (String(url).includes("/rest/v1/schemes")) {
      return Response.json([
        { slug: "pm-kisan", title: "PM-KISAN Samman Nidhi", state: "Central", category: "Agriculture", keywords: ["kisan"], eligibility: "", benefits: "" },
      ]);
    }
    throw new Error("Unexpected URL: " + url);
  });

  const res = mockRes();
  await voiceSearch({
    method: "POST",
    headers: { "content-type": "application/json" },
    query: {},
    body: { audio: makeWavBuffer().toString("base64"), mimeType: "audio/wav" },
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.transcript, "PM Kisan Yojana");
  assert.equal(res.body.results.schemes.length, 2);
});

test("voice-search accepts multipart/form-data and validates missing HF_TOKEN", async t => {
  withEnv(t, { HF_TOKEN: undefined });
  const unconf = mockRes();
  await voiceSearch({ method: "POST", headers: { "content-type": "application/json" }, query: {}, body: {} }, unconf);
  assert.equal(unconf.statusCode, 503);

  withEnv(t, {
    HF_TOKEN: "hf_test_token",
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_ANON_KEY: "anon-key",
  });
  t.mock.method(globalThis, "fetch", async url => {
    if (url === HF_WHISPER_URL) return Response.json({ text: "" });
    throw new Error("Unexpected URL: " + url);
  });

  const form = new FormData();
  form.append("audio", new Blob([makeWavBuffer()], { type: "audio/wav" }), "query.wav");
  const encoded = new Response(form);
  const rawBody = Buffer.from(await encoded.arrayBuffer());
  const ct = encoded.headers.get("content-type");

  const res = mockRes();
  await voiceSearch({ method: "POST", headers: { "content-type": ct }, query: {}, rawBody }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true, transcript: "", results: { schemes: [], needsLive: false, discovered: 0 } });
});

test("syncUpdates uses embedding cosine similarity > 0.88 to drop duplicate news coverage while keeping official PIB", async t => {
  resetSyncState();
  withEnv(t, { HF_TOKEN: "hf_test_token", SEARCH_API_KEY: "tavily-test-key" });
  const nowIso = new Date(Date.now() - 3600_000).toISOString();
  const rss = `<rss version="2.0"><channel><item>
    <title>Cabinet clears PM-KISAN 21st instalment release scheme</title>
    <link>https://pib.gov.in/PressReleaseIframePage.aspx?PRID=888</link>
    <pubDate>${new Date(Date.now() - 3600_000).toUTCString()}</pubDate>
  </item></channel></rss>`;

  const vecSame = makeVec(0);
  const vecDiff = makeVec(5);

  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    if (parsed.hostname.endsWith("pib.gov.in")) return new Response(rss);
    if (parsed.hostname === "api.tavily.com") {
      const payload = JSON.parse(init.body);
      if (payload.query.includes("Uttar Pradesh")) {
        return Response.json({
          results: [{
            title: "UP launches new Mahila Pension Scheme",
            url: "https://www.amarujala.com/up-mahila-pension",
            content: "Uttar Pradesh pension benefit scheme.",
            published_date: nowIso,
          }],
        });
      }
      return Response.json({
        results: [{
          // Different wording (won't match exact normalized title), same semantic vector -> must be skipped!
          title: "Union Cabinet approves 21st PM-KISAN payout scheme",
          url: "https://economictimes.indiatimes.com/pm-kisan-21-approved",
          content: "Centre clears instalment release.",
          published_date: nowIso,
        }],
      });
    }
    if (url === HF_EMBED_URL) {
      const inputs = JSON.parse(init.body).inputs;
      return Response.json(inputs.map(text => (text.includes("Mahila Pension") ? vecDiff : vecSame)));
    }
    throw new Error("Unexpected URL: " + url);
  });

  const writes = [];
  const db = {
    from() {
      return {
        select: () => ({ order: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }) }) }),
        upsert(rows) { writes.push(rows); return { error: null }; },
      };
    },
  };

  const result = await syncUpdates(db);
  assert.equal(result.processed, 2);
  assert.equal(writes[0].length, 2);
  assert.ok(writes[0].some(r => r.source === "PIB"));
  assert.ok(writes[0].some(r => r.source === "Amar Ujala"));
  assert.ok(writes[0].every(r => r.source !== "Economic Times"));
});
