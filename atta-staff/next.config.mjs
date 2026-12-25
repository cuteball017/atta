import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // We never render remote images via next/image — captured photos are shown
  // from the in-memory blob and the photo bucket is private and write-only for
  // this app. So no images.remotePatterns are needed here.
  reactStrictMode: true,
};

// Makes Cloudflare bindings (env, etc.) available during `next dev`,
// so local development matches the Workers runtime. No-op in production build.
initOpenNextCloudflareForDev();

export default nextConfig;
