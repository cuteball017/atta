// Minimal service worker — its only purpose is to satisfy Chrome's PWA
// installability criteria (a registered service worker with a fetch handler),
// which is what makes Android Chrome offer "Install app" (standalone) instead
// of a plain "Add to home screen" shortcut.
//
// It deliberately does NO caching: the app is fully dynamic and auth-gated
// (every page depends on session cookies + middleware redirects), so the fetch
// handler is intentionally a no-op — requests fall through to the network
// unchanged. Adding caching here could break login redirects and stale data.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {
  // No-op: let the browser handle every request normally. The presence of this
  // handler is what makes the app installable.
});
