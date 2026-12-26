import { database } from "../server/db.js";
import { publicGet } from "../server/http.js";
import {
  LIVE_SYNC_TIMEOUT_MS,
  MAX_AGE_DAYS,
  ensureFreshUpdates,
  filterRecentRows,
  getLastSyncedAt,
  sortByNewest,
} from "../server/sync.js";

const SELECT_FIELDS = "id,title,summary,official_url,source,published_at,created_at";

async function readStoredUpdates(limit = 100) {
  const { data, error } = await database().from("scheme_updates")
    .select(SELECT_FIELDS)
    .order("published_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export default async function updates(req, res) {
  if (!publicGet(req, res)) return;
  const bypassCache = String(req.query?.refresh || "").toLowerCase() === "true";
  try {
    let rows = await readStoredUpdates(100);
    const syncState = await ensureFreshUpdates(rows, {
      forceRefresh: bypassCache,
      timeoutMs: LIVE_SYNC_TIMEOUT_MS,
    });
    if (syncState.refreshed) {
      try {
        rows = await readStoredUpdates(100);
      } catch (err) {
        console.warn("Post-sync read failed; serving previous rows:", err?.message || err);
      }
    }

    const recent = filterRecentRows(rows, MAX_AGE_DAYS, { allowUndated: true });
    const sorted = sortByNewest(recent).slice(0, 30);
    res.setHeader(
      "Cache-Control",
      bypassCache
        ? "no-store, no-cache, must-revalidate"
        : "s-maxage=900, stale-while-revalidate=300"
    );
    return res.status(200).json({
      updates: sorted,
      last_updated: getLastSyncedAt(rows),
    });
  } catch (err) {
    console.error("Failed to fetch scheme releases:", err?.message || err);
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({ error: "updates_unavailable" });
  }
}
