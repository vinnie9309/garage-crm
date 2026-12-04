# CaRM — Design

A CRM/ERP for independent car repair shops: customers, vehicles, work orders, parts inventory, invoicing and appointments. Several shops share one deployment, and each shop sees only its own data.

**Goal of the project:** a production-quality Node.js + PostgreSQL backend that shows relational modelling, transactions, concurrency control and testing. The frontend is kept thin.

---

## 1. Stack

| Concern | Choice | Why |
|---|---|---|
| Runtime | Node 22 LTS, TypeScript (strict) | |
| Framework | NestJS | Modules, DI and guards; common in job postings |
| DB | PostgreSQL 17 | Constraints, RLS, exclusion constraints, window functions |
| DB access | Kysely + `kysely-codegen` | Type-safe SQL; queries stay readable as SQL |
| Migrations | Kysely `Migrator` (migrations in TS with raw `sql` where needed) | |
| Validation | Zod 4 with a small `ZodValidationPipe` | OpenAPI generation comes with the Swagger docs phase |
| Auth | JWT access token (15 min, HS256 via `jose`) + rotating refresh token (SHA-256 hashed in DB, reuse revokes all sessions), argon2id passwords, rate-limited auth routes, `helmet` headers | |
| Tests | Vitest + Testcontainers (real Postgres) | |
| Infra | Docker Compose locally; Docker image, GitHub Actions CI; Neon (Postgres) + Railway (app) + Cloudflare R2 (files) | Standard interfaces only (Postgres, S3 API, Docker), so each provider can be swapped. See [DEPLOY.md](DEPLOY.md) |
| Frontend (later) | React + Vite + TanStack Query | |

---

## 2. Domain model

```mermaid
erDiagram
    SHOP ||--o{ USER : employs
    SHOP ||--o{ CUSTOMER : has
    CUSTOMER ||--o{ VEHICLE : owns
    VEHICLE ||--o{ WORK_ORDER : "serviced in"
    WORK_ORDER ||--o{ LABOR_LINE : contains
    WORK_ORDER ||--o{ PART_LINE : contains
    USER ||--o{ LABOR_LINE : performs
    PART ||--o{ PART_LINE : "used in"
    PART ||--o{ STOCK_MOVEMENT : "tracked by"
    SUPPLIER ||--o{ PART : supplies
    WORK_ORDER ||--o| INVOICE : "billed by"
    INVOICE ||--o{ PAYMENT : "paid by"
    VEHICLE ||--o{ APPOINTMENT : "booked for"
    USER ||--o{ APPOINTMENT : "assigned to"
    WORK_ORDER ||--o| INSPECTION : "checked in"
    INSPECTION ||--o{ INSPECTION_ITEM : contains
    INSPECTION_TEMPLATE ||--o{ INSPECTION : "based on"
```

### Conventions
- Primary keys are `uuid` (`gen_random_uuid()`). Every tenant table has `shop_id uuid NOT NULL`, including line and payment tables, so RLS policies never need a join.
- **Same-shop references are enforced by the database:** parent tables have `UNIQUE (shop_id, id)` and children use composite foreign keys such as `FOREIGN KEY (shop_id, customer_id) REFERENCES customers (shop_id, id)`. A vehicle can't point at another shop's customer even if the app has a bug.
- **Money is `integer` in cents** (max ~€21M per value, far above any garage invoice; `int4` comes back from `pg` as a JS number, while `bigint` comes back as a string). VAT rates are integer basis points (`2000` = 20%). No floats anywhere.
- Every table has `created_at` and `updated_at timestamptz`.
- Enums are Postgres `enum` types.

### Tables (key columns and constraints only)

**shops** `id, name, vat_number, default_vat_bp, default_labor_rate_cents`

**users** `id, shop_id, email, password_hash, full_name, role (owner|advisor|mechanic), active`
- `UNIQUE (email)`

**refresh_tokens** `id, user_id, token_hash, expires_at, revoked_at`

**customers** `id, shop_id, type (person|company), name, phone, email, vat_number, notes`
- GIN `pg_trgm` index on `name` and `phone` for fuzzy search

