import { Kysely, sql } from 'kysely';

/**
 * Demo cleanup, two changes:
 * - Over the cap, the demo shops used least recently go first, not the oldest:
 *   a visitor who is still clicking around keeps their shop.
 * - demo_shop_count() lets the app stop its cleanup timer when no demo shops
 *   are left, so the database can go to sleep (the app role can't see other
 *   shops to count them itself).
 * Both are additive: an API still running the old code keeps working.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE OR REPLACE FUNCTION prune_demo_shops(p_max_age interval, p_idle interval, p_keep integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE
      v_id uuid;
      v_count integer := 0;
    BEGIN
      FOR v_id IN
        WITH demo AS (
          SELECT s.id, s.created_at,
                 (SELECT max(t.created_at) FROM refresh_tokens t WHERE t.shop_id = s.id) AS last_active
          FROM shops s WHERE s.is_demo
        )
        SELECT d.id FROM demo d
        WHERE d.created_at < now() - p_max_age
           OR d.last_active IS NULL OR d.last_active < now() - p_idle
           OR d.id NOT IN (SELECT k.id FROM demo k ORDER BY k.last_active DESC NULLS LAST LIMIT p_keep)
      LOOP
        IF purge_demo_shop(v_id) THEN
          v_count := v_count + 1;
        END IF;
      END LOOP;
      RETURN v_count;
    END $$;

    CREATE FUNCTION demo_shop_count() RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT count(*)::integer FROM shops WHERE is_demo
    $$;
    REVOKE ALL ON FUNCTION demo_shop_count() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION demo_shop_count() TO garage_app;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION demo_shop_count();

    CREATE OR REPLACE FUNCTION prune_demo_shops(p_max_age interval, p_idle interval, p_keep integer) RETURNS integer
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
  `.execute(db);
}
