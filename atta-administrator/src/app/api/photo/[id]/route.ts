import { NextResponse } from "next/server";
import { BUCKETS, redirectToSignedUrl } from "@/utils/storage";
import { createServerSupabaseClient } from "@/utils/supabaseServer";

export const runtime = "nodejs";

// Path components are validated to defend against traversal / injection.
// Allow only the file-name shape we actually generate (UUID, "add_<uuid>", "sample_pic").
const KEY_RE = /^(?:add_)?[A-Za-z0-9_-]{1,128}(?:\.(?:jpg|jpeg|png|webp))?$/;

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const id = params.id;
  if (!KEY_RE.test(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  // Sample image is the only public asset; everything else goes through auth.
  if (id === "sample_pic" || id === "sample_pic.jpg") {
    return NextResponse.redirect(new URL("/sample.png", _req.url), 302);
  }

  // No separate auth.getUser() round trip: the ownership query below runs
  // under RLS using the session cookie, so an unauthenticated/expired request
  // returns 0 rows → 404. This saves one Supabase round trip per image, which
  // matters when a grid loads ~50 photos at once.
  const supabase = await createServerSupabaseClient();

  // Ownership check: the caller must own a lost_items row whose img_url or
  // add_img_url matches this key. RLS restricts the rows to this user's facility,
  // so a missing/expired cookie yields no match → 404.
  //
  // Defense-in-depth: pass `id` as a bound VALUE via .eq() instead of
  // interpolating it into a PostgREST filter string. .or() takes only a raw
  // string, so the lookup is split into two parameterized equality queries —
  // the user input can never be parsed as filter syntax, independent of the
  // KEY_RE guard above. img_url is the common case, so the add_img_url query
  // usually doesn't run.
  const ownsKey = async (column: "img_url" | "add_img_url") => {
    const { data } = await supabase
      .from("lost_items")
      .select("id")
      .eq(column, id)
      .limit(1)
      .maybeSingle();
    return !!data;
  };

  const owned = ownsKey("img_url").then((found) => found || ownsKey("add_img_url"));
  return redirectToSignedUrl(supabase, BUCKETS.photos, id, owned);
}
