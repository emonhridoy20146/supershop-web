import type { NextConfig } from "next";

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // @supershop/shared ships TypeScript source and is compiled by Next.
  transpilePackages: ["@supershop/shared"],
  // The browser only ever talks to this origin; /api/* is forwarded to the API server.
  // This keeps session cookies first-party and avoids CORS. See docs/02-architecture.md §5.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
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
