FROM node:24-alpine AS base
WORKDIR /app

# Build context is the repository root so the workspace lockfile is available.

# ─── Production dependencies ──────────────────────────────────────────────────
FROM base AS deps
COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY client/package.json ./client/package.json
RUN npm ci --omit=dev --workspace=server --include-workspace-root=false --no-audit --no-fund

# ─── Build / Prisma client generation ─────────────────────────────────────────
FROM base AS build
COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY client/package.json ./client/package.json
RUN npm ci --workspace=server --include-workspace-root=false --no-audit --no-fund
COPY server/prisma ./server/prisma
RUN cd server && npx prisma generate

# ─── Production runtime ───────────────────────────────────────────────────────
FROM base AS runner
ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 appuser

COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY server/prisma ./prisma
COPY server/src ./src
COPY server/package.json ./
COPY server/docker-entrypoint.sh ./

RUN chmod +x docker-entrypoint.sh && \
    mkdir -p logs && \
    chown -R appuser:nodejs /app

USER appuser

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/health/ready >/dev/null || exit 1

CMD ["sh", "./docker-entrypoint.sh"]
