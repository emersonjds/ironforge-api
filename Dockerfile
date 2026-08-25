# syntax=docker/dockerfile:1

# Alpine (musl libc): argon2 ships a prebuilt linux-x64-musl binary
# (node_modules/argon2/prebuilds/linux-x64/argon2.musl.node), so npm never
# falls back to compiling it here — no build toolchain needed, smaller image.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# npm ci falha aqui com EBADPLATFORM: o próprio npm grava
# node_modules/vitest/node_modules/@esbuild/aix-ppc64 sem a flag "optional",
# e o ci rejeita a plataforma. npm install respeita o mesmo lockfile.
RUN npm install --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine AS deps-prod
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install --omit=dev --no-audit --no-fund

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node --from=deps-prod /app/node_modules ./node_modules
COPY --chown=node:node --from=build /app/dist ./dist
COPY --chown=node:node drizzle ./drizzle
USER node

EXPOSE 3333
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-3333}/health" || exit 1

CMD ["node", "dist/server.js"]
