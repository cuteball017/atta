import { NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";
import {
  REMEMBER_DEVICE_COOKIE,
  isRememberValid,
} from "@/utils/rememberDevice";
import { MFA_ENFORCED } from "@/utils/mfaPolicy";

// Content-Security-Policy.
//
// Production pages use a per-request NONCE instead of 'unsafe-inline': only
// inline scripts stamped with this request's nonce may run. Next.js reads the
// CSP header we attach to the FORWARDED request and stamps the nonce onto
// every script it emits during SSR, so our scripts keep working while an
// injected inline script (XSS) — which cannot know the nonce — is refused by
// the browser. Non-HTML responses (APIs, redirects, assets) get the same
// policy without a nonce, i.e. no inline scripts at all.
// Dev keeps unsafe-inline/unsafe-eval — Next's dev runtime (HMR) needs them.
function buildCsp(isDev: boolean, nonce?: string): string {
  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:"
    : nonce
      ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'`
      : "script-src 'self' 'wasm-unsafe-eval'";
  return [
    "default-src 'self'",
    "img-src 'self' https: data: blob:",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    isDev
      ? "connect-src 'self' http: https: ws: wss:"
      : "connect-src 'self' https://*.supabase.co wss://*.supabase.co https:",
    "font-src 'self' data:",
    "media-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

// Apply security headers (CSP, HSTS, etc.) to a response.
function withSecurityHeaders(
  res: NextResponse,
  req: NextRequest,
  csp: string
): NextResponse {
  const isDev = process.env.NODE_ENV !== "production";

  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set(
    "Permissions-Policy",
    "geolocation=(), microphone=(), camera=(self), display-capture=(self)"
  );

  const xfProto = req.headers.get("x-forwarded-proto");
  if (!isDev && xfProto === "https") {
    res.headers.set(
      "Strict-Transport-Security",
      "max-age=15552000; includeSubDomains; preload"
    );
  }
  return res;
}

// Build a redirect that preserves any auth cookies the session refresh wrote.
function redirectTo(
  req: NextRequest,
  pathname: string,
  carry: NextResponse,
  csp: string
): NextResponse {
  const url = req.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  const res = NextResponse.redirect(url);
  carry.cookies.getAll().forEach((c) => res.cookies.set(c));
  return withSecurityHeaders(res, req, csp);
}

// Paths that skip the auth gate entirely (still get security headers).
// API routes authenticate themselves via requireUser(). The PWA manifest and
// service worker MUST be public: the browser fetches the manifest without
// credentials, so gating it would redirect it to /login (HTML) and the manifest
// would fail to parse — breaking installability.
function isSkippable(p: string) {
  return (
    p.startsWith("/_next/") ||
    p.startsWith("/api/") ||
    p === "/favicon.ico" ||
    p === "/robots.txt" ||
    p === "/sitemap.xml" ||
    p === "/healthz" ||
    p === "/manifest.webmanifest" ||
    p === "/sw.js" ||
    p.startsWith("/.well-known/") ||
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico)$/.test(p)
  );
}

const isLoginPath = (p: string) => p === "/login";
// Auth-flow pages need a session (aal1) but are exempt from the aal2 gate,
// otherwise /auth/mfa would redirect to itself forever.
const isAuthFlowPath = (p: string) => p.startsWith("/auth");

export async function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const isDev = process.env.NODE_ENV !== "production";

  // Skippable paths bypass the session roundtrip entirely. API routes
  // authenticate themselves via requireUser(), whose server client also
  // self-refreshes expired tokens and persists the new cookies (route handlers
  // may write cookies) — running updateSession() here too would add a
  // duplicate ~100-300ms Supabase roundtrip to every API call. Static/PWA
  // assets never need a session at all. Non-HTML responses need no nonce.
  if (isSkippable(pathname)) {
    return withSecurityHeaders(
      NextResponse.next({ request: req }),
      req,
      buildCsp(isDev)
    );
  }

  // Per-request nonce for pages. It rides the forwarded request's CSP header
  // (that's where Next's SSR discovers it) and the SAME policy is set on the
  // response below — the response header is what the browser enforces.
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const csp = buildCsp(isDev, nonce);
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("content-security-policy", csp);

  // Refresh session + propagate updated cookies (auto token refresh).
  const { supabaseResponse, user, supabase } = await updateSession(
    req,
    requestHeaders
  );

  // Not authenticated → only /login is reachable.
  if (!user) {
    if (isLoginPath(pathname)) {
      return withSecurityHeaders(supabaseResponse, req, csp);
    }
    return redirectTo(req, "/login", supabaseResponse, csp);
  }

  // Authenticated user hitting /login → bounce home.
  if (isLoginPath(pathname)) {
    return redirectTo(req, "/", supabaseResponse, csp);
  }

  // MFA gate (skipped on auth-flow pages to avoid redirect loops). While
  // MFA_ENFORCED (src/utils/mfaPolicy.ts) is true, every staff session must
  // reach aal2 before using the app.
  if (MFA_ENFORCED && !isAuthFlowPath(pathname)) {
    const { data: aal } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

    // nextLevel === "aal1" means the account has NO verified TOTP factor yet →
    // force one-time enrollment.
    if (aal?.nextLevel === "aal1") {
      return redirectTo(req, "/auth/mfa/enroll", supabaseResponse, csp);
    }

    // Has a verified factor but the session is still aal1 → must enter a code,
    // unless this device was remembered within the window.
    if (aal?.nextLevel === "aal2" && aal?.currentLevel !== "aal2") {
      const remembered = await isRememberValid(
        req.cookies.get(REMEMBER_DEVICE_COOKIE)?.value,
        Date.now()
      );
      if (!remembered) {
        return redirectTo(req, "/auth/mfa", supabaseResponse, csp);
      }
    }
  }

  return withSecurityHeaders(supabaseResponse, req, csp);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
