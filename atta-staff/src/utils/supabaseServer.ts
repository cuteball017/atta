import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import {
  REMEMBER_DEVICE_COOKIE,
  isRememberValid,
} from "@/utils/rememberDevice";
import { MFA_ENFORCED } from "@/utils/mfaPolicy";

// Verifies the request carries a valid Supabase session (signature-checked by
// Supabase, auto-refreshed by the SSR helper) AND — mirroring the page
// middleware exactly — that the session passed MFA (aal2) or comes from a
// validly remembered device. Without this, an aal1 session (password only, MFA
// never entered) could bypass the MFA gate by calling the APIs directly.
//
// The MFA enrollment/verification routes opt out via { requireAal2: false }:
// they are the routes that PRODUCE aal2, so demanding it would deadlock login.
// Returns { user, supabase } on success, or a 401 NextResponse for the route.
export async function requireUser(
  opts: { requireAal2?: boolean } = {}
): Promise<
  | { user: User; supabase: SupabaseClient; error?: never }
  | { error: NextResponse; user?: never; supabase?: never }
> {
  const { requireAal2 = true } = opts;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  // Applies only while MFA_ENFORCED (src/utils/mfaPolicy.ts) is true.
  if (MFA_ENFORCED && requireAal2) {
    // Same rule as middleware.ts (kept in sync): an aal1 session is allowed
    // only when the account has a verified factor AND this device holds a
    // valid remember cookie. Accounts with no verified factor yet
    // (pre-enrollment) are rejected — data APIs open up only after MFA setup,
    // exactly like the pages. If the AAL lookup itself fails we fail open,
    // matching the middleware's behavior.
    const { data: aal } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.currentLevel !== "aal2") {
      const remembered =
        aal.nextLevel === "aal2" &&
        (await isRememberValid(
          (await cookies()).get(REMEMBER_DEVICE_COOKIE)?.value,
          Date.now()
        ));
      if (!remembered) {
        return {
          error: NextResponse.json({ error: "MFA required" }, { status: 401 }),
        };
      }
    }
  }

  return { user: data.user, supabase };
}
