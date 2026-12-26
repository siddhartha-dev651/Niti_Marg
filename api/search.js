import { database } from "../server/db.js";
import { lookup, mergeSchemes, semanticLookup, terms } from "../server/catalog.js";
import { provider, discover, groundedAnswer } from "../server/discovery.js";
import { embedText, hasHfToken } from "../server/hf.js";
import { publicGet } from "../server/http.js";

const invalidFilter = /[^\p{L}\p{M}\p{N} &/().'-]/u;
const privateQuery = /(?:^|\D)(?:\d[ -]?){10,16}(?!\d)|\b[A-Z]{5}\d{4}[A-Z]\b|(?:otp|pin|password)\s*[:=-]?\s*\d{4,}/i;

export async function executeSearch(rawParams = {}) {
  const { q = "", state = "", category = "", phase = "" } = rawParams;
  if (![q, state, category, phase].every(value => typeof value === "string") ||
      q.length > 160 || (q.trim() && !terms(q).length) || (phase && phase !== "instant") ||
      [state, category].some(value => value.length > 60 || invalidFilter.test(value)) ||
      privateQuery.test([q, state, category].join(" "))) {
    return { status: 400, body: { error: "invalid_query" } };
  }

  const filters = { q: q.trim(), state: state.trim(), category: category.trim() };
  const db = database();
  let schemes;
  try {
    schemes = await lookup(db, filters);
  } catch {
    return { status: 503, body: { error: "directory_unavailable" } };
  }

  // Before falling back to Tavily, run Hindi/Hinglish semantic search via HF embeddings
  // + Supabase pgvector match_schemes RPC when keyword matches are scarce.
  if (filters.q && schemes.length < 2 && hasHfToken()) {
    try {
      const embedding = await embedText(filters.q, {
        kind: "query",
        timeoutMs: phase === "instant" ? 4000 : 5000,
      });
      if (embedding) {
        const semanticMatches = await semanticLookup(db, filters, embedding, {
          threshold: 0.76,
          limit: 10,
        });
        if (semanticMatches.length) {
          schemes = mergeSchemes(schemes, semanticMatches);
        }
      }
    } catch (err) {
      // Non-fatal: continue with keyword hits and normal fallback if HF is cold or unavailable.
      console.warn("Semantic search skipped:", err?.message || err);
    }
  }

  // The browser can show local results before it requests the slower live phase.
  // Always recheck the threshold server-side, including on direct API calls.
  const result = { schemes, needsLive: false, discovered: 0 };
  if (!filters.q || schemes.length >= 2) return { status: 200, body: result };
  const engine = provider();
  if (!engine) return { status: 200, body: { ...result, warning: "unavailable" } };
  if (phase === "instant") return { status: 200, body: { ...result, needsLive: true } };

  let rows;
  try {
    if (engine === "gemini") {
      const answer = await groundedAnswer(filters);
      return { status: 200, body: { ...result, answer } };
    }
    rows = await discover(filters, schemes);
  } catch (error) {
    console.warn("Live scheme discovery failed:", error?.message || error);
    return { status: 200, body: { ...result, warning: error.status === 429 ? "busy" : "unavailable" } };
  }
  if (rows.length) {
    try {
      const now = new Date().toISOString();
      const payload = rows.map(row => ({ ...row, last_updated: now }));
      // Never let an external discovery overwrite a curated seed on slug conflict.
      // Requires SUPABASE_SERVICE_ROLE_KEY so RLS does not block writes.
      const { error } = await database(true).from("schemes")
        .upsert(payload, { onConflict: "slug", ignoreDuplicates: true });
      if (error) throw error;
    } catch (err) {
      console.error("Failed to save discovered schemes:", err?.message || err);
      result.warning = "save_failed";
    }
    result.schemes = [...schemes, ...rows];
    result.discovered = rows.length;
  }
  return { status: 200, body: result };
}

export default async function search(req, res) {
  if (!publicGet(req, res)) return;
  const { status, body } = await executeSearch(req.query);
  return res.status(status).json(body);
}
