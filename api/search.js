import { database } from "../server/db.js";
import { lookup, terms } from "../server/catalog.js";
import { provider, discover, groundedAnswer } from "../server/discovery.js";
import { publicGet } from "../server/http.js";

const invalidFilter = /[^\p{L}\p{M}\p{N} &/().'-]/u;
const privateQuery = /(?:^|\D)(?:\d[ -]?){10,16}(?!\d)|\b[A-Z]{5}\d{4}[A-Z]\b|(?:otp|pin|password)\s*[:=-]?\s*\d{4,}/i;

export default async function search(req, res) {
  if (!publicGet(req, res)) return;
  const { q = "", state = "", category = "", phase = "" } = req.query;
  if (![q, state, category, phase].every(value => typeof value === "string") ||
      q.length > 160 || (q.trim() && !terms(q).length) || (phase && phase !== "instant") ||
      [state, category].some(value => value.length > 60 || invalidFilter.test(value)) ||
      privateQuery.test([q, state, category].join(" "))) {
    return res.status(400).json({ error: "invalid_query" });
  }

  const filters = { q: q.trim(), state: state.trim(), category: category.trim() };
  let schemes;
  try {
    schemes = await lookup(database(), filters);
  } catch {
    return res.status(503).json({ error: "directory_unavailable" });
  }

  // The browser can show local results before it requests the slower live phase.
  // Always recheck the threshold server-side, including on direct API calls.
  const result = { schemes, needsLive: false, discovered: 0 };
  if (!filters.q || schemes.length >= 2) return res.status(200).json(result);
  const engine = provider();
  if (!engine) return res.status(200).json({ ...result, warning: "unavailable" });
  if (phase === "instant") return res.status(200).json({ ...result, needsLive: true });

  let rows;
  try {
    if (engine === "gemini") {
      const answer = await groundedAnswer(filters);
      return res.status(200).json({ ...result, answer });
    }
    rows = await discover(filters, schemes);
  } catch (error) {
    return res.status(200).json({ ...result, warning: error.status === 429 ? "busy" : "unavailable" });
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
  return res.status(200).json(result);
}
