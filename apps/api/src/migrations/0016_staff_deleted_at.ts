import { Kysely, sql } from 'kysely';

/**
 * Staff can be deleted. Their row stays, because past labour lines, appointments,
 * work orders and stock movements point at it and still show their name; it is
 * marked deleted instead. A deleted person is inactive, can't sign in, is hidden
 * from the staff page and pickers, and their email can be used again.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE users ADD COLUMN deleted_at timestamptz;
    ALTER TABLE users ADD CONSTRAINT users_deleted_inactive CHECK (deleted_at IS NULL OR NOT active);

    -- One live account per email; deleted ones don't count.
    DROP INDEX users_email_key;
    CREATE UNIQUE INDEX users_email_key ON users (lower(email)) WHERE deleted_at IS NULL;

    -- Login looks only at live accounts, so a reused email finds the new one.
    CREATE OR REPLACE FUNCTION auth_find_user_by_email(p_email text)
    RETURNS TABLE (id uuid, shop_id uuid, role user_role, password_hash text, active boolean)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT u.id, u.shop_id, u.role, u.password_hash, u.active
      FROM users u WHERE lower(u.email) = lower(p_email) AND u.deleted_at IS NULL
    $$;
  `.execute(db);
}

/** Fails if a deleted person's email has since been reused: the old index allows one row per email. */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE OR REPLACE FUNCTION auth_find_user_by_email(p_email text)
    RETURNS TABLE (id uuid, shop_id uuid, role user_role, password_hash text, active boolean)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT u.id, u.shop_id, u.role, u.password_hash, u.active
      FROM users u WHERE lower(u.email) = lower(p_email)
    $$;
    DROP INDEX users_email_key;
    CREATE UNIQUE INDEX users_email_key ON users (lower(email));
    ALTER TABLE users DROP CONSTRAINT users_deleted_inactive;
    ALTER TABLE users DROP COLUMN deleted_at;
  `.execute(db);
}
