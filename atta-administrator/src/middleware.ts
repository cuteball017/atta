import { NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

// A per-request random nonce (Edge runtime has Web Crypto + btoa).
function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

// Build the CSP for this request.
//   prod: script-src uses a per-request 'nonce-...' instead of 'unsafe-inline',
//         so only our/Next's tagged inline scripts run and injected ones are blocked.
//   dev:  stays permissive ('unsafe-inline'/'unsafe-eval') so React Fast Refresh
//         / HMR keep working — dev is not the hardening target.
function buildCsp(isDev: boolean, nonce: string): string {
  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:"
    : `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'`;

  return [
    "default-src 'self'",
    // prod: images may load only from ourselves and Supabase (the /api/photo
    // proxy 302-redirects to a signed URL there, and CSP checks the final
    // redirect target). data:/blob: cover webcam captures and local previews.
    // Closing the scheme-wide https: also shuts the CSS-injection exfil route.
    // dev: http: lets photos load from a local Supabase stack.
    isDev
      ? "img-src 'self' http: https: data: blob:"
      : "img-src 'self' https://*.supabase.co data: blob:",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    // prod: fetch/XHR/WebSocket may only reach our own server and Supabase.
    // No scheme-wide https:/http: — this is the exfiltration backstop that
    // still holds even if malicious code ships inside our own bundle
    // (supply-chain), where the script nonce can't help.
    isDev
      ? "connect-src 'self' http: https: ws: wss:"
      : "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    "font-src 'self' data:",
    "media-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

// Apply security headers (CSP, HSTS, etc.) to all responses.
function withSecurityHeaders(res: NextResponse, req: NextRequest, csp: string) {
  const isDev = process.env.NODE_ENV !== "production";

  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set(
    "Permissions-Policy",
    "geolocation=(), microphone=(self), camera=(self), display-capture=(self)"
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

// Paths that should not require authentication.
function isPublicPath(p: string) {
  return (
    p.startsWith("/_next/") ||
    p === "/favicon.ico" ||
    p === "/robots.txt" ||
    p === "/sitemap.xml" ||
    p.startsWith("/.well-known/") ||
    p.startsWith("/api/") ||
    p === "/auth/callback" ||
    p.startsWith("/auth/") ||
    p === "/healthz" ||
    p.endsWith(".svg") ||
    p.endsWith(".png") ||
    p.endsWith(".jpg") ||
    p.endsWith(".gif")
  );
}

function isLoginPath(p: string) {
  return p === "/login";
}

// Build a redirect that carries over the cookies updateSession() wrote onto
// supabaseResponse (rotated refresh tokens, deletion signals). Skipping this
// copy loses the freshly rotated refresh token — the browser keeps the
// already-consumed one and the next refresh fails (random forced logout).
function redirectWithCookies(url: URL, supabaseResponse: NextResponse) {
  const res = NextResponse.redirect(url);
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    res.cookies.set(cookie);
  });
  return res;
}

export async function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const isDev = process.env.NODE_ENV !== "production";

  // Per-request CSP nonce. We forward it on the REQUEST headers (as x-nonce and
  // inside the CSP header) so Next.js tags its own inline scripts with it and
  // our root layout can read it via headers(). The SAME nonce goes on the
  // response CSP the browser enforces.
  const nonce = generateNonce();
  const csp = buildCsp(isDev, nonce);
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);

  // Refresh session and propagate updated cookies (auto-refresh).
  // This is the key step — Supabase SSR helper writes new tokens to the
  // response cookies whenever an expired access token is refreshed.
  const { supabaseResponse, user } = await updateSession(req, requestHeaders);

  // Public paths skip auth gate but still get security headers.
  if (isPublicPath(pathname)) {
    return withSecurityHeaders(supabaseResponse, req, csp);
  }

  // Authenticated user on /login → bounce to home.
  if (user && isLoginPath(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    return withSecurityHeaders(
      redirectWithCookies(url, supabaseResponse),
      req,
      csp
    );
  }

  // Unauthenticated user on protected path → /login.
  if (!user && !isLoginPath(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return withSecurityHeaders(
      redirectWithCookies(url, supabaseResponse),
      req,
      csp
    );
  }

  return withSecurityHeaders(supabaseResponse, req, csp);
}

export const config = {
  matcher: [
    // Skip middleware for:
    //   - Next internals (_next/static, _next/image)
    //   - favicon
    //   - ALL /api/* routes — every route authenticates itself: most call
    //     requireAdmin(), auth/session runs its own getUser() → 401, and
    //     photo/sign gate via an RLS ownership query. None relies on this
    //     middleware for auth, and JSON responses don't benefit from CSP/HSTS.
    //     Excluding them removes a redundant getUser() round trip and cuts Edge
    //     Middleware invocations on every API call (a card grid alone fires
    //     ~30 photo requests per load). Token refresh still happens: each route
    //     handler's own getUser() refreshes and writes cookies to its response.
    //   - Static asset extensions in /public (svg/png/jpg/jpeg/gif/webp/ico)
    //   - PWA files (manifest.webmanifest, sw.js) — must be publicly fetchable,
    //     otherwise the auth gate would 302 them to /login and break install.
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
