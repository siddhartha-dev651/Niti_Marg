import { database } from "../server/db.js";
import { publicGet } from "../server/http.js";
import {
  LIVE_SYNC_TIMEOUT_MS,
  MAX_AGE_DAYS,
  STALE_AFTER_MS,
  ensureFreshUpdates,
  filterRecentRows,
  getLastSyncedAt,
  sortByNewest,
  toLiveUpdateItem,
} from "../server/sync.js";

const VALID_CATEGORIES = new Set(["all", "central", "up", "state", "deadlines"]);
const SELECT_FIELDS = "id,title,summary,official_url,source,published_at,created_at";

function parseBoundedInt(raw, fallback, min, max) {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return fallback;
  const value = Number.parseInt(text, 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function mergeByUrl(primaryRows, fallbackRows) {
  const seen = new Set();
  const merged = [];
  for (const row of [...primaryRows, ...fallbackRows]) {
    const key = String(row?.official_url || "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
  }
  return merged;
}

async function readStoredUpdates(limit = 150) {
  const { data, error } = await database().from("scheme_updates")
    .select(SELECT_FIELDS)
    .order("published_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export default async function liveUpdates(req, res) {
  if (!publicGet(req, res)) return;

  const rawCategory = String(req.query?.category ?? "all").trim().toLowerCase() || "all";
  if (!VALID_CATEGORIES.has(rawCategory)) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(400).json({ ok: false, error: "invalid_category" });
  }

  const limit = parseBoundedInt(req.query?.limit, 20, 1, 50);
  const offset = parseBoundedInt(req.query?.offset, 0, 0, 1000);
  const bypassCache = String(req.query?.refresh || "").toLowerCase() === "true";

  try {
    let rows = await readStoredUpdates(150);
    const syncState = await ensureFreshUpdates(rows, {
      forceRefresh: bypassCache,
      timeoutMs: LIVE_SYNC_TIMEOUT_MS,
      staleAfterMs: STALE_AFTER_MS,
    });
    if (syncState.refreshed) {
      try {
        rows = await readStoredUpdates(150);
      } catch (err) {
        console.warn("Post-sync read failed; serving merged rows:", err?.message || err);
      }
      if (syncState.freshRows?.length) {
        rows = mergeByUrl(rows, syncState.freshRows);
      }
    }

    const recent = filterRecentRows(rows, MAX_AGE_DAYS, { allowUndated: false });
    const sorted = sortByNewest(recent);
    const classified = sorted.map(toLiveUpdateItem).filter(item => item.title && item.sourceUrl);
    const filtered = rawCategory === "all"
      ? classified
      : classified.filter(item => item.category === rawCategory);
    const items = filtered.slice(offset, offset + limit);

    res.setHeader(
      "Cache-Control",
      bypassCache
        ? "no-store, no-cache, must-revalidate"
        : "s-maxage=900, stale-while-revalidate=300"
    );
    return res.status(200).json({
      ok: true,
      lastSyncedAt: getLastSyncedAt(rows),
      count: items.length,
      items,
    });
  } catch (err) {
    console.error("Failed to fetch live updates:", err?.message || err);
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({ ok: false, error: "updates_unavailable" });
  }
}
