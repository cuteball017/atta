import { NextResponse } from "next/server";
import { requireUser } from "@/utils/supabaseServer";
import { serverEnv } from "@/utils/env";

export const runtime = "nodejs";

// Begin TOTP enrollment. Returns the QR (SVG), the otpauth:// URI (for the
// "open in authenticator app" deep link), and the raw secret (for manual
// entry). The factor stays "unverified" until /api/mfa/verify confirms a code.
export async function POST() {
  try {
    // aal1 allowed: enrollment happens BEFORE the session can reach aal2.
    const auth = await requireUser({ requireAal2: false });
    if (auth.error) return auth.error;
    const { supabase } = auth;

    // Self-service re-enrollment is NOT allowed. If a verified TOTP factor
    // already exists, reject — resetting 2FA (e.g. after losing the
    // authenticator) is an ADMINISTRATOR operation (delete the factor in
    // Supabase). Only first-time setup (no verified factor) proceeds.
    // (factors.totp lists only verified factors.)
    const { data: factors } = await supabase.auth.mfa.listFactors();
    if (factors?.totp?.length) {
      return NextResponse.json({ error: "already_enrolled" }, { status: 409 });
    }
    // Clean up any half-finished (unverified) attempt before enrolling fresh.
    for (const f of factors?.all ?? []) {
      if (f.factor_type === "totp" && f.status === "unverified") {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
    }

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      issuer: serverEnv.mfa.issuer,
    });

    if (error || !data) {
      return NextResponse.json(
        { error: "Failed to start enrollment" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      factorId: data.id,
      qrSvg: data.totp.qr_code,
      secret: data.totp.secret,
      uri: data.totp.uri,
    });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
