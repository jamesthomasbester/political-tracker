import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  // The database is opened at runtime by path, so tracing can't see it; ship it with every server route.
  outputFileTracingIncludes: {
    "/**": ["./data/tracker.db"],
  },
};

export default nextConfig;
