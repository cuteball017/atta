/** @type {import('next').NextConfig} */
const nextConfig = {
    // NOTE: no images.remotePatterns — all user photos render with
    // `unoptimized` (signed URLs / the /api/photo proxy), so the /_next/image
    // optimizer only ever processes static assets from this repo. An empty
    // allowlist means external images can never reach sharp.
};

export default nextConfig;
