import { database } from "../server/db.js";
import { publicGet } from "../server/http.js";

export default async function updates(req, res) {
  if (!publicGet(req, res)) return;
  try {
    const { data, error } = await database().from("scheme_updates")
      .select("id,title,summary,official_url,source,published_at,created_at")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }).limit(30);
    if (error) throw error;
    return res.status(200).json({ updates: data });
  } catch {
    return res.status(503).json({ error: "updates_unavailable" });
  }
}