**vehicles** `id, shop_id, customer_id, vin, plate, make, model, year, engine, mileage_km`
- `UNIQUE (shop_id, vin)`, `UNIQUE (shop_id, plate)`
- `vin` is optional, but when present it must match `^[A-HJ-NPR-Z0-9]{17}$` (17 characters, never I/O/Q)
- trigram index on `plate`

**work_orders** `id, shop_id, number, vehicle_id, status, complaint, diagnosis, mileage_in_km, advisor_id, opened_at, completed_at, version`
- `status`: `draft → in_progress → done → invoiced`. Approving the offer starts the repair and remembers the approved total. A repair can be paused while it waits for something: it stays `in_progress` with `waiting = true` and an optional `waiting_reason`, and has to be resumed before it is finished. `cancelled` is reachable from `draft` and `in_progress`. `in_progress` and `done` can step back one stage (owners and advisors) to fix a mistake: back to `draft` forgets the approved total; reopening a `done` order puts its parts back into stock and clears `completed_at`.
- `UNIQUE (shop_id, number)`
- `CHECK ((status IN ('done','invoiced')) = (completed_at IS NOT NULL))`

**labor_lines** `id, shop_id, work_order_id, mechanic_id, description, hours_x100, rate_cents, vat_bp`
- `CHECK (hours_x100 > 0)`

**part_lines** `id, shop_id, work_order_id, part_id, qty, unit_price_cents, vat_bp`
- `CHECK (qty > 0)`, `UNIQUE (work_order_id, part_id)` (adding the same part again raises the qty). The price is copied from the part when the line is added, so later price changes don't rewrite old orders.

**suppliers** `id, shop_id, name, contact`

**parts** `id, shop_id, sku, name, supplier_id, cost_cents, price_cents, qty_on_hand, reorder_level`
- `UNIQUE (shop_id, sku)`, **`CHECK (qty_on_hand >= 0)`**

**stock_movements** (append-only ledger) `id, shop_id, part_id, qty_delta, reason (purchase|work_order|adjustment|return), work_order_id NULL, user_id, created_at`
- Invariant: `parts.qty_on_hand = SUM(qty_delta)` for that part. A test checks this.
- A trigger rejects `UPDATE` and `DELETE`; corrections are new `adjustment` rows.

**invoices** `id, shop_id, work_order_id, number, issued_at, subtotal_cents, vat_cents, total_cents, status (issued|paid|void)`
- `UNIQUE (shop_id, number)`. Numbers are sequential with **no gaps** (EU legal requirement), so a Postgres `SEQUENCE` won't do. See §4. Numbering runs continuously and doesn't reset each year (Bulgarian invoices use one continuous 10-digit sequence).
- Partial unique index `ON invoices (work_order_id) WHERE status <> 'void'`: one live invoice per work order, and a voided one can be reissued.
- `CHECK (total_cents = subtotal_cents + vat_cents)`

**invoice_counters** `shop_id PK, last_number`

**payments** `id, shop_id, invoice_id, amount_cents, method (cash|card|transfer), paid_at`
- `CHECK (amount_cents > 0)`

**appointments** `id, shop_id, vehicle_id, mechanic_id, starts_at, ends_at, status (booked|cancelled|done), note`
- **Exclusion constraint against double-booking a mechanic:**
  ```sql
  EXCLUDE USING gist (
    mechanic_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status <> 'cancelled')
  ```
  (needs `btree_gist`)

**Vehicle inspections (optional, Phase 6):** a checklist without photos.

**inspection_templates** `id, shop_id, name, items text[]`
- The `items` array is the ordered checklist, e.g. `{'Front brake pads','Tyre tread FL','Coolant level',...}`. A seed creates one default template per shop.

**inspections** `id, shop_id, work_order_id UNIQUE, template_id, mechanic_id, completed_at`
- One inspection per work order. When it is created, the template's items are **copied** into `inspection_items`, so editing a template later doesn't change past inspections (the same idea as copying prices into `part_lines`).

**inspection_items** `id, inspection_id, position, label, status (not_checked|ok|soon|urgent), note, labor_line_id NULL`
- `UNIQUE (inspection_id, position)`
- `labor_line_id` is set when a `soon`/`urgent` item is turned into a work-order line, which stops it from being converted twice.

