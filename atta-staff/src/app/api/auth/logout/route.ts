import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { REMEMBER_DEVICE_COOKIE } from "@/utils/rememberDevice";

export const runtime = "nodejs";

export async function POST() {
  try {
    const supabase = await createClient();

    // signOut() revokes the refresh token server-side and clears the auth
    // cookies on the browser (via the SSR helper's setAll callback).
    await supabase.auth.signOut();

    // Also clear the "remember this device" cookie so the next login requires
    // a fresh MFA verification. (Next 15: cookies() is async.)
    (await cookies()).set(REMEMBER_DEVICE_COOKIE, "", { path: "/", maxAge: 0 });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
