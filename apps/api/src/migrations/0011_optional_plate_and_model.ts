import { Kysely, sql } from 'kysely';

/**
 * A car can be booked in with just its make: the plate and model may be
 * filled in later. Plates stay unique per shop when given (NULLs never clash).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE vehicles
      ALTER COLUMN plate DROP NOT NULL,
      ALTER COLUMN model DROP NOT NULL;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Placeholders, so the NOT NULL constraints can come back.
  await sql`
    UPDATE vehicles SET plate = 'NOPLATE' || upper(left(replace(id::text, '-', ''), 5)) WHERE plate IS NULL;
    UPDATE vehicles SET model = '' WHERE model IS NULL;
    ALTER TABLE vehicles
      ALTER COLUMN plate SET NOT NULL,
      ALTER COLUMN model SET NOT NULL;
  `.execute(db);
}
