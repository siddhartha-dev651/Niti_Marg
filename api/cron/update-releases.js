import { timingSafeEqual } from "node:crypto";
import { database } from "../../server/db.js";
import { syncUpdates } from "../../server/sync.js";

function isAuthorized(req) {
  const secret = (process.env.CRON_SECRET || process.env.SYNC_SECRET)?.trim();
  if (!secret || secret.startsWith("your-")) return "unconfigured";
  const supplied = Buffer.from(req.headers?.authorization || "");
  const expected = Buffer.from("Bearer " + secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return "unauthorized";
  }
  return "ok";
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Allow", "GET, POST");
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "method" });
  }

  const auth = isAuthorized(req);
  if (auth === "unconfigured") {
    return res.status(503).json({
      error: "unconfigured",
      detail: "Set CRON_SECRET (or SYNC_SECRET) in environment variables.",
    });
  }
  if (auth === "unauthorized") {
    return res.status(401).json({ error: "unauthorized" });
  }

  try {
    // Always use SUPABASE_SERVICE_ROLE_KEY so RLS does not block automated writes.
    const result = await syncUpdates(database(true));
    return res.status(200).json({ ok: true, ...result, synced_at: new Date().toISOString() });
  } catch (err) {
    console.error("Cron update-releases failed:", err?.message || err);
    return res.status(502).json({ error: "sync_failed" });
  }
}
