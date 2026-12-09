# syntax=docker/dockerfile:1.7
# D-246: the web image (back office, web POS, storefront, supplier, investor and business portals).
# Build from the workspace root, which holds web/ and shared/:
#
#   docker build -f web/ops/deploy/Dockerfile -t supershop-web:<release> .
#
# Dockerfile.dockerignore (next to this file) keeps node_modules, .next, .env files, test output
# and the docs out of the build context. The api repository's compose.app.yml runs the image per
# colour on port 3000 with /etc/supershop/web.env; Caddy sends /api/* to the API and everything
# else here (docs/10-deployment.md §4).

FROM node:22-bookworm-slim AS build
ENV CI=true PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /src
COPY shared/ shared/
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml web/
COPY web/pos-ui/ web/pos-ui/
WORKDIR /src/web
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY web/ ./
# Where the server's own /api/* rewrite goes. It is fixed at build time; in production Caddy
# answers /api/* before it reaches this server, so it only matters when the image runs alone.
ARG API_URL=http://api:4000
# WEB_STANDALONE=1 makes `next build` write `.next/standalone` (next.config.ts). `pnpm build` also
# checks the route JavaScript budgets (05 §11): an image is never built over them.
RUN API_URL="$API_URL" WEB_STANDALONE=1 pnpm build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
# The standalone server with only the files it loads; the trace starts at the workspace root,
# so the app sits in web/.
COPY --from=build --chown=root:root /src/web/.next/standalone ./
COPY --from=build --chown=root:root /src/web/.next/static ./web/.next/static
COPY --from=build --chown=root:root /src/web/public ./web/public
# The code is read-only to the process; only Next's own cache directory is writable.
RUN mkdir -p web/.next/cache && chown node:node web/.next/cache
USER node
WORKDIR /app/web
EXPOSE 3000
# The deploy waits for GET / to answer below 500 (api ops/deploy/deploy.sh).
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"]
# compose runs it with `init: true`, which forwards SIGTERM so open requests finish.
CMD ["node", "server.js"]
