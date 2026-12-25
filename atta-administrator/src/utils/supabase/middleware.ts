import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const COOKIE_MAX_AGE = 60 * 60 * 8; // 8 hours — must match server.ts

// Middleware helper: refreshes the session if needed and propagates updated
// cookies onto the outgoing response. Returns both the response (with cookies
// pre-applied) and the authenticated user, if any.
export async function updateSession(
  request: NextRequest,
  // Request headers to forward downstream (carry the per-request CSP nonce so
  // Next.js applies it to its injected scripts). Falls back to the originals.
  requestHeaders?: Headers
) {
  const headersForNext = requestHeaders ?? request.headers;
  let supabaseResponse = NextResponse.next({ request: { headers: headersForNext } });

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
          supabaseResponse = NextResponse.next({ request: { headers: headersForNext } });
          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, {
              ...options,
              // 8h policy only for real values. Empty value = deletion signal
              // (Max-Age=0 from @supabase/ssr) and must pass through untouched,
              // or the browser keeps an empty cookie shell for 8h instead of
              // deleting it. Same rule as server.ts setAll.
              ...(value ? { maxAge: COOKIE_MAX_AGE } : {}),
            });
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

  return { supabaseResponse, user };
}
