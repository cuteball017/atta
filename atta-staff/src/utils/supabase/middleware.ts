import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

const COOKIE_MAX_AGE = 60 * 60 * 8; // 8 hours — must match server.ts

// Middleware helper: refreshes the session if needed and propagates updated
// cookies onto the outgoing response. Returns the response (with cookies
// pre-applied), the authenticated user, and the Supabase client so the caller
// can run additional checks (e.g. MFA assurance level) without rebuilding it.
//
// `requestHeaders` are the headers forwarded to SSR (the middleware adds the
// per-request CSP nonce there — Next reads it to stamp its inline scripts).
// Because we forward explicit headers rather than the request object, the
// cookie header is re-synced after a token refresh so Server Components see
// the refreshed session.
export async function updateSession(
  request: NextRequest,
  requestHeaders: Headers
): Promise<{
  supabaseResponse: NextResponse;
  user: Awaited<ReturnType<SupabaseClient["auth"]["getUser"]>>["data"]["user"];
  supabase: SupabaseClient;
}> {
  let supabaseResponse = NextResponse.next({
    request: { headers: requestHeaders },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          // Keep the forwarded cookie header in sync with the refreshed
          // tokens (we forward explicit headers, not the request object).
          requestHeaders.set(
            "cookie",
            request.cookies
              .getAll()
              .map((c) => `${c.name}=${c.value}`)
              .join("; ")
          );
          supabaseResponse = NextResponse.next({
            request: { headers: requestHeaders },
          });
          cookiesToSet.forEach(({ name, value, options }) => {
            // Same rule as server.ts: an empty value is a deletion — don't
            // override its maxAge, or the cookie survives as an empty shell.
            supabaseResponse.cookies.set(
              name,
              value,
              value ? { ...options, maxAge: COOKIE_MAX_AGE } : options
            );
          });
        },
      },
    }
  );

  // IMPORTANT: getUser() validates the JWT signature with Supabase and
  // auto-refreshes the access token if expired. Don't replace with getSession()
  // — that one doesn't trigger refresh.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { supabaseResponse, user, supabase };
}
