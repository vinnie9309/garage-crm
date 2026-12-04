import { Kysely, sql } from 'kysely';

/**
 * When a shop's owner accepted the terms and the data processing agreement,
 * and which version: the record that the shop agreed to how CaRM handles the
 * personal data it enters. Shops registered before this, and demo shops, have none.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE shops
      ADD COLUMN terms_accepted_at timestamptz,
      ADD COLUMN terms_version text;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE shops DROP COLUMN terms_accepted_at, DROP COLUMN terms_version;`.execute(db);
}
