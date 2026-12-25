import { createClient } from "@supabase/supabase-js";

// The dashboard can supply either the project URL or the REST endpoint.
export function database(write = false) {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
  const keyName = write ? "SUPABASE_SERVICE_ROLE_KEY" : "SUPABASE_ANON_KEY";
  const key = process.env[keyName]?.trim();
  if (!url) throw new Error("Missing SUPABASE_URL");
  if (!key || key.startsWith("your-")) throw new Error(`Missing ${keyName}`);
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    db: { timeout: 8000, retry: false },
  });
}
