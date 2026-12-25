import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Cookie maxAge — how long users stay logged in without re-entering password.
// Access tokens auto-refresh within this window.
// SESSION_COOKIE_MAX_AGE（秒）を .env.local に置くとローカルで短縮できる
// （セッション切れ→再ログインモーダルの動作確認用）。本番ビルドでは
// 誤って環境変数を入れても無視し、常に 8 時間にする。
const DEFAULT_COOKIE_MAX_AGE = 60 * 60 * 8; // 8 hours
const overrideMaxAge = Number(process.env.SESSION_COOKIE_MAX_AGE);
const COOKIE_MAX_AGE =
  process.env.NODE_ENV !== "production" && overrideMaxAge > 0
    ? overrideMaxAge
    : DEFAULT_COOKIE_MAX_AGE;

// Server-side Supabase client.
// Auto-refreshes expired tokens and writes updated cookies back to the response.
// In Server Components (which can read but not set cookies), the cookie-write
// throws and we silently swallow it — refresh still happens in middleware.
export async function createClient() {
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
              // On sign-out the SSR helper writes an EMPTY value to delete the
              // cookie (empty value + expiry in the past). Forcing our 8h maxAge
              // onto that turns a delete into "keep an empty cookie for 8h", so
              // only apply the login-persistence maxAge to real (non-empty)
              // values; let deletions keep their own expiry.
              cookieStore.set(name, value, {
                ...options,
                ...(value ? { maxAge: COOKIE_MAX_AGE } : {}),
              });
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
