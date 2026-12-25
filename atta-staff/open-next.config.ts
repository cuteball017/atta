import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Minimal OpenNext config. We don't wire an R2 incremental cache here because
// the app is fully dynamic (every page depends on per-request session cookies)
// and stores nothing to cache.
export default defineCloudflareConfig({});
