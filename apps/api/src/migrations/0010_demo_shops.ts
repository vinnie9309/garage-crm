import { Kysely, sql } from 'kysely';

/**
 * Private demo shops: each "Try the demo" click gets its own throwaway shop.
 *
 * The app role can't delete shops, and the ledgers are append-only, so demo
 * shops are removed by SECURITY DEFINER functions that refuse to touch a shop
 * unless it is marked is_demo. The append-only trigger lets a delete through
 * only for the shop named in app.purging_shop, which only these functions set
 * (the app role has no DELETE grant on those tables anyway).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE shops ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
    CREATE INDEX shops_demo_idx ON shops (created_at) WHERE is_demo;

    CREATE OR REPLACE FUNCTION forbid_update_delete() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'DELETE' AND OLD.shop_id::text = current_setting('app.purging_shop', true) THEN
        RETURN OLD;
      END IF;
      RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
    END $$;

    -- Deletes every row of one demo shop. Not callable by the app directly.
    CREATE FUNCTION purge_demo_shop(p_shop_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      PERFORM 1 FROM shops WHERE id = p_shop_id AND is_demo FOR UPDATE;
      IF NOT FOUND THEN
        RETURN false;
      END IF;
      -- No audit rows for the purge, and let the append-only tables go.
      PERFORM set_config('app.user_id', '', true);
      PERFORM set_config('app.purging_shop', p_shop_id::text, true);

      DELETE FROM audit_log        WHERE shop_id = p_shop_id;
      DELETE FROM payments         WHERE shop_id = p_shop_id;
      DELETE FROM invoices         WHERE shop_id = p_shop_id;
      DELETE FROM invoice_counters WHERE shop_id = p_shop_id;
      DELETE FROM stock_movements  WHERE shop_id = p_shop_id;
      DELETE FROM appointments     WHERE shop_id = p_shop_id;
      DELETE FROM part_lines       WHERE shop_id = p_shop_id;
      DELETE FROM labor_lines      WHERE shop_id = p_shop_id;
      DELETE FROM work_orders      WHERE shop_id = p_shop_id;
      DELETE FROM parts            WHERE shop_id = p_shop_id;
      DELETE FROM suppliers        WHERE shop_id = p_shop_id;
      DELETE FROM vehicles         WHERE shop_id = p_shop_id;
      DELETE FROM customers        WHERE shop_id = p_shop_id;
      DELETE FROM refresh_tokens   WHERE shop_id = p_shop_id;
      DELETE FROM users            WHERE shop_id = p_shop_id;
      DELETE FROM shops            WHERE id = p_shop_id;

      PERFORM set_config('app.purging_shop', '', true);
      RETURN true;
    END $$;
    REVOKE ALL ON FUNCTION purge_demo_shop(uuid) FROM PUBLIC;

    -- Logout: deletes the caller's own shop, if it is a demo shop.
    CREATE FUNCTION delete_current_demo_shop() RETURNS boolean
    LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT purge_demo_shop(current_shop_id())
    $$;

    -- Deletes demo shops that are too old, idle (no token issued lately), or
    -- beyond the newest p_keep. Returns how many were deleted.
    CREATE FUNCTION prune_demo_shops(p_max_age interval, p_idle interval, p_keep integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE
      v_id uuid;
      v_count integer := 0;
    BEGIN
      FOR v_id IN
        SELECT s.id FROM shops s
        WHERE s.is_demo AND (
          s.created_at < now() - p_max_age
          OR NOT EXISTS (SELECT 1 FROM refresh_tokens t WHERE t.shop_id = s.id AND t.created_at > now() - p_idle)
          OR s.id NOT IN (SELECT d.id FROM shops d WHERE d.is_demo ORDER BY d.created_at DESC LIMIT p_keep)
        )
      LOOP
        IF purge_demo_shop(v_id) THEN
          v_count := v_count + 1;
        END IF;
      END LOOP;
      RETURN v_count;
    END $$;

    REVOKE ALL ON FUNCTION delete_current_demo_shop(), prune_demo_shops(interval, interval, integer) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION delete_current_demo_shop(), prune_demo_shops(interval, interval, integer) TO garage_app;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION prune_demo_shops(interval, interval, integer);
    DROP FUNCTION delete_current_demo_shop();
    DROP FUNCTION purge_demo_shop(uuid);
    CREATE OR REPLACE FUNCTION forbid_update_delete() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
    END $$;
    DROP INDEX shops_demo_idx;
    ALTER TABLE shops DROP COLUMN is_demo;
  `.execute(db);
}
