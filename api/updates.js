import { database } from "../server/db.js";
import { publicGet } from "../server/http.js";

function sortByNewest(rows) {
  return [...rows].sort((a, b) => {
    const aTime = Date.parse(a?.published_at || a?.created_at || "") || 0;
    const bTime = Date.parse(b?.published_at || b?.created_at || "") || 0;
    return bTime - aTime;
  });
}

export default async function updates(req, res) {
  if (!publicGet(req, res)) return;
  const bypassCache = String(req.query?.refresh || "").toLowerCase() === "true";
  try {
    const { data, error } = await database().from("scheme_updates")
      .select("id,title,summary,official_url,source,published_at,created_at")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw error;
    res.setHeader(
      "Cache-Control",
      bypassCache
        ? "no-store, no-cache, must-revalidate"
        : "s-maxage=3600, stale-while-revalidate=600"
    );
    const sorted = sortByNewest(data || []);
    return res.status(200).json({ updates: sorted, last_updated: new Date().toISOString() });
  } catch (err) {
    console.error("Failed to fetch scheme releases:", err?.message || err);
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({ error: "updates_unavailable" });
  }
}
