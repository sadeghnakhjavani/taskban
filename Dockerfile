# TaskBan — Next.js + Payload, plus the realtime WebSocket server. Build and run with
# scripts/deploy.sh. Runtime configuration comes from .env.docker.

ARG NODE_VERSION=26.14.0-alpine3.24
ARG NPM_REGISTRY=https://registry.npmmirror.com

FROM node:${NODE_VERSION} AS base
WORKDIR /app
# Alpine CDN often TLS-fails from this host; Aliyun mirror stays reachable.
RUN sed -i 's#https://dl-cdn.alpinelinux.org#https://mirrors.aliyun.com#g' /etc/apk/repositories \
 && apk add --no-cache libc6-compat

FROM base AS deps
ARG NPM_REGISTRY
RUN npm install -g pnpm@12.21.0 --registry="$NPM_REGISTRY"
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY patches ./patches
RUN pnpm install --frozen-lockfile --ignore-scripts --registry="$NPM_REGISTRY" --network-concurrency=6

# Also the migration runner: full source and dev dependencies (`payload migrate`).
FROM deps AS builder
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1

FROM builder AS web-build
ARG NEXT_PUBLIC_SERVER_URL
ARG NEXT_PUBLIC_REALTIME_URL
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ENV NEXT_OUTPUT=standalone NODE_ENV=production
# The build needs a syntactically valid secret/DB URL but never connects or bakes them in.
RUN PAYLOAD_SECRET=build-only-not-a-secret DATABASE_URL=postgres://build:build@localhost:5432/build \
    NODE_OPTIONS="--max-old-space-size=6144 --no-deprecation" node_modules/.bin/next build

FROM base AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3020 HOSTNAME=0.0.0.0 \
    NODE_OPTIONS="--max-old-space-size=1536 --no-deprecation"
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs taskban \
 && mkdir -p /app/public/media /app/.next && chown -R taskban:nodejs /app
COPY --from=web-build --chown=taskban:nodejs /app/public ./public
COPY --from=web-build --chown=taskban:nodejs /app/.next/standalone ./
COPY --from=web-build --chown=taskban:nodejs /app/.next/static ./.next/static
USER taskban
EXPOSE 3020
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3020/api/access >/dev/null || exit 1
CMD ["node", "server.js"]

# Realtime WebSocket server (realtime/README.md): no database, only its own few packages.
FROM base AS realtime
ARG NPM_REGISTRY
ENV NODE_ENV=production REALTIME_PORT=3001 REALTIME_HOST=0.0.0.0
RUN echo '{"type":"module"}' > package.json \
 && npm install --no-audit --no-fund --registry="$NPM_REGISTRY" ws@8.23.1 jose@5.10.0 dotenv@8 tsx@4.23.15
COPY realtime ./realtime
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health >/dev/null || exit 1
CMD ["node_modules/.bin/tsx", "realtime/index.ts"]
