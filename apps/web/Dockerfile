# syntax=docker/dockerfile:1
# The web app: static files served by Caddy. The API's public address is built
# into the app, so pass it in. Build from the repository root:
#   docker build -f apps/web/Dockerfile --build-arg VITE_API_URL=https://api.example.com -t garage-web .

# --- Build the React app to static files ---
FROM node:26-slim AS build
WORKDIR /web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci
COPY apps/web ./
ARG VITE_API_URL
RUN test -n "$VITE_API_URL" || { echo 'Set VITE_API_URL to the API address, e.g. https://api.example.com' >&2; exit 1; }
# Error reporting, all optional. The DSN is public: every browser gets it.
# The auth token uploads source maps. It is a secret, so it is declared only in
# this build stage: the image that runs is the Caddy stage below, which carries
# neither this stage's files nor its history.
ARG VITE_SENTRY_DSN
ARG SENTRY_AUTH_TOKEN
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ARG RAILWAY_GIT_COMMIT_SHA
RUN npm run build

# --- Serve them, non-root ---
FROM caddy:2-alpine
ARG VITE_API_URL
# The Caddyfile reads it too: the Content-Security-Policy allows calls to the API.
ENV VITE_API_URL=$VITE_API_URL
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /web/dist /srv
USER nobody
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-8080}/" || exit 1
