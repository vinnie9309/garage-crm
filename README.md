# Garage CRM

A CRM/ERP for car repair shops: customers, vehicles, work orders, parts inventory, invoicing and appointments. Built with NestJS, Kysely and PostgreSQL.

See [docs/DESIGN.md](docs/DESIGN.md) for the data model, transaction flows and roadmap.

## Run locally

Requires Node 22+ and Docker.

```bash
docker compose up -d --wait      # Postgres 17 on localhost:5433
cd apps/api
npm install
cp .env.example .env
npm run migrate                  # apply all migrations
npm run seed                     # 2 demo shops with a year of history
npm run start:dev                # http://localhost:3000/api/v1/health
```

Demo users (password `password123`): `owner@lozenets.test`, `advisor1@lozenets.test`, `mechanic1@lozenets.test`, and the same for `mladost`.

## Scripts (in `apps/api`)

| Script | What it does |
|---|---|
| `npm run migrate` / `migrate:down` | Apply all pending migrations / roll back the last one |
| `npm run db:codegen` | Regenerate `src/db/types.ts` from the live schema (run after changing migrations) |
| `npm run seed` | Wipe the database and load demo data |
| `npm run typecheck` | Type-check the whole project |
| `npm run build` / `start:prod` | Compile to `dist/` / run the compiled app |
