import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Cookie maxAge — how long users stay logged in without re-entering password.
// Access tokens auto-refresh within this window.
const COOKIE_MAX_AGE = 60 * 60 * 8; // 8 hours

// Server-side Supabase client.
// Auto-refreshes expired tokens and writes updated cookies back to the response.
// In Server Components (which can read but not set cookies), the cookie-write
// throws and we silently swallow it — refresh still happens in middleware.
export async function createClient() {
  // Next 15: cookies() is async and must be awaited.
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              // An empty value is a DELETION (signOut etc.): pass its options
              // through untouched so maxAge: 0 actually removes the cookie.
              // Forcing our maxAge onto deletions would leave empty-value
              // cookies lingering for 8h after logout.
              cookieStore.set(
                name,
                value,
                value ? { ...options, maxAge: COOKIE_MAX_AGE } : options
              );
            });
          } catch {
            // Called from a Server Component — middleware handles the refresh,
            // so it's safe to ignore this error.
          }
        },
      },
    }
  );
}
