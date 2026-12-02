import { Kysely, sql } from 'kysely';

/**
 * Parts the shop orders for itself rather than for a car: oil, filters or
 * wipers for the shelf. It is typed in like a part on a work order, goes from
 * ordered to received, and is never billed, so it has no price. (Restocking
 * catalogue parts stays on the parts page.)
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE shop_part_orders (
      id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id     uuid NOT NULL REFERENCES shops (id),
      name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
      sku         text CHECK (char_length(sku) BETWEEN 1 AND 60),
      qty         integer NOT NULL CHECK (qty > 0),
      status      part_order_status NOT NULL DEFAULT 'ordered' CHECK (status <> 'needed'),
      supplier_id uuid,
      expected_on date,
      created_at  timestamptz NOT NULL DEFAULT now(),
      updated_at  timestamptz NOT NULL DEFAULT now(),
      UNIQUE (shop_id, id),
      FOREIGN KEY (shop_id, supplier_id) REFERENCES suppliers (shop_id, id)
    );
    CREATE INDEX shop_part_orders_open_idx ON shop_part_orders (shop_id) WHERE status <> 'received';
    CREATE TRIGGER shop_part_orders_updated_at BEFORE UPDATE ON shop_part_orders
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    -- Same tenant isolation and audit trail as every other shop table (see 0008).
    ALTER TABLE shop_part_orders ENABLE ROW LEVEL SECURITY;
    CREATE POLICY tenant_isolation ON shop_part_orders
      USING (shop_id = current_shop_id()) WITH CHECK (shop_id = current_shop_id());
    CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON shop_part_orders
      FOR EACH ROW EXECUTE FUNCTION audit_row_change();

    -- Demo shops are purged table by table (see 0010); this one goes before suppliers.
    CREATE OR REPLACE FUNCTION purge_demo_shop(p_shop_id uuid) RETURNS boolean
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
      DELETE FROM shop_part_orders WHERE shop_id = p_shop_id;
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
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE OR REPLACE FUNCTION purge_demo_shop(p_shop_id uuid) RETURNS boolean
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
    DROP TABLE shop_part_orders;
  `.execute(db);
}
