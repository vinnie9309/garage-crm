# syntax=docker/dockerfile:1
# Build from the repository root (it needs apps/api and apps/web):
#   docker build -f apps/api/Dockerfile -t garage-api .

# --- Frontend: build the React app to static files ---
FROM node:26-slim AS web
WORKDIR /web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci
COPY apps/web ./
RUN npm run build

# --- API: install all deps, compile, then drop dev deps ---
FROM node:26-slim AS build
WORKDIR /app
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci
COPY apps/api/tsconfig.json apps/api/tsconfig.build.json apps/api/nest-cli.json ./
COPY apps/api/src ./src
RUN npm run build && npm prune --omit=dev

# --- Runtime: compiled JS + production deps + the frontend, non-root ---
FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# The API serves these at / (see src/web.ts)
COPY --from=web /web/dist ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/v1/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
# Migrations are a separate release step: `npm run migrate:prod`
CMD ["node", "dist/main.js"]
