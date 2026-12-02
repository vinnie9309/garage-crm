import { Kysely, sql } from 'kysely';

// Supports the customer list's keyset pagination: ORDER BY name, id within a shop.
// (Vehicles page by plate, which UNIQUE (shop_id, plate) already indexes.)
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`CREATE INDEX customers_name_idx ON customers (shop_id, name, id)`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP INDEX customers_name_idx`.execute(db);
}
