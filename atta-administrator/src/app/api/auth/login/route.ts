import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email : null;
    const password = typeof body?.password === "string" ? body.password : null;

    if (!email || !password) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // This app is for facility ADMINS only (staff use a separate app). Verify the
    // signed-in user is an admin of some org. `my_admin_org()` returns the caller's
    // admin org_id (or null); it runs as the caller (security invoker) and relies on
    // org_members' "read own memberships" policy (using user_id = auth.uid()).
    //
    // Fail-CLOSED: grant the session only when the RPC succeeds AND returns an
    // admin org. Any other outcome — "not admin" (returned null) OR the RPC
    // itself erroring — revokes THIS session only (scope: "local" leaves their
    // other-app sessions intact) and rejects. This matches requireAdmin()
    // (single fail-closed policy for the whole app).
    const { data: adminOrg, error: roleError } = await supabase.rpc("my_admin_org");
    if (roleError || !adminOrg) {
      // Either the admin check couldn't be completed, or the account is a valid
      // non-admin. Revoke THIS session only and return the SAME 401/body as a
      // bad-credentials failure. Returning a distinct 403/NOT_ADMIN here would turn
      // this endpoint into an enumeration oracle: an attacker could confirm that a
      // guessed password is correct (and that the account is a non-admin) against
      // the shared user pool. The distinction is kept server-side only.
      if (roleError) {
        console.error("Login rejected: admin check (my_admin_org) failed:", roleError);
      } else {
        console.warn("Login rejected: authenticated user is not a facility admin");
      }
      await supabase.auth.signOut({ scope: "local" });
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Cookies are set automatically by the SSR helper via setAll().
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
