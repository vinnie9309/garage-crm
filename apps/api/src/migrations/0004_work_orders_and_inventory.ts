import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE suppliers (
      id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id    uuid NOT NULL REFERENCES shops (id),
      name       text NOT NULL,
      contact    text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (shop_id, id)
    );
    CREATE TRIGGER suppliers_updated_at BEFORE UPDATE ON suppliers
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TABLE parts (
      id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id       uuid NOT NULL REFERENCES shops (id),
      sku           text NOT NULL,
      name          text NOT NULL,
      supplier_id   uuid,
      cost_cents    integer NOT NULL CHECK (cost_cents >= 0),
      price_cents   integer NOT NULL CHECK (price_cents >= 0),
      qty_on_hand   integer NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
      reorder_level integer NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
      created_at    timestamptz NOT NULL DEFAULT now(),
      updated_at    timestamptz NOT NULL DEFAULT now(),
      UNIQUE (shop_id, id),
      UNIQUE (shop_id, sku),
      FOREIGN KEY (shop_id, supplier_id) REFERENCES suppliers (shop_id, id)
    );
    CREATE INDEX parts_supplier_idx  ON parts (shop_id, supplier_id);
    CREATE INDEX parts_name_trgm_idx ON parts USING gin (name gin_trgm_ops);
    CREATE TRIGGER parts_updated_at BEFORE UPDATE ON parts
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TYPE work_order_status AS ENUM
      ('draft', 'approved', 'in_progress', 'done', 'invoiced', 'cancelled');

    CREATE TABLE work_orders (
      id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id       uuid NOT NULL REFERENCES shops (id),
      number        integer NOT NULL,
      vehicle_id    uuid NOT NULL,
      status        work_order_status NOT NULL DEFAULT 'draft',
      complaint     text NOT NULL,
      diagnosis     text,
      mileage_in_km integer CHECK (mileage_in_km >= 0),
      advisor_id    uuid,
      opened_at     timestamptz NOT NULL DEFAULT now(),
      completed_at  timestamptz,
      version       integer NOT NULL DEFAULT 1, -- optimistic locking
      created_at    timestamptz NOT NULL DEFAULT now(),
      updated_at    timestamptz NOT NULL DEFAULT now(),
      UNIQUE (shop_id, id),
      UNIQUE (shop_id, number),
      FOREIGN KEY (shop_id, vehicle_id) REFERENCES vehicles (shop_id, id),
      FOREIGN KEY (shop_id, advisor_id) REFERENCES users (shop_id, id),
      -- completed_at is set exactly when the work is finished.
      CHECK ((status IN ('done', 'invoiced')) = (completed_at IS NOT NULL))
    );
    CREATE INDEX work_orders_status_idx  ON work_orders (shop_id, status);
    CREATE INDEX work_orders_vehicle_idx ON work_orders (shop_id, vehicle_id);
    CREATE TRIGGER work_orders_updated_at BEFORE UPDATE ON work_orders
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TABLE labor_lines (
      id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id       uuid NOT NULL REFERENCES shops (id),
      work_order_id uuid NOT NULL,
      mechanic_id   uuid,
      description   text NOT NULL,
      hours_x100    integer NOT NULL CHECK (hours_x100 > 0),  -- 1.5 h = 150
      rate_cents    integer NOT NULL CHECK (rate_cents >= 0),
      vat_bp        integer NOT NULL CHECK (vat_bp BETWEEN 0 AND 10000),
      created_at    timestamptz NOT NULL DEFAULT now(),
      updated_at    timestamptz NOT NULL DEFAULT now(),
      UNIQUE (shop_id, id),
      FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id) ON DELETE CASCADE,
      FOREIGN KEY (shop_id, mechanic_id) REFERENCES users (shop_id, id)
    );
    CREATE INDEX labor_lines_work_order_idx ON labor_lines (shop_id, work_order_id);
    CREATE INDEX labor_lines_mechanic_idx   ON labor_lines (shop_id, mechanic_id);
    CREATE TRIGGER labor_lines_updated_at BEFORE UPDATE ON labor_lines
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TABLE part_lines (
      id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id          uuid NOT NULL REFERENCES shops (id),
      work_order_id    uuid NOT NULL,
      part_id          uuid NOT NULL,
      qty              integer NOT NULL CHECK (qty > 0),
      unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0), -- copied from parts.price_cents
      vat_bp           integer NOT NULL CHECK (vat_bp BETWEEN 0 AND 10000),
      created_at       timestamptz NOT NULL DEFAULT now(),
      updated_at       timestamptz NOT NULL DEFAULT now(),
      UNIQUE (work_order_id, part_id), -- same part twice means a higher qty
      FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id) ON DELETE CASCADE,
      FOREIGN KEY (shop_id, part_id) REFERENCES parts (shop_id, id)
    );
    CREATE INDEX part_lines_part_idx ON part_lines (shop_id, part_id);
    CREATE TRIGGER part_lines_updated_at BEFORE UPDATE ON part_lines
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TYPE stock_movement_reason AS ENUM ('purchase', 'work_order', 'adjustment', 'return');

    -- Ledger: parts.qty_on_hand must always equal SUM(qty_delta) for the part.
    CREATE TABLE stock_movements (
      id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id       uuid NOT NULL REFERENCES shops (id),
      part_id       uuid NOT NULL,
      qty_delta     integer NOT NULL CHECK (qty_delta <> 0),
      reason        stock_movement_reason NOT NULL,
      work_order_id uuid,
      user_id       uuid,
      created_at    timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY (shop_id, part_id) REFERENCES parts (shop_id, id),
      FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
      FOREIGN KEY (shop_id, user_id) REFERENCES users (shop_id, id),
      CHECK (reason <> 'work_order' OR work_order_id IS NOT NULL)
    );
    CREATE INDEX stock_movements_part_idx ON stock_movements (shop_id, part_id, created_at);
    CREATE TRIGGER stock_movements_append_only BEFORE UPDATE OR DELETE ON stock_movements
      FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TABLE stock_movements;
    DROP TYPE stock_movement_reason;
    DROP TABLE part_lines;
    DROP TABLE labor_lines;
    DROP TABLE work_orders;
    DROP TYPE work_order_status;
    DROP TABLE parts;
    DROP TABLE suppliers;
  `.execute(db);
}
