import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireUser } from "@/utils/supabaseServer";
import {
  REMEMBER_DEVICE_COOKIE,
  rememberCookieMaxAge,
  signRememberToken,
} from "@/utils/rememberDevice";

export const runtime = "nodejs";

const CODE_RE = /^\d{6}$/;

// Verify a 6-digit TOTP code. Used both to confirm a fresh enrollment (client
// passes the new factorId) and at login time (we look up the verified factor).
// On success the Supabase session is upgraded to aal2; if `remember` is set we
// also drop a signed httpOnly cookie so this device can skip MFA for the
// configured window.
export async function POST(req: Request) {
  try {
    // aal1 allowed: this is the route that upgrades the session TO aal2.
    const auth = await requireUser({ requireAal2: false });
    if (auth.error) return auth.error;
    const { supabase } = auth;

    const body = await req.json().catch(() => null);
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const remember = body?.remember === true;
    let factorId =
      typeof body?.factorId === "string" ? body.factorId : "";

    if (!CODE_RE.test(code)) {
      return NextResponse.json({ error: "Invalid code" }, { status: 400 });
    }

    // Login-time path: no factorId supplied → use the verified TOTP factor.
    if (!factorId) {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      factorId = factors?.totp?.[0]?.id ?? "";
    }
    if (!factorId) {
      return NextResponse.json({ error: "No MFA factor" }, { status: 400 });
    }

    const { data: challenge, error: chErr } =
      await supabase.auth.mfa.challenge({ factorId });
    if (chErr || !challenge) {
      return NextResponse.json({ error: "Challenge failed" }, { status: 400 });
    }

    const { error: vErr } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.id,
      code,
    });
    if (vErr) {
      return NextResponse.json({ error: "Verification failed" }, { status: 401 });
    }

    // Optionally remember this device. Cookie set through next/headers so it
    // rides the same response as the upgraded session cookies.
    if (remember && rememberCookieMaxAge() > 0) {
      const token = await signRememberToken(Date.now());
      // Next 15: cookies() is async.
      (await cookies()).set(REMEMBER_DEVICE_COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: rememberCookieMaxAge(),
      });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
