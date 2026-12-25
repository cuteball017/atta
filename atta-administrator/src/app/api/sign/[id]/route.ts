import { NextResponse } from "next/server";
import { BUCKETS, redirectToSignedUrl } from "@/utils/storage";
import { createServerSupabaseClient } from "@/utils/supabaseServer";

export const runtime = "nodejs";

// Signature names are generated server-side: "signature_<uuid>.png" or
// "signature_<timestamp>.png".
const KEY_RE = /^signature_[A-Za-z0-9_-]{1,64}\.png$/;

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const id = params.id;
  if (!KEY_RE.test(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  // No separate auth.getUser() round trip: the ownership query runs under RLS
  // via the session cookie, so an unauthenticated/expired request returns 0
  // rows → 404.
  const supabase = await createServerSupabaseClient();

  // Ownership: caller must own a lost_items row referencing this signature.
  const ownsSignature = async () => {
    const { data } = await supabase
      .from("lost_items")
      .select("id")
      .eq("sig_url", id)
      .limit(1)
      .maybeSingle();
    return !!data;
  };

  return redirectToSignedUrl(supabase, BUCKETS.signatures, id, ownsSignature());
}
