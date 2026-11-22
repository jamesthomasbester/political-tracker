import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The site runs as a container image on AWS Lambda (see Dockerfile and infra/). The standalone
  // output holds just the files the server needs, so the image doesn't carry the whole node_modules.
  output: "standalone",
  serverExternalPackages: ["better-sqlite3"],
  // Page metadata goes in the <head> for every visitor, not streamed in later. The CDN caches one copy
  // for bots and people alike, and every generateMetadata here is a quick local database read.
  htmlLimitedBots: /.*/,
  experimental: {
    // Lambda's filesystem is read-only, so pages rendered on first visit are kept in memory, not
    // written to disk. CloudFront holds them until the next deployment anyway.
    isrFlushToDisk: false,
    // `next dev` points out upgrades only when the installed version has a published security advisory.
    agentUpgrade: "security",
  },
  // The www -> apex redirect happens in CloudFront (infra/lib/site-stack.ts), before the cache.
  // The database is opened at runtime by path, so tracing can't see it; ship it with every server route.
  outputFileTracingIncludes: {
    "/**": ["./data/tracker.db"],
  },
};

export default nextConfig;
