import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim();

if (!url || !serviceKey || !bucket) {
  console.error("Supabase check failed: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET are required.");
  process.exit(1);
}

let parsedUrl;
try {
  parsedUrl = new URL(url);
} catch {
  console.error("Supabase check failed: SUPABASE_URL is invalid.");
  process.exit(1);
}

if (
  parsedUrl.protocol !== "https:" ||
  !parsedUrl.hostname.endsWith(".supabase.co") ||
  parsedUrl.hostname.endsWith(".storage.supabase.co") ||
  !["", "/"].includes(parsedUrl.pathname)
) {
  console.error("Supabase check failed: use https://<project-ref>.supabase.co, not the S3 compatibility endpoint.");
  process.exit(1);
}

const client = createClient(parsedUrl.origin, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { data, error } = await client.storage.getBucket(bucket);

if (error) {
  console.error("Supabase check failed: " + error.message);
  process.exit(1);
}

console.log("Supabase check passed: private bucket is reachable (" + data.name + ").");