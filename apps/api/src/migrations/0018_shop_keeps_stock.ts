import { Kysely, sql } from 'kysely';

/**
 * Most shops buy parts per job and keep no stock, so stock tracking is a shop
 * setting, off by default. Where it is on, a stock count may go below zero: a
 * repair is never held up because the count is wrong, and the shortfall shows.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE shops ADD COLUMN keeps_stock boolean NOT NULL DEFAULT false;
    ALTER TABLE parts DROP CONSTRAINT parts_qty_on_hand_check;
  `.execute(db);
}

/** NOT VALID: counts that went below zero meanwhile stay as they are. */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE parts ADD CONSTRAINT parts_qty_on_hand_check CHECK (qty_on_hand >= 0) NOT VALID;
    ALTER TABLE shops DROP COLUMN keeps_stock;
  `.execute(db);
}
