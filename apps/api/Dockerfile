# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
WORKDIR /app
RUN apk add --no-cache openssl curl

FROM base AS workspace
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared/package.json ./packages/shared/

FROM workspace AS build
RUN pnpm --filter api... --frozen-lockfile install
COPY tsconfig.base.json ./
COPY packages/shared/tsconfig.json ./packages/shared/
COPY packages/shared/src ./packages/shared/src
COPY apps/api/tsconfig.json apps/api/prisma.config.ts ./apps/api/
COPY apps/api/prisma/schema.prisma ./apps/api/prisma/
COPY apps/api/src ./apps/api/src
RUN pnpm --filter @goal-tracker/shared build && \
    pnpm --filter api exec prisma generate && \
    pnpm --filter api build

FROM workspace AS production-dependencies
RUN pnpm --filter api... --prod --frozen-lockfile install
COPY apps/api/prisma.config.ts ./apps/api/
COPY apps/api/prisma/schema.prisma ./apps/api/prisma/
RUN pnpm --filter api exec prisma generate

FROM base AS runtime
ENV NODE_ENV=production
COPY --link --from=production-dependencies /app/node_modules ./node_modules
COPY --link --from=production-dependencies /app/apps/api/node_modules ./apps/api/node_modules
COPY --link --from=production-dependencies /app/packages/shared/package.json ./packages/shared/
COPY --link --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --link --from=build /app/apps/api/dist ./apps/api/dist
COPY apps/api/prisma ./apps/api/prisma
COPY apps/api/prisma.config.ts ./apps/api/
COPY --chmod=755 apps/api/entrypoint.sh ./apps/api/

WORKDIR /app/apps/api
EXPOSE 3000
# This check uses container loopback. The public endpoint still uses the server certificate.
HEALTHCHECK --interval=5s --timeout=4s --start-period=45s --retries=6 \
  CMD protocol=http; [ "${USE_HTTPS:-false}" != true ] || protocol=https; \
      curl --insecure --fail --silent --max-time 3 "$protocol://127.0.0.1:${PORT:-3000}/health" >/dev/null
ENTRYPOINT ["./entrypoint.sh"]
