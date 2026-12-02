import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE shops (
      id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name                     text NOT NULL,
      vat_number               text,
      default_vat_bp           integer NOT NULL DEFAULT 2000 CHECK (default_vat_bp BETWEEN 0 AND 10000),
      default_labor_rate_cents integer NOT NULL CHECK (default_labor_rate_cents >= 0),
      created_at               timestamptz NOT NULL DEFAULT now(),
      updated_at               timestamptz NOT NULL DEFAULT now()
    );
    CREATE TRIGGER shops_updated_at BEFORE UPDATE ON shops
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TYPE user_role AS ENUM ('owner', 'advisor', 'mechanic');

    CREATE TABLE users (
      id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id       uuid NOT NULL REFERENCES shops (id),
      email         text NOT NULL,
      password_hash text NOT NULL,
      full_name     text NOT NULL,
      role          user_role NOT NULL,
      active        boolean NOT NULL DEFAULT true,
      created_at    timestamptz NOT NULL DEFAULT now(),
      updated_at    timestamptz NOT NULL DEFAULT now(),
      -- Target for composite foreign keys, so rows can only point at users of the same shop.
      UNIQUE (shop_id, id)
    );
    CREATE UNIQUE INDEX users_email_key ON users (lower(email));
    CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TABLE refresh_tokens (
      id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      token_hash text NOT NULL UNIQUE,
      expires_at timestamptz NOT NULL,
      revoked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX refresh_tokens_user_id_idx ON refresh_tokens (user_id);
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TABLE refresh_tokens;
    DROP TABLE users;
    DROP TYPE user_role;
    DROP TABLE shops;
  `.execute(db);
}