**audit_log** `id, shop_id, user_id, table_name, row_id, action, diff jsonb, created_at`. A generic trigger fills it, reading the user from `current_setting('app.user_id')`.

---

## 3. Multi-tenancy (row-level security)

Implemented in migration `0008_app_role_and_rls` and `src/db/tenant-db.ts`.

- **Two database roles.** Migrations and the seed run as the table owner. The app runs as `garage_app`: not an owner, not a superuser, no `BYPASSRLS`, so every policy applies to it. The role is created `NOLOGIN` by the migration; its password is set by hand per environment, so no credentials live in the repo.
- **The app refuses to start** if `DATABASE_URL` connects as a role that would bypass RLS (superuser, `BYPASSRLS`, or table owner). Pointing it at the owner URL by mistake can't silently disable isolation.
- **Policy** on every tenant table: `USING (shop_id = current_shop_id()) WITH CHECK (shop_id = current_shop_id())`, where `current_shop_id()` reads `app.shop_id`. `shops` compares its own `id`. Policies are not `FORCE`d, so the owner (migrations, seed) is unaffected.
- **Fail closed:** when `app.shop_id` isn't set, `current_shop_id()` is `NULL` and no row matches. Code that forgets the tenant context sees nothing rather than everything.
- **Per request:** a global `TenantInterceptor` wraps every authenticated request in one transaction that starts with `set_config('app.shop_id', …, true), set_config('app.user_id', …, true)`. Services query through `TenantDb.trx`, which throws outside such a transaction.
- **Before the shop is known** (login, token refresh), the app calls two `SECURITY DEFINER` functions, `auth_find_user_by_email` and `auth_find_refresh_token`, which return only the columns those flows need.
- **Least privilege for the app role:** no access to migration tables; can't write `audit_log` (only the trigger can); can't update or delete `stock_movements`; can't delete shops, invoices, payments or invoice counters.
- **Audit:** an `AFTER INSERT/UPDATE/DELETE` trigger on the business tables records the acting `app.user_id`, the table, row and a JSON diff (changed columns only on update). It runs as the owner, never stores `password_hash`, and skips changes made without an app user (migrations, seed).
- **Tests** in `test/tenancy.e2e-spec.ts` prove shop B can't list or change shop A's users even by exact id, the app role sees zero rows with no shop set, a cross-shop insert is rejected by Postgres, and the app won't start as the owner role.

---

## 4. Key transactional flows

These are where most of the DB work lives.

### 4.1 Complete a work order (consume stock)
Stock tracking is a shop setting (`shops.keeps_stock`), off by default: most shops buy parts for each job. With it off, finishing a work order doesn't touch stock, and the parts catalogue is a price list.
```
BEGIN;
  SELECT id, status, waiting, version FROM work_orders WHERE id=$1 FOR UPDATE;  -- stale version → 409
  -- only where the shop keeps stock:
  SELECT id FROM parts WHERE id = ANY($partIds)
    ORDER BY id FOR UPDATE;          -- fixed lock order prevents deadlocks
  UPDATE parts SET qty_on_hand = qty_on_hand - $qty WHERE id = $partId;  -- may go below zero
  INSERT INTO stock_movements (...) VALUES (..., -$qty, 'work_order', ...);
  UPDATE work_orders SET status='done', completed_at=now(), version=version+1 WHERE id=$1;
COMMIT;
```
A short count never holds up a repair: it goes below zero and shows on the parts page. Reopening the order puts back exactly what its movements took, so turning the setting on or off in between gives back nothing that was never taken.

### 4.2 Issue an invoice (gap-free numbering)
```
BEGIN;
  SELECT ... FROM work_orders WHERE id=$1 AND status='done' FOR UPDATE;
  INSERT INTO invoice_counters (shop_id, last_number) VALUES ($shop, 1)
    ON CONFLICT (shop_id) DO UPDATE
      SET last_number = invoice_counters.last_number + 1
    RETURNING last_number;              -- row lock serialises concurrent invoices
  -- totals from labor_lines + part_lines in integer cents, VAT rounded half up per line
  -- (src/modules/invoices/invoice-math.ts, unit tested)
  INSERT INTO invoices (...);
  UPDATE work_orders SET status='invoiced' WHERE id=$1;
COMMIT;
```

