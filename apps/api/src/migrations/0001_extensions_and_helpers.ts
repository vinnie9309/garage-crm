import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE EXTENSION IF NOT EXISTS pg_trgm;    -- fuzzy search on names, plates
    CREATE EXTENSION IF NOT EXISTS btree_gist; -- uuid equality inside exclusion constraints

    -- Keeps updated_at current on every UPDATE.
    CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      NEW.updated_at := now();
      RETURN NEW;
    END $$;

    -- Makes a table append-only (used for ledgers).
    CREATE FUNCTION forbid_update_delete() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
    END $$;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION forbid_update_delete();
    DROP FUNCTION set_updated_at();
    DROP EXTENSION btree_gist;
    DROP EXTENSION pg_trgm;
  `.execute(db);
}
