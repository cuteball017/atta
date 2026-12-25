// ATTA service worker — minimal & auth-safe.
//
// Pages (/...), /api, and anything dynamic ALWAYS go to the network so that
// auth/session and live data are never served stale. Only immutable static
// assets (hashed _next/static, icons, fonts, the manifest) are cached.

const STATIC_CACHE = "atta-static-v1";

self.addEventListener("install", () => {
  // Activate the new worker immediately.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first ONLY for immutable static assets. Everything else
  // (navigations, /api, auth) is left to the network — no stale data.
  const isStatic =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icon/") ||
    url.pathname === "/manifest.webmanifest" ||
    /\.(?:png|jpg|jpeg|svg|gif|webp|ico|woff2?)$/.test(url.pathname);

  if (!isStatic) return; // network passthrough for dynamic requests

  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        // Offline and not cached → let it fail as usual.
        throw err;
      }
    })
  );
});
