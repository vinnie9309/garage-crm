import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TYPE customer_type AS ENUM ('person', 'company');

    CREATE TABLE customers (
      id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id    uuid NOT NULL REFERENCES shops (id),
      type       customer_type NOT NULL DEFAULT 'person',
      name       text NOT NULL,
      phone      text,
      email      text,
      vat_number text,
      notes      text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (shop_id, id)
    );
    CREATE INDEX customers_name_trgm_idx  ON customers USING gin (name gin_trgm_ops);
    CREATE INDEX customers_phone_trgm_idx ON customers USING gin (phone gin_trgm_ops);
    CREATE TRIGGER customers_updated_at BEFORE UPDATE ON customers
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TABLE vehicles (
      id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id     uuid NOT NULL REFERENCES shops (id),
      customer_id uuid NOT NULL,
      vin         text CHECK (vin ~ '^[A-HJ-NPR-Z0-9]{17}$'), -- 17 chars, never I/O/Q
      plate       text NOT NULL,
      make        text NOT NULL,
      model       text NOT NULL,
      year        smallint CHECK (year BETWEEN 1900 AND 2100),
      engine      text,
      mileage_km  integer CHECK (mileage_km >= 0),
      created_at  timestamptz NOT NULL DEFAULT now(),
      updated_at  timestamptz NOT NULL DEFAULT now(),
      UNIQUE (shop_id, id),
      UNIQUE (shop_id, vin),
      UNIQUE (shop_id, plate),
      FOREIGN KEY (shop_id, customer_id) REFERENCES customers (shop_id, id)
    );
    CREATE INDEX vehicles_customer_idx   ON vehicles (shop_id, customer_id);
    CREATE INDEX vehicles_plate_trgm_idx ON vehicles USING gin (plate gin_trgm_ops);
    CREATE TRIGGER vehicles_updated_at BEFORE UPDATE ON vehicles
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TABLE vehicles;
    DROP TABLE customers;
    DROP TYPE customer_type;
  `.execute(db);
}