### 4.3 Record a payment
Locks the invoice row (`FOR UPDATE`), then sums its payments, so concurrent payments are checked one at a time. A payment above the balance is rejected (409 `OVERPAYMENT`); the one that settles the balance sets the invoice to `paid`.

### 4.3a Void an invoice
Only an invoice with no payments can be voided. It keeps its number (voided invoices stay in the sequence), and the work order goes back to `done` so a corrected invoice can be issued with the next number.

### 4.4 Receive stock from a supplier
`UPDATE parts SET qty_on_hand = qty_on_hand + $n` plus a `purchase` movement, in one transaction.

---

## 5. API (REST, `/api/v1`)

| Resource | Endpoints |
|---|---|
| Auth | `POST /auth/register-shop`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` |
| Users | `GET/POST /users`, `PATCH /users/:id` (owner only) |
| Customers | `GET /customers?q=&limit=&cursor=` (name, phone, email, VAT number), `POST`, `GET/PATCH/DELETE /customers/:id` (`GET` includes the customer's vehicles) |
| Vehicles | `GET /vehicles?q=&customerId=&limit=&cursor=` (plate, VIN, make, model), `POST`, `GET/PATCH/DELETE /vehicles/:id` (`GET` includes the owner), `GET /vehicles/:id/history` (work orders, newest first) |
| Work orders | `GET /work-orders?status=&mechanicId=&vehicleId=&limit=&cursor=` (newest first), `POST`, `GET/PATCH /work-orders/:id` (`GET` includes the vehicle and all lines; `PATCH` needs `version`), `POST /work-orders/:id/actions` `{action, version, reason?}`, `POST /work-orders/intake` `{owner: {id?, name, phone}, vehicle: {id?, plate, make, model}, complaint, mileageInKm}` (the one-step form: saves a new or changed owner and car with the order in one transaction; another owner moves the car to them) |
| WO lines | `POST/PATCH/DELETE /work-orders/:id/labor-lines[/:lineId]`, same for `part-lines` |
| Shop | `GET /shop` (name, VAT number, `keepsStock`), `PATCH /shop` `{keepsStock}` (owner only) |
| Parts | `GET /parts/suggestions?q=` (catalogue parts and parts typed in before, for the work order's part name), `GET /parts?q=&lowStock=true&limit=&cursor=`, `POST`, `GET/PATCH /parts/:id`, `POST /parts/:id/receive` `{qty, costCents?}`, `POST /parts/:id/adjust` `{qtyDelta}`, `GET /parts/:id/movements` (newest first). Stock only changes through receive, adjust and completing a work order, so every unit is in the ledger. |
| Invoices | `POST /work-orders/:id/invoice` (409 `INVALID_TRANSITION` unless the order is `done`, 409 `NOTHING_TO_INVOICE` without lines), `GET /invoices?status=&workOrderId=&limit=&cursor=` (newest first, with `paidCents` and `balanceCents`), `GET /invoices/:id` (seller, buyer, vehicle, lines with net and VAT, payments), `POST /invoices/:id/payments` `{amountCents, method, paidAt?}`, `POST /invoices/:id/void`. Owners and advisors only. |
| Appointments | `GET /appointments?from=&to=&mechanicId=&vehicleId=&status=` (a calendar window of at most 62 days; mechanics see only their own), `POST`, `GET/PATCH /appointments/:id`. Any appointment can be edited in any status: moved, extended, reassigned, set to `done` or `cancelled`, or reopened as `booked` (which takes its slot back, so it is overlap-checked again). Overlaps are 409 `OVERLAP`, enforced by the exclusion constraint even under concurrent requests. |
| Inspections (optional) | `GET/POST /inspection-templates`, `PATCH /inspection-templates/:id`, `POST /work-orders/:id/inspection` `{templateId}`, `GET /work-orders/:id/inspection`, `PATCH /inspections/:id/items/:itemId` `{status, note}`, `POST /inspections/:id/items/:itemId/convert` (creates a labor line; 409 if already converted), `POST /inspections/:id/complete`, `GET /vehicles/:id/inspections` |
| Reports | `GET /reports/revenue?from=&to=&groupBy=month\|mechanic`, `GET /reports/mechanic-utilisation?from=&to=`, `GET /reports/top-parts?from=&to=&limit=`. Owners and advisors only. `from`/`to` are inclusive calendar dates in Sofia time (`Europe/Sofia`); revenue is non-void invoices by issue date. Utilisation is labour hours on orders completed in the range ÷ appointment hours booked in it (cancelled excluded, clipped to the range). |

- Lists use keyset (cursor) pagination: `?limit=` (1–100, default 25) and `?cursor=` from the previous page's `nextCursor`. Responses are `{ items, nextCursor }`; `nextCursor` is `null` on the last page.
- Plates are stored normalised: uppercase, no spaces or dashes, and Cyrillic look-alike letters (А, В, Е, К, М, Н, О, Р, С, Т, У, Х) converted to Latin, so `СА 1234 КХ` and `ca-1234-kx` are the same plate. Search normalises the query the same way.
- Reads are open to every role; creating, changing and deleting customers and vehicles needs owner or advisor.
- Errors use one shape: `{ code, message, details? }` (a global exception filter). Postgres errors are mapped to HTTP codes: `23505` unique → 409 `ALREADY_EXISTS` (with `details.constraint` for the known ones, such as a duplicate plate, so the frontend can say which field clashed in the user's language); `23503` foreign key → 409 `IN_USE` when deleting a row that is still referenced, otherwise 422 `REFERENCE_NOT_FOUND`; `23514` check → 422; `23P01` exclusion → 409 `OVERLAP`; bad input syntax or out-of-range numbers → 400. Anything else is logged and returned as a bare 500 `INTERNAL_ERROR`, so database details never leak.
- Roles: a **mechanic** sees and edits only work orders they are assigned to and cannot see invoices. An **advisor** can do everything except user management. An **owner** can do everything.
- A mechanic is **assigned** to a work order when it has a labour line with their `mechanic_id` (one job can have several mechanics). On their orders, mechanics can set `diagnosis` and `mileageInKm` and pause, resume and finish the order; opening orders, changing lines and every other action is for owners and advisors.
- Work order rules: the actions are `approve`, `pause`, `resume`, `finish`, `backToOffer`, `reopen` and `cancel`, and live only in the API (`work-order-status.ts`). Every work order is sent with `actions` (what its reader may do now) and `editable`, and the web app shows exactly those buttons. Header fields and lines can change only while the order is `draft` or `in_progress` (otherwise 409 `WORK_ORDER_CLOSED`). An action the order doesn't offer in its state is 409 `INVALID_TRANSITION`, and one the role may not take is 403; a stale `version` is 409 `VERSION_CONFLICT` with the current version in `details`. A `done` order is changed by reopening it, so its stock is returned and taken again when it is done. Line changes lock the order row, so a line can't be added while the order is being completed.
- Work order numbers are per shop (1, 2, 3, …), assigned under a per-shop advisory lock. Unlike invoice numbers they are not legally required to be gap-free.

### Report example (shows window functions)
```sql
SELECT date_trunc('month', i.issued_at) AS month,
       u.full_name AS mechanic,
       SUM(ll.hours_x100 * ll.rate_cents / 100) AS labor_revenue_cents,
       RANK() OVER (PARTITION BY date_trunc('month', i.issued_at)
                    ORDER BY SUM(ll.hours_x100 * ll.rate_cents / 100) DESC) AS rank_in_month
