import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";

export async function POST() {
  try {
    const supabase = await createClient();

    // signOut() does two things:
    //   1. Server-side: revokes the refresh_token on Supabase (so it can't be
    //      used to mint new access tokens even if leaked).
    //   2. Client-side: writes Set-Cookie headers (via the SSR helper's
    //      setAll callback) that clear the auth cookies on the browser.
    await supabase.auth.signOut();

    // Tell the browser to wipe this site's cookies AND storage (localStorage /
    // sessionStorage / IndexedDB). This clears not just the session cookie but
    // any leftover client state — e.g. a captured-but-unregistered photo in
    // sessionStorage. "cache" is left out on purpose: the SW cache holds only
    // public static assets. (Safari support is partial, so handleLogout also
    // clears storage in JS.)
    const res = NextResponse.json({ ok: true });
    res.headers.set("Clear-Site-Data", '"cookies", "storage"');
    return res;
  } catch {
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
