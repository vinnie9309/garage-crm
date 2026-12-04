# CaRM

*Сервизът, подреден.* (Your shop, in order.)

[![CI](https://github.com/vinnie9309/garage-crm/actions/workflows/ci.yml/badge.svg)](https://github.com/vinnie9309/garage-crm/actions/workflows/ci.yml)

A CRM/ERP for car repair shops: customers, vehicles, work orders, parts inventory, invoicing and appointments. Built with NestJS, Kysely and PostgreSQL, with a React frontend.

**Live:** https://garage-web-production-11a18c2e.up.railway.app (API health: [/api/v1/health](https://garage-api-production-c5515388.up.railway.app/api/v1/health))

See [docs/DESIGN.md](docs/DESIGN.md) for the data model, transaction flows and roadmap, and [docs/DEPLOY.md](docs/DEPLOY.md) for hosting (Neon + Railway, Docker, GitHub Actions).

## Run locally

Requires Node 22+ and Docker.

```bash
docker compose up -d --wait      # Postgres 17 on localhost:5433
cd apps/api
npm install
cp .env.example .env
npm run migrate                  # apply all migrations (as the owner role)
npm run db:dev-app-role          # let the restricted app role log in locally
npm run seed                     # 2 sample shops with a year of history, plus the operator admin@carm.test
npm run start:dev                # http://localhost:3000/api/v1/health
npm test                         # unit + integration tests (needs Docker: starts its own Postgres)
```

The app connects as the restricted `garage_app` role (row-level security applies); migrations and the seed use the owner role. See `apps/api/.env.example`.

Then the frontend, in a second terminal:

```bash
cd apps/web
npm install
npm run dev                      # http://localhost:5173 (calls the API on :3000 through Vite's proxy)
```

Demo users (password `password123`): `owner@lozenets.test`, `advisor1@lozenets.test`, `mechanic1@lozenets.test`, and the same for `mladost`.

## Scripts (in `apps/api`)

| Script | What it does |
|---|---|
| `npm run migrate` / `migrate:down` | Apply all pending migrations / roll back the last one |
| `npm run db:dev-app-role` | Local only: give the `garage_app` role the password `garage_app` |
| `npm test` / `test:watch` | Unit tests, and integration tests against a throwaway Postgres (Testcontainers) |
| `npm run db:codegen` | Regenerate `src/db/types.ts` from the live schema (run after changing migrations) |
| `npm run seed` | Wipe the database and load demo data |
| `npm run typecheck` | Type-check the whole project |
| `npm run build` / `start:prod` | Compile to `dist/` / run the compiled app |
| `npm run migrate:prod` | Apply migrations from compiled JS (the release step in production) |

## Docker images

The API and the web app are separate images and deploy separately. Build both from the repository root:

```bash
docker build -f apps/api/Dockerfile -t garage-api .
docker run --rm -e MIGRATION_DATABASE_URL=... garage-api npm run migrate:prod   # release step
docker run -p 3000:3000 -e DATABASE_URL=... -e JWT_SECRET=... -e CORS_ORIGINS=http://localhost:8080 garage-api

docker build -f apps/web/Dockerfile --build-arg VITE_API_URL=http://localhost:3000 -t garage-web .
docker run -p 8080:8080 garage-web                                             # http://localhost:8080
```
