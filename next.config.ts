import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  // Page metadata goes in the <head> for every visitor, not streamed in later. The CDN caches one copy
  // for bots and people alike, and every generateMetadata here is a quick local database read.
  htmlLimitedBots: /.*/,
  // One address per page. Both checks are needed: Amplify's servers may only see the host in x-forwarded-host.
  async redirects() {
    return [
      { source: "/:path*", has: [{ type: "host", value: "www.political-tracker.com" }], destination: "https://political-tracker.com/:path*", permanent: true },
      { source: "/:path*", has: [{ type: "header", key: "x-forwarded-host", value: "www.political-tracker.com" }], destination: "https://political-tracker.com/:path*", permanent: true },
    ];
  },
  // The database is opened at runtime by path, so tracing can't see it; ship it with every server route.
  outputFileTracingIncludes: {
    "/**": ["./data/tracker.db"],
  },
};

export default nextConfig;
