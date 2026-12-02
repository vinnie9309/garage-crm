import { Kysely, sql } from 'kysely';

/**
 * Tenant isolation, enforced by Postgres.
 *
 * - The app connects as `garage_app`: not a table owner, not a superuser, so
 *   row-level security applies to every query it runs. Migrations and the seed
 *   run as the owner role, which bypasses RLS (policies are not FORCEd).
 * - Each request sets `app.shop_id` / `app.user_id` inside its transaction
 *   (set_config(..., true)); policies compare rows against it. If it isn't
 *   set, current_shop_id() is NULL and no rows match: fail closed.
 * - Login and token refresh run before the shop is known, so they go through
 *   two narrow SECURITY DEFINER functions instead of reading users directly.
 *
 * The role is created NOLOGIN; giving it a password is an ops step
 * (see docs/DEPLOY.md), so no credentials live in the repo.
 */

const TENANT_TABLES = [
  'users', 'refresh_tokens', 'customers', 'vehicles', 'suppliers', 'parts',
  'work_orders', 'labor_lines', 'part_lines', 'stock_movements',
  'invoice_counters', 'invoices', 'payments', 'appointments', 'audit_log',
];

const AUDITED_TABLES = [
  'users', 'customers', 'vehicles', 'suppliers', 'parts', 'work_orders',
  'labor_lines', 'part_lines', 'invoices', 'payments', 'appointments',
];

export async function up(db: Kysely<unknown>): Promise<void> {
  // Refresh tokens get a shop_id like every other tenant table. No tokens
  // have been issued before this migration, so the table is empty.
  await sql`
    ALTER TABLE refresh_tokens
      ADD COLUMN shop_id uuid NOT NULL,
      DROP CONSTRAINT refresh_tokens_user_id_fkey,
      ADD CONSTRAINT refresh_tokens_user_fkey
        FOREIGN KEY (shop_id, user_id) REFERENCES users (shop_id, id) ON DELETE CASCADE;
  `.execute(db);

  await sql`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'garage_app') THEN
        CREATE ROLE garage_app NOLOGIN;
      END IF;
    END $$;

    GRANT USAGE ON SCHEMA public TO garage_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO garage_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO garage_app;

    -- Narrow the defaults where the app has no business writing.
    REVOKE ALL ON kysely_migration, kysely_migration_lock FROM garage_app;
    REVOKE INSERT, UPDATE, DELETE ON audit_log FROM garage_app;      -- written by trigger only
    REVOKE UPDATE, DELETE ON stock_movements FROM garage_app;        -- append-only ledger
    REVOKE DELETE ON shops, invoices, payments, invoice_counters FROM garage_app;

    CREATE FUNCTION current_shop_id() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('app.shop_id', true), '')::uuid
    $$;

    ALTER TABLE shops ENABLE ROW LEVEL SECURITY;
    CREATE POLICY tenant_isolation ON shops
      USING (id = current_shop_id()) WITH CHECK (id = current_shop_id());
  `.execute(db);

  for (const table of TENANT_TABLES) {
    await sql`
      ALTER TABLE ${sql.table(table)} ENABLE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation ON ${sql.table(table)}
        USING (shop_id = current_shop_id()) WITH CHECK (shop_id = current_shop_id());
    `.execute(db);
  }

  await sql`
    -- Login: find a user by email across shops. Returns only what login needs.
    CREATE FUNCTION auth_find_user_by_email(p_email text)
    RETURNS TABLE (id uuid, shop_id uuid, role user_role, password_hash text, active boolean)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT u.id, u.shop_id, u.role, u.password_hash, u.active
      FROM users u WHERE lower(u.email) = lower(p_email)
    $$;

    -- Refresh: find a token by its hash, with the owning user's current state.
    CREATE FUNCTION auth_find_refresh_token(p_token_hash text)
    RETURNS TABLE (token_id uuid, user_id uuid, shop_id uuid, role user_role, active boolean,
                   expires_at timestamptz, revoked_at timestamptz)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT t.id, u.id, u.shop_id, u.role, u.active, t.expires_at, t.revoked_at
      FROM refresh_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = p_token_hash
    $$;

    REVOKE ALL ON FUNCTION auth_find_user_by_email(text), auth_find_refresh_token(text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auth_find_user_by_email(text), auth_find_refresh_token(text) TO garage_app;

    -- Audit: one row per change made by an app user. Runs as the owner so the
    -- app role itself can't write or forge audit rows. Changes without an
    -- app.user_id (migrations, seed) are not audited.
    CREATE FUNCTION audit_row_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE
      v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
      v_old  jsonb;
      v_new  jsonb;
      v_diff jsonb;
    BEGIN
      IF v_user IS NULL THEN
        RETURN NULL;
      END IF;
      IF TG_OP <> 'INSERT' THEN v_old := to_jsonb(OLD) - 'password_hash' - 'updated_at'; END IF;
      IF TG_OP <> 'DELETE' THEN v_new := to_jsonb(NEW) - 'password_hash' - 'updated_at'; END IF;

      IF TG_OP = 'UPDATE' THEN
        SELECT jsonb_object_agg(n.key, jsonb_build_object('old', v_old -> n.key, 'new', n.value))
          INTO v_diff
          FROM jsonb_each(v_new) n
         WHERE n.value IS DISTINCT FROM v_old -> n.key;
        IF v_diff IS NULL THEN
          RETURN NULL; -- only ignored columns changed
        END IF;
      ELSE
        v_diff := coalesce(v_new, v_old);
      END IF;

      INSERT INTO audit_log (shop_id, user_id, table_name, row_id, action, diff)
      VALUES ((coalesce(v_new, v_old) ->> 'shop_id')::uuid, v_user, TG_TABLE_NAME,
              (coalesce(v_new, v_old) ->> 'id')::uuid, TG_OP, v_diff);
      RETURN NULL;
    END $$;
  `.execute(db);

  for (const table of AUDITED_TABLES) {
    await sql`
      CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON ${sql.table(table)}
        FOR EACH ROW EXECUTE FUNCTION audit_row_change();
    `.execute(db);
  }
}

export async function down(db: Kysely<unknown>): Promise<void> {
  for (const table of AUDITED_TABLES) {
    await sql`DROP TRIGGER audit ON ${sql.table(table)}`.execute(db);
  }
  for (const table of ['shops', ...TENANT_TABLES]) {
    await sql`
      DROP POLICY tenant_isolation ON ${sql.table(table)};
      ALTER TABLE ${sql.table(table)} DISABLE ROW LEVEL SECURITY;
    `.execute(db);
  }

  // The role is cluster-wide (and may have a password set by ops), so it is
  // kept; only its access to this database is removed.
  await sql`
    DROP FUNCTION audit_row_change();
    DROP FUNCTION auth_find_refresh_token(text);
    DROP FUNCTION auth_find_user_by_email(text);
    DROP FUNCTION current_shop_id();

    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM garage_app;
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM garage_app;
    REVOKE USAGE ON SCHEMA public FROM garage_app;

    ALTER TABLE refresh_tokens
      DROP CONSTRAINT refresh_tokens_user_fkey,
      DROP COLUMN shop_id,
      ADD CONSTRAINT refresh_tokens_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
  `.execute(db);
}
