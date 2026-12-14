import path from "node:path";
import type { NextConfig } from "next";

const apiUrl = process.env.API_URL ?? "http://localhost:4000";
const isProduction = process.env.NODE_ENV === "production";
const standalone = process.env.WEB_STANDALONE === "1";

/**
 * Pages render per request so each response carries a fresh CSP nonce (src/proxy.ts,
 * docs/06-security.md §5). Cache Components and Partial Prefetching are off because nonce-based
 * CSP cannot work with prerendered shells (D-039).
 */
const nextConfig: NextConfig = {
  // The production image (ops/deploy/Dockerfile, D-246) builds with WEB_STANDALONE=1 and runs
  // `.next/standalone`. The trace starts at the workspace root because @supershop/shared is
  // `file:../shared`. Without it the build is the usual one that `next start` serves.
  ...(standalone
    ? { output: "standalone", outputFileTracingRoot: path.join(import.meta.dirname, "..") }
    : {}),
  // @supershop/shared and @supershop/pos-ui ship TypeScript source and are compiled by Next.
  transpilePackages: ["@supershop/shared", "@supershop/pos-ui"],
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["@supershop/shared", "@supershop/pos-ui"],
    // D-274: merge Turbopack chunks below 75 kB raw (default 50 kB). Each back-office route loads
    // fewer, larger chunks with less code repeated between them: every route is lighter (2.7 kB
    // gzipped on average), and the total JavaScript and the cost of moving between pages fall too.
    turbopackChunking: { minChunkSize: 75_000 },
  },
  // The browser only ever talks to this origin; /api/* is forwarded to the API server.
  // This keeps session cookies first-party and avoids CORS. See docs/02-architecture.md §5.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
  async headers() {
    const security = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      // Another site's window cannot reach this one, even if it opened it (06 §5, 8.4). The
      // customer display popup is the same origin, so the counter still talks to it.
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(self), microphone=(), geolocation=(self), payment=()",
      },
      ...(isProduction
        ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
        : []),
    ];
    return [{ source: "/:path*", headers: security }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
