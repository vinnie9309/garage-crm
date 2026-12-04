import { Kysely, sql } from 'kysely';

/**
 * New shops wait for the operator's approval before anyone can log in to them.
 *
 * - shops.approved_at: when the shop was approved; null while it waits. It
 *   defaults to now(), so every existing shop (and every demo shop) counts as
 *   approved, and an API still running the old code keeps creating approved
 *   shops. Registration sets it to null explicitly.
 * - The app role can only see its own shop, so listing, counting, approving and
 *   rejecting waiting shops goes through SECURITY DEFINER functions. They touch
 *   only shops that are still waiting (and never demo shops); the API lets only
 *   the operator's logins call them (ADMIN_EMAILS).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE shops ADD COLUMN approved_at timestamptz DEFAULT now();
    CREATE INDEX shops_waiting_idx ON shops (created_at) WHERE approved_at IS NULL;

    CREATE FUNCTION pending_signup_count() RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT count(*)::integer FROM shops WHERE approved_at IS NULL AND NOT is_demo
    $$;

    CREATE FUNCTION pending_signups()
    RETURNS TABLE (shop_id uuid, shop_name text, vat_number text, owner_name text, owner_email text, created_at timestamptz)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT s.id, s.name, s.vat_number, u.full_name, u.email, s.created_at
      FROM shops s JOIN users u ON u.shop_id = s.id AND u.role = 'owner'
      WHERE s.approved_at IS NULL AND NOT s.is_demo
      ORDER BY s.created_at
    $$;

    CREATE FUNCTION approve_signup(p_shop_id uuid) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      WITH approved AS (
        UPDATE shops SET approved_at = now()
        WHERE id = p_shop_id AND approved_at IS NULL AND NOT is_demo
        RETURNING id
      )
      SELECT EXISTS (SELECT 1 FROM approved)
    $$;

    -- Nobody has logged in to a waiting shop, so it holds only what
    -- registration created: the shop, its owner, and their audit rows.
    CREATE FUNCTION reject_signup(p_shop_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      PERFORM 1 FROM shops WHERE id = p_shop_id AND approved_at IS NULL AND NOT is_demo FOR UPDATE;
      IF NOT FOUND THEN
        RETURN false;
      END IF;
      -- No audit rows for the removal, and let the append-only audit log go (see 0010).
      PERFORM set_config('app.user_id', '', true);
      PERFORM set_config('app.purging_shop', p_shop_id::text, true);
      DELETE FROM audit_log      WHERE shop_id = p_shop_id;
      DELETE FROM refresh_tokens WHERE shop_id = p_shop_id;
      DELETE FROM users          WHERE shop_id = p_shop_id;
      DELETE FROM shops          WHERE id = p_shop_id;
      PERFORM set_config('app.purging_shop', '', true);
      RETURN true;
    END $$;

    REVOKE ALL ON FUNCTION pending_signup_count(), pending_signups(), approve_signup(uuid), reject_signup(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION pending_signup_count(), pending_signups(), approve_signup(uuid), reject_signup(uuid) TO garage_app;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION reject_signup(uuid);
    DROP FUNCTION approve_signup(uuid);
    DROP FUNCTION pending_signups();
    DROP FUNCTION pending_signup_count();
    DROP INDEX shops_waiting_idx;
    ALTER TABLE shops DROP COLUMN approved_at;
  `.execute(db);
}
