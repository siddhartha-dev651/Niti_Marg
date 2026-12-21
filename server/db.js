import { createClient } from "@supabase/supabase-js";

// The dashboard can supply either the project URL or the REST endpoint.
export function database(write = false) {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/rest\/v1\/?$/, "");
  const key = (write ? process.env.SUPABASE_SERVICE_ROLE_KEY : process.env.SUPABASE_ANON_KEY)?.trim();
  if (!url || !key || key.startsWith("your-")) throw new Error("Database is not configured");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    db: { timeout: 5000, retry: false },
  });
}
