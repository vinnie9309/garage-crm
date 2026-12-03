# Deployment

```
GitHub (push to main)
   │
   ├─► GitHub Actions CI ── typecheck, build, migrations up/down/up, type drift check,
   │                        seed, tests, Docker image smoke test (API and frontend)
   │
   └─► Railway (waits for CI to pass), two services that deploy apart:
          │
          ├─ api   (when apps/api changes)  builds apps/api/Dockerfile
          │          pre-deploy:  npm run migrate:prod   ──►  Neon Postgres (direct URL)
          │          runs:        node dist/main.js      ──►  Neon Postgres (pooled URL)
          │                                              ──►  Cloudflare R2 (later, for files)
          │
          └─ web   (when apps/web changes)  builds apps/web/Dockerfile
                     static files served by Caddy; the browser calls the api service directly
```

The web app is built with the API's address (`VITE_API_URL`), and the API lets that address call it from a browser (`CORS_ORIGINS`). A change to one app deploys only that app, so **API changes must keep working with the web app that is already live**: add fields and routes, and remove old ones only in a later release, once nothing uses them. The same will hold for the phone app later, where old versions stay installed for weeks.

| Piece | Provider | Region | Replace with |
|---|---|---|---|
| Postgres 17 | [Neon](https://neon.com) | AWS Europe Central (Frankfurt) | RDS / Aurora / Cloud SQL: `pg_dump` + restore, new `DATABASE_URL` |
| API container | [Railway](https://railway.com) | EU West | Fly.io, ECS Fargate, Cloud Run: same image |
| Web container | [Railway](https://railway.com) | EU West | Any static host with a fallback to `index.html` (Cloudflare Pages, S3 + CloudFront), or the same image |
| Files (later) | [Cloudflare R2](https://developers.cloudflare.com/r2/) | Auto / EU jurisdiction | S3: change endpoint + keys |

The repo contains nothing provider-specific. All provider settings live in each provider's dashboard and are listed below.

---

## One-time setup

### 1. Neon (database)
1. Create a project: **Postgres 17**, region **AWS Europe Central 1 (Frankfurt)**.
2. Under **Connect**, copy two connection strings for the `main` branch:
   - **Pooled** (host contains `-pooler`): the app uses this one.
   - **Direct** (pooling switched off): migrations use this one.
   Change the ending Neon gives (`?sslmode=require&channel_binding=require`) to **`?sslmode=verify-full`**. node-postgres treats `require` as `verify-full` today but will weaken it to "encrypt without checking the certificate" in its next major version; `verify-full` keeps the strict behaviour.
3. Create the restricted app role's login. In Neon's **SQL Editor** (as `neondb_owner`), run once, with a password from `openssl rand -hex 32` (hex, so it needs no URL-escaping):
   ```sql
   CREATE ROLE garage_app LOGIN PASSWORD '<generated password>';
   ```
   If migration `0008` already ran and created the role, use `ALTER ROLE garage_app WITH LOGIN PASSWORD '…';` instead. The migration grants it exactly the table access it needs.
4. The `pg_trgm` and `btree_gist` extensions are created by the first migration, so you don't need to install anything.

### 2. Railway: the API service
1. **New Project → Deploy from GitHub repo →** `vinnie9309/garage-crm`. Choose the EU region.
2. In the service **Settings**:
   - **Root Directory:** leave empty (the repository root); the Dockerfile copies what it needs from `apps/api`.
   - **Variables → `RAILWAY_DOCKERFILE_PATH`:** `apps/api/Dockerfile`
   - **Pre-deploy Command:** `npm run migrate:prod`
   - **Healthcheck Path:** `/api/v1/health`
   - **Watch Paths:** `/apps/api/**` (web-only and docs-only changes don't redeploy it)
   - **Wait for CI:** on (Railway deploys only after the GitHub Actions run passes)
   - **Networking → Generate Domain** to get a public `*.up.railway.app` URL
3. In **Variables**, set:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon **pooled** string, with user and password replaced by `garage_app` and its password |
| `MIGRATION_DATABASE_URL` | Neon **direct** string as `neondb_owner` |
| `JWT_SECRET` | Random, at least 32 characters: `openssl rand -base64 48` |
| `CORS_ORIGINS` | The web service's address, e.g. `https://carm-web.up.railway.app` (no trailing slash). Several are comma-separated. |

`PORT` is set by Railway automatically, and the app reads it. `AUTH_RATE_LIMIT_PER_MINUTE` (default 10 requests per minute per client IP on each `/auth` route) is optional.

The app **refuses to start** if `DATABASE_URL` uses a role that bypasses row-level security (such as `neondb_owner`). If a deploy fails its health check right after a change to `DATABASE_URL`, check the deploy logs for that message.

Changing `JWT_SECRET` invalidates all current access tokens at once. Clients get new ones with their refresh token, so nobody has to log in again.

Later phases will add `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (when file uploads arrive). Secrets go only in Railway's Variables, **never** in the repo.

### 3. Railway: the web service
1. In the same project: **New → GitHub Repo →** `vinnie9309/garage-crm` again, for a second service.
2. In its **Settings**:
   - **Root Directory:** leave empty.
   - **Variables → `RAILWAY_DOCKERFILE_PATH`:** `apps/web/Dockerfile`
   - **Healthcheck Path:** `/`
   - **Watch Paths:** `/apps/web/**`
   - **Wait for CI:** on
   - **Networking → Generate Domain**, and put that address in the API service's `CORS_ORIGINS`.
3. In **Variables**, set `VITE_API_URL` to the API service's address, e.g. `https://carm-api.up.railway.app` (no trailing slash). Railway passes it to the Docker build, which bakes it into the app, so after changing it, **redeploy** the web service. The image refuses to build without it.

The web service needs no secrets, except the optional Sentry token in step 5: everything else in it is sent to every browser anyway.

### 4. Check it
```bash
curl https://<api-address>/api/v1/health
# {"status":"ok"}
```
Then open the web service's address in a browser: the login page. If logging in fails and the browser console mentions CORS, the two addresses don't match: compare `VITE_API_URL` with the API's address and `CORS_ORIGINS` with the web's, both without a trailing slash.

### 5. Error reporting (Sentry), optional
Both apps report errors to [Sentry](https://sentry.io) once they have its address (DSN). Without one they send nothing, so this can wait.

1. Create a Sentry account and choose the **EU data region**: the reports concern Bulgarian shops and their customers.
2. Create two projects: **NestJS** (for the API) and **React** (for the web app). Each shows a DSN.
3. On the **API service**, set `SENTRY_DSN` to the NestJS project's DSN.
4. On the **web service**, set:

| Variable | Value |
|---|---|
| `VITE_SENTRY_DSN` | The React project's DSN. It is built into the app, so **redeploy** after changing it. |
| `SENTRY_AUTH_TOKEN` | Optional. An organization token (Sentry: **Settings → Organization Tokens**). With it, each build uploads its source maps, so stack traces show the real code; the maps are then deleted, so browsers never get them. A secret: only here, never in the repo. |
| `SENTRY_ORG` | With the token: the organization's slug, as in its Sentry address. |
| `SENTRY_PROJECT` | With the token: the React project's slug. |

What gets reported:
- **API:** every 500, errors in the demo clean-up, and crashes outside a request. A 4xx is the caller's mistake (wrong password, duplicate plate), so it is left out.
- **Web:** code bugs, the crash screen ("Нещо се обърка"), and failed calls the API never answered, such as a 502 from Railway while the API is down. The API reports its own 500s.
- **Traces:** in production, one request and one page change in five are traced (in development, all of them). Page changes and redirects show up there, and a browser trace links to the API request behind it.

Each report carries the user's id, role and shop id: no names, emails, request bodies, query strings or database values. Each deploy's commit is its release, so Sentry can tell which deploy brought an error.

### Moving from one container to two
Until this change, the API image also served the web app. To switch without the site being down:
1. Create the web service (step 3) and generate its domain. Its first build fails until the change is merged; that's expected.
2. On the API service, set `CORS_ORIGINS` to the web address and change **Watch Paths** to `/apps/api/**`.
3. Merge. Both services deploy; the API's address now answers only `/api/v1/…`.
4. If people know the old address (it was the app's), give it to the web service: in the API service's **Networking**, rename its domain (e.g. to `carm-api`), then give the web service the old name. Update `VITE_API_URL` (and redeploy the web service) and `CORS_ORIGINS` to match.

---

## The demo

The login page has a **"Try the demo"** button. Each click creates a **private demo shop** for that visitor, filled with Bulgarian sample data (customers, cars, jobs, invoices, appointments), and logs them in as its owner. No seed or setup is needed on the hosted database.

Demo shops are thrown away:
- right away when the visitor clicks **Logout**;
- after **30 minutes** without activity (no session renewal), e.g. the tab was closed;
- **2 hours** after creation at the latest.

Cleanup runs every 5 minutes while any demo shop exists, and before each new demo starts. At most **100** demo shops exist at once; past that, the ones used least recently go first. `POST /auth/demo` has the same per-IP rate limit as login.

Only shops marked `is_demo` can be deleted this way: the app role has no right to delete shops, and goes through database functions (migration `0010_demo_shops`) that refuse any other shop.

**Old shared demo data.** If you ran `npm run seed` on the hosted database before, its two sample shops (`Autoservice Lozenets`, `Garage Mladost`) are no longer used. To have the cleanup remove them, run this once in the Neon SQL editor:

```sql
UPDATE shops SET is_demo = true WHERE name IN ('Autoservice Lozenets', 'Garage Mladost');
```

The seed (`npm run seed`) is for local development only: it **wipes every table**, including registered shops.

---

## Day to day
- **Deploy:** merge a PR into `main`. CI runs, then Railway rebuilds only the services whose folder changed. The API service runs migrations and swaps in the new container once its health check passes; if a migration fails, the old version keeps running.
- **A change to both apps:** the two services deploy at about the same time, in no fixed order, so the API must work with the old web app and the new one for a few minutes (see the note at the top).
- **Roll back:** Railway → the service → Deployments → pick a previous deploy → **Redeploy**. Migrations are not rolled back automatically. Write migrations so the previous app version still works with the new schema (add columns first, remove them in a later release).
- **Database restore:** Neon keeps a restore window (length depends on the plan) and can restore or branch from a point in time.
- **Preview databases:** a Neon branch is a copy-on-write copy of the database. Point a test deployment at one to try a risky migration on real-shaped data.

## Moving providers later
Because the app only uses standard interfaces, a move is configuration work:
1. **Database:** `pg_dump` from Neon → `pg_restore` into the new Postgres (or logical replication for zero downtime), then update both URLs.
2. **API:** point the new platform at `apps/api/Dockerfile` with the repository root as the build context, set the same variables, run `npm run migrate:prod` as its release step, and use `/api/v1/health` as the health check.
3. **Web:** run `apps/web/Dockerfile` the same way, or host the output of `npm run build` (with `VITE_API_URL` set) on any static host that sends `index.html` for unknown paths, with the headers from `apps/web/Caddyfile`. Then update `CORS_ORIGINS`.
4. **Files:** copy the bucket with `rclone`, then change the `S3_*` variables.