FROM invoices i
JOIN labor_lines ll ON ll.work_order_id = i.work_order_id
JOIN users u ON u.id = ll.mechanic_id
WHERE i.status <> 'void'
GROUP BY 1, 2;
```

---

## 6. Project structure

```
garage-crm/
├─ docker-compose.yml          # postgres:17 + api
├─ apps/api/
│  ├─ src/
│  │  ├─ main.ts
│  │  ├─ db/                   # kysely instance, generated types, tenant-tx provider
│  │  ├─ migrations/           # 0001_init.ts, 0002_rls.ts, ...
│  │  ├─ common/               # error filter, zod pipe, auth guards, roles decorator
│  │  └─ modules/
│  │     ├─ auth/  users/  customers/  vehicles/
│  │     ├─ work-orders/       # controller, service, state-machine.ts
│  │     ├─ inventory/  invoices/  appointments/  reports/
│     ├─ inspections/          # optional (Phase 6)
│  ├─ test/                    # integration tests (Testcontainers)
│  └─ seed.ts                  # faker: 2 shops, 200 customers, 300 vehicles, 1k work orders
├─ apps/web/                   # later
└─ .github/workflows/ci.yml    # lint, typecheck, migrate, test
```

---

## 7. Testing strategy

- **Unit:** the work order state machine (`src/**/*.spec.ts`) and the invoice totals and VAT rounding.
- **Integration (real Postgres via Testcontainers):** every endpoint for the happy path plus authorisation failures.
- **Tests that matter most (they show the DB work):**
  1. **Stock race:** two requests at once each consume the last unit of a part. Both succeed, they queue on the part's row, and the count ends at -1.
  2. **Invoice numbering:** 20 concurrent invoice requests produce numbers 1..20 with no gaps or duplicates.
  3. **Double-booking:** overlapping appointments for the same mechanic return 409.
  4. **Tenant isolation:** shop A's token cannot read or modify shop B's records, even by ID.
  5. **Ledger invariant:** after a random sequence of operations, `qty_on_hand = SUM(stock_movements.qty_delta)`.

---

## 8. Phases

| # | Deliverable | Done when |
|---|---|---|
| 1 | Nest skeleton, Docker Compose, Kysely, migrations for all tables, seed script | `docker compose up && npm run migrate && npm run seed` gives a populated DB |
| 1b | Dockerfile, CI pipeline, deployment (moved up from Phase 7 so every later phase goes live on merge) | CI is green; `/api/v1/health` responds on the public URL |
| 2a | Auth, users and roles, app DB role + RLS, tenant transaction, audit trigger, test setup | Integration tests prove tenant isolation, token rotation and role checks |
| 2b | Customers and vehicles with search, pagination, DB error → HTTP mapping | Endpoint tests pass, including per-role permissions |
| 3 | Work orders, lines and state machine; inventory and stock ledger | Stock race test and ledger invariant test pass |
| 4 | Invoices, payments, gap-free numbering | Concurrent numbering test passes |
| 5 | Appointments with exclusion constraint; reports | Double-booking test passes; reports return correct seeded totals |
| 6 | (optional) Vehicle inspections: templates, checklist per work order, convert `soon`/`urgent` items into labor lines | Converting an item creates exactly one labor line (a second attempt returns 409); editing a template doesn't change past inspections |
| 7 | Swagger docs, README with architecture diagram, demo login on the public URL | A recruiter can try the API from the README alone |
| 8 | (optional) React frontend: current jobs (table with a tab per status), vehicle lookup, invoice PDF, Bulgarian and English | |

---

## 9. Later and out of scope

**Later (once the core works):**
- **Inspection photos + customer approval link.** Photos are uploaded per inspection item and stored in S3/MinIO, with uploads checked for size and file type and served through signed URLs. The customer gets a public link with an unguessable, expiring token (no login, rate limited) where they approve or decline each recommended line, which updates the work order. This adds object storage and anonymous users, which is why it isn't part of the MVP.

**Out of scope:**
Accounting integrations, SMS/email reminders, an online customer portal, labour-time catalogues, and multi-currency.

---

## 10. CV bullets (once built)
- Built a multi-tenant SaaS backend for auto repair shops in **NestJS/TypeScript and PostgreSQL**, with tenant isolation enforced by **Postgres row-level security**.
- Built concurrency-safe inventory and invoicing with **row-level locking and optimistic concurrency**, plus gap-free legal invoice numbering, all checked by concurrent integration tests.
- Used **exclusion constraints** to prevent double-booking and **`pg_trgm`** for fuzzy VIN/plate search; wrote reporting queries with window functions.
- Wrote **integration tests with Testcontainers**, set up CI on GitHub Actions, and deployed with Docker.
