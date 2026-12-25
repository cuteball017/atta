// Photo storage: Supabase Storage, next to the records that reference the files.
// This is the SINGLE place that knows where photos are kept.
//
// Every call runs with the signed-in user's own session (anon key + RLS), like
// the INSERT into lost_items, so no storage key is needed. The policies live in
// atta-administrator/supabase/storage.sql: staff may add photos and take back
// their own unregistered ones, but cannot read or delete a registered photo.
//
// The bucket is PRIVATE and write-only for this app: we store file names in the
// DB (never URLs) and never read photos back. Cloudflare R2 only receives the
// nightly copy (workers/backup-sync).

import type { SupabaseClient } from "@supabase/supabase-js";

const PHOTO_BUCKET = "lost-item-pics";

/**
 * Store a JPEG under `key` and return that key (the value we persist to
 * lost_items.img_url — a file name, not a URL). Throws on failure.
 */
export async function putPhoto(
  supabase: SupabaseClient,
  key: string,
  body: Uint8Array
): Promise<string> {
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(key, body, {
    contentType: "image/jpeg",
    upsert: false, // refuse a taken name instead of overwriting the photo
  });
  if (error) throw error;
  return key;
}

/**
 * Best-effort delete used to clean up after a failed DB insert so we don't
 * leave orphaned photos behind.
 */
export async function safeDeletePhoto(
  supabase: SupabaseClient,
  key: string
): Promise<void> {
  const { error } = await supabase.storage.from(PHOTO_BUCKET).remove([key]);
  if (error) console.error("[storage] photo rollback failed:", error.message);
}
