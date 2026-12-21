# The Rosta API — container for Render (or any Docker host).
# Build from the REPO ROOT:  docker build -f apps/api/Dockerfile -t rota-api .
FROM oven/bun:1.4 AS base
WORKDIR /app

# 1. Install the API's dependencies only. Every workspace's package.json is
#    copied so bun.lock matches exactly (--frozen-lockfile). --omit peer skips
#    optional peers such as Next.js, which @trpc/server lists for its Next
#    adapter (~300 MB we never use).
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --production --omit peer --filter '@rota/api'

# 2. Source: the API and the shared package it imports.
COPY packages/shared packages/shared
COPY apps/api apps/api

ENV NODE_ENV=production
USER bun
WORKDIR /app/apps/api
# Render sets $PORT; the API reads it (default 8787). Migrations run on start.
EXPOSE 8787
CMD ["bun", "src/index.ts"]
