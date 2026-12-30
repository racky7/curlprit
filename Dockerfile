# One image for the web app, the worker and the migrations. docker-compose.yml picks the command.
FROM oven/bun:1.4.2-slim AS base
WORKDIR /app
# Only what `bun install` reads, so a code change doesn't reinstall everything.
COPY package.json bun.lock ./
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
COPY apps/worker/package.json apps/worker/
COPY packages/db/package.json packages/db/
COPY packages/log/package.json packages/log/
COPY packages/notifications/package.json packages/notifications/

FROM base AS client
RUN bun install --frozen-lockfile
COPY . .
RUN cd apps/client && bun --bun run build

FROM base
ENV NODE_ENV=production
# Without --omit=peer, Better Auth's optional peers bring in Vite, Vitest and TypeScript.
RUN bun install --frozen-lockfile --production --omit=peer \
  --filter @curlprit/server --filter @curlprit/worker
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/server apps/server
COPY apps/worker apps/worker
COPY --from=client /app/apps/client/dist apps/client/dist
USER bun
CMD ["bun", "apps/server/src/index.ts"]
