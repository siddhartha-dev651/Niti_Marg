import { timingSafeEqual } from "node:crypto";
import { database } from "../server/db.js";
import { syncUpdates } from "../server/sync.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Allow", "POST");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  const secret = process.env.SYNC_SECRET?.trim();
  if (!secret || secret.startsWith("your-")) return res.status(503).json({ error: "unconfigured" });
  const supplied = Buffer.from(req.headers.authorization || "");
  const expected = Buffer.from("Bearer " + secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return res.status(401).json({ error: "unauthorized" });
  }
  try {
    const result = await syncUpdates(database(true));
    return res.status(200).json({ ok: true, ...result });
  } catch {
    return res.status(502).json({ error: "sync_failed" });
  }
}
