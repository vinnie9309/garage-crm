import { Kysely, sql } from 'kysely';

/**
 * The operator's list of shops, and suspending a shop.
 *
 * - shops.suspended_at: set while the operator has suspended the shop. Its
 *   logins are refused and every request answers 401; the data stays.
 * - admin_shops() lists approved shops with usage counts only, never the
 *   shops' own data (their customers, cars, invoices): under the data
 *   processing agreement that data is the shop's. "Last active" is the newest
 *   refresh token, issued at every login and session refresh.
 * - suspend_shop() also revokes the shop's refresh tokens, so open sessions end.
 * Like 0021, these are SECURITY DEFINER (the app role sees only its own shop),
 * never touch demo or waiting shops, and only ADMIN_EMAILS logins reach them.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE shops ADD COLUMN suspended_at timestamptz;

    CREATE FUNCTION admin_shops()
    RETURNS TABLE (shop_id uuid, shop_name text, vat_number text, owner_name text, owner_email text,
                   created_at timestamptz, suspended_at timestamptz, last_active timestamptz,
                   people integer, work_orders_30d integer)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT s.id, s.name, s.vat_number, o.full_name, o.email, s.created_at, s.suspended_at,
             (SELECT max(t.created_at) FROM refresh_tokens t WHERE t.shop_id = s.id),
             (SELECT count(*)::integer FROM users u WHERE u.shop_id = s.id AND u.deleted_at IS NULL),
             (SELECT count(*)::integer FROM work_orders w WHERE w.shop_id = s.id AND w.opened_at > now() - interval '30 days')
      FROM shops s
      LEFT JOIN LATERAL (
        SELECT u.full_name, u.email FROM users u
        WHERE u.shop_id = s.id AND u.role = 'owner' AND u.deleted_at IS NULL
        ORDER BY u.created_at LIMIT 1
      ) o ON true
      WHERE s.approved_at IS NOT NULL AND NOT s.is_demo
      ORDER BY s.created_at
    $$;

    CREATE FUNCTION suspend_shop(p_shop_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      UPDATE shops SET suspended_at = now()
      WHERE id = p_shop_id AND approved_at IS NOT NULL AND NOT is_demo AND suspended_at IS NULL;
      IF NOT FOUND THEN
        RETURN false;
      END IF;
      UPDATE refresh_tokens SET revoked_at = now() WHERE shop_id = p_shop_id AND revoked_at IS NULL;
      RETURN true;
    END $$;

    CREATE FUNCTION restore_shop(p_shop_id uuid) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      WITH restored AS (
        UPDATE shops SET suspended_at = NULL
        WHERE id = p_shop_id AND suspended_at IS NOT NULL AND NOT is_demo
        RETURNING id
      )
      SELECT EXISTS (SELECT 1 FROM restored)
    $$;

    REVOKE ALL ON FUNCTION admin_shops(), suspend_shop(uuid), restore_shop(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION admin_shops(), suspend_shop(uuid), restore_shop(uuid) TO garage_app;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION restore_shop(uuid);
    DROP FUNCTION suspend_shop(uuid);
    DROP FUNCTION admin_shops();
    ALTER TABLE shops DROP COLUMN suspended_at;
  `.execute(db);
}
