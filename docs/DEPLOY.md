# Deployment

```
GitHub (push to main)
   │
   ├─► GitHub Actions CI ── typecheck, build, migrations up/down/up, type drift check,
   │                        seed, Docker image smoke test
   │
   └─► Railway (waits for CI to pass)
          builds apps/api/Dockerfile
          pre-deploy:  npm run migrate:prod   ──►  Neon Postgres (direct URL)
          runs:        node dist/main.js      ──►  Neon Postgres (pooled URL)
                                              ──►  Cloudflare R2 (later, for files)
```

| Piece | Provider | Region | Replace with |
|---|---|---|---|
| Postgres 17 | [Neon](https://neon.com) | AWS Europe Central (Frankfurt) | RDS / Aurora / Cloud SQL: `pg_dump` + restore, new `DATABASE_URL` |
| App container | [Railway](https://railway.com) | EU West | Fly.io, ECS Fargate, Cloud Run: same image |
| Files (later) | [Cloudflare R2](https://developers.cloudflare.com/r2/) | Auto / EU jurisdiction | S3: change endpoint + keys |

The repo contains nothing provider-specific. All provider settings live in each provider's dashboard and are listed below.

---

## One-time setup

### 1. Neon (database)
1. Create a project: **Postgres 17**, region **AWS Europe Central 1 (Frankfurt)**.
2. Under **Connect**, copy two connection strings for the `main` branch:
   - **Pooled** (host contains `-pooler`): the app uses this one.
   - **Direct** (pooling switched off): migrations use this one.
   Both must end in `?sslmode=require`.
3. The `pg_trgm` and `btree_gist` extensions are created by the first migration, so you don't need to install anything.

### 2. Railway (app)
1. **New Project → Deploy from GitHub repo →** `vinnie9309/garage-crm`. Choose the EU region.
2. In the service **Settings**:
   - **Root Directory:** `apps/api` (Railway then finds the `Dockerfile` there)
   - **Pre-deploy Command:** `npm run migrate:prod`
   - **Healthcheck Path:** `/api/v1/health`
   - **Watch Paths:** `/apps/api/**` (docs-only changes don't redeploy)
   - **Wait for CI:** on (Railway deploys only after the GitHub Actions run passes)
   - **Networking → Generate Domain** to get a public `*.up.railway.app` URL
3. In **Variables**, set:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon **pooled** connection string |
| `MIGRATION_DATABASE_URL` | Neon **direct** connection string |

`PORT` is set by Railway automatically, and the app reads it.

Later phases will add `JWT_SECRET` (Phase 2) and `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (when file uploads arrive). Secrets go only in Railway's Variables, **never** in the repo.

### 3. Check it
```bash
curl https://<your-app>.up.railway.app/api/v1/health
# {"status":"ok"}
```

---

## Demo data on the hosted database

The seed **wipes every table** before inserting data. Use it only on the demo database, never once real shops use it.

From `apps/api`, using the Neon **direct** URL:

```bash
DATABASE_URL='postgres://…neon.tech/neondb?sslmode=require' npm run seed
```

A `DATABASE_URL` set on the command line takes precedence over the one in `.env`.

---

## Day to day
- **Deploy:** merge a PR into `main`. CI runs, then Railway runs migrations and swaps in the new container once its health check passes. If a migration fails, the old version keeps running.
- **Roll back the app:** Railway → Deployments → pick a previous deploy → **Redeploy**. Migrations are not rolled back automatically. Write migrations so the previous app version still works with the new schema (add columns first, remove them in a later release).
- **Database restore:** Neon keeps a restore window (length depends on the plan) and can restore or branch from a point in time.
- **Preview databases:** a Neon branch is a copy-on-write copy of the database. Point a test deployment at one to try a risky migration on real-shaped data.

## Moving providers later
Because the app only uses standard interfaces, a move is configuration work:
1. **Database:** `pg_dump` from Neon → `pg_restore` into the new Postgres (or logical replication for zero downtime), then update both URLs.
2. **App:** point the new platform at `apps/api/Dockerfile`, set the same variables, run `npm run migrate:prod` as its release step, and use `/api/v1/health` as the health check.
3. **Files:** copy the bucket with `rclone`, then change the `S3_*` variables.
