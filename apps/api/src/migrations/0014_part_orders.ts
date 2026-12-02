import { Kysely, sql } from 'kysely';

/**
 * Parts without a catalogue, and tracking whether they've been ordered.
 *
 * Most shops don't keep stock: they type the part and its price straight onto
 * the work order and order it for that car. Such a line has a name (and maybe
 * a part number) instead of a catalogue part, and never touches stock.
 *
 * Every part line also says whether it still needs ordering, is on its way
 * (from which supplier, expected when) or has arrived. Lines that existed
 * before this came from stock, so they start as received.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TYPE part_order_status AS ENUM ('needed', 'ordered', 'received');

    ALTER TABLE part_lines
      ALTER COLUMN part_id DROP NOT NULL,
      ADD COLUMN name text CHECK (char_length(name) BETWEEN 1 AND 200),
      ADD COLUMN sku text CHECK (char_length(sku) BETWEEN 1 AND 60),
      ADD COLUMN order_status part_order_status NOT NULL DEFAULT 'received',
      ADD COLUMN supplier_id uuid,
      ADD COLUMN expected_on date,
      -- Either a catalogue part or a typed-in name, never both; only typed-in parts carry their own number.
      ADD CONSTRAINT part_lines_part_or_name CHECK ((part_id IS NULL) <> (name IS NULL)),
      ADD CONSTRAINT part_lines_sku_only_typed CHECK (sku IS NULL OR part_id IS NULL),
      ADD CONSTRAINT part_lines_supplier_fkey FOREIGN KEY (shop_id, supplier_id) REFERENCES suppliers (shop_id, id);
    ALTER TABLE part_lines ALTER COLUMN order_status DROP DEFAULT;

    -- The orders page lists only what hasn't arrived.
    CREATE INDEX part_lines_on_order_idx ON part_lines (shop_id, order_status) WHERE order_status <> 'received';

    -- Suppliers are picked by name, and a new name adds one.
    CREATE UNIQUE INDEX suppliers_name_idx ON suppliers (shop_id, lower(name));
  `.execute(db);
}

/** Typed-in part lines can't exist without the new columns, so going back removes them. */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP INDEX suppliers_name_idx;
    DROP INDEX part_lines_on_order_idx;
    DELETE FROM part_lines WHERE part_id IS NULL;
    ALTER TABLE part_lines
      DROP CONSTRAINT part_lines_supplier_fkey,
      DROP CONSTRAINT part_lines_sku_only_typed,
      DROP CONSTRAINT part_lines_part_or_name,
      DROP COLUMN expected_on,
      DROP COLUMN supplier_id,
      DROP COLUMN order_status,
      DROP COLUMN sku,
      DROP COLUMN name,
      ALTER COLUMN part_id SET NOT NULL;
    DROP TYPE part_order_status;
  `.execute(db);
}
