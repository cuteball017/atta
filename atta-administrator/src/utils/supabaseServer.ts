import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";

// Supabase client for the API routes, bound to the request's session cookies.
export async function createServerSupabaseClient(): Promise<SupabaseClient> {
  return createClient();
}

// Verifies the request carries a valid Supabase session (signature-checked by
// Supabase, auto-refreshed by the SSR helper).
// Returns { user, supabase } on success, or a 401 NextResponse for the route.
export async function requireUser(): Promise<
  | { user: User; supabase: SupabaseClient; error?: never }
  | { error: NextResponse; user?: never; supabase?: never }
> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  return { user: data.user, supabase };
}

// Like requireUser, but additionally requires the caller to be a facility ADMIN.
// This app is admin-only; every data/action route (except the auth endpoints and
// the photo/sign image proxies) should gate on this so that a merely-authenticated
// but non-admin token — obtainable by signing in directly against Supabase Auth
// with the public anon key, bypassing the login route's admin check — cannot use
// the API. It reuses requireUser (single source of truth for authentication) and
// adds one my_admin_org() round trip. Fails CLOSED: if the RPC errors, access is
// denied.
// Returns { user, supabase, orgId } on success, or a 401/403 NextResponse.
export async function requireAdmin(): Promise<
  | { user: User; supabase: SupabaseClient; orgId: string; error?: never }
  | { error: NextResponse; user?: never; supabase?: never; orgId?: never }
> {
  const auth = await requireUser();
  if (auth.error) return { error: auth.error };

  const { data: adminOrg, error } = await auth.supabase.rpc("my_admin_org");
  if (error) {
    console.error("requireAdmin: my_admin_org RPC error:", error);
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  if (!adminOrg) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user: auth.user, supabase: auth.supabase, orgId: adminOrg as string };
}
