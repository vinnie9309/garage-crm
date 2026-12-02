import { Kysely, sql } from 'kysely';

/**
 * The total (with VAT) the customer agreed to when the offer was approved,
 * so the page can point out when extra work has changed it since.
 * NULL for orders approved before this existed, or not approved yet.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE work_orders ADD COLUMN approved_total_cents integer CHECK (approved_total_cents >= 0);
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE work_orders DROP COLUMN approved_total_cents;`.execute(db);
}
