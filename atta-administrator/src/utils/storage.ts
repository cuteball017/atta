import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

// Photos and signatures are kept in Supabase Storage, next to the records that
// reference them. Every call below runs with the signed-in user's own session,
// so the policies in supabase/storage.sql decide what is allowed.
// Cloudflare R2 only holds the nightly copy (atta-staff/workers/backup-sync);
// this app never talks to it.
export const BUCKETS = {
  photos: "lost-item-pics",
  signatures: "signatures",
} as const;

type Bucket = (typeof BUCKETS)[keyof typeof BUCKETS];

// The browser reuses the redirect for 60 minutes, so the signed URL behind it
// has to live a little longer than that.
const SIGNED_URL_TTL = 3900;
const REDIRECT_MAX_AGE = 3600;

// Answers an image request with a redirect to a short-lived signed URL.
// `owned` is the route's own check that a record of the caller's facility uses
// this file. RLS checks the same thing when signing; running both side by side
// keeps the route safe even if a looser storage policy is ever added.
export async function redirectToSignedUrl(
  supabase: SupabaseClient,
  bucket: Bucket,
  key: string,
  owned: Promise<boolean>
): Promise<NextResponse> {
  const [isOwned, { data, error }] = await Promise.all([
    owned,
    supabase.storage.from(bucket).createSignedUrl(key, SIGNED_URL_TTL),
  ]);

  if (!isOwned || !data) {
    // Owned but not signable: the file is missing from Supabase, or the
    // policies have not been applied. Worth a log line, unlike a plain 404.
    if (isOwned) console.error(`signed URL failed (${bucket}/${key}):`, error?.message);
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(null, {
    status: 302,
    headers: {
      Location: data.signedUrl,
      "Cache-Control": `private, max-age=${REDIRECT_MAX_AGE}`,
    },
  });
}

// Stores a photo under a name that must be new: `upsert: false` refuses a taken
// name, so one facility can never overwrite another's photo.
//   created — stored now
//   reused  — the name is taken by a photo this user may already read, i.e.
//             their own earlier upload for this draft (retry after a failed insert)
//   taken   — the name belongs to a file that RLS hides from this user
export async function putPhoto(
  supabase: SupabaseClient,
  key: string,
  body: Uint8Array
): Promise<"created" | "reused" | "taken" | "failed"> {
  const photos = supabase.storage.from(BUCKETS.photos);

  const { error } = await photos.upload(key, body, {
    contentType: "image/jpeg",
    upsert: false,
  });
  if (!error) return "created";

  // The response itself is a 400; the conflict is reported in statusCode.
  if (error.statusCode !== "409") {
    console.error("photo upload failed:", error.message);
    return "failed";
  }
  const { data: existing } = await photos.info(key);
  return existing ? "reused" : "taken";
}

// Best-effort rollback after a failed registration. The delete policy covers
// only the uploader's own photos that no record uses, so a registered photo
// cannot be removed here even by mistake.
export async function discardPhotos(supabase: SupabaseClient, keys: string[]) {
  if (keys.length === 0) return;
  const { error } = await supabase.storage.from(BUCKETS.photos).remove(keys);
  if (error) console.error("photo rollback failed:", error.message);
}
