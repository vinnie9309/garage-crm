import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TYPE appointment_status AS ENUM ('booked', 'cancelled', 'done');

    CREATE TABLE appointments (
      id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id     uuid NOT NULL REFERENCES shops (id),
      vehicle_id  uuid NOT NULL,
      mechanic_id uuid NOT NULL,
      starts_at   timestamptz NOT NULL,
      ends_at     timestamptz NOT NULL,
      status      appointment_status NOT NULL DEFAULT 'booked',
      note        text,
      created_at  timestamptz NOT NULL DEFAULT now(),
      updated_at  timestamptz NOT NULL DEFAULT now(),
      CHECK (ends_at > starts_at),
      FOREIGN KEY (shop_id, vehicle_id) REFERENCES vehicles (shop_id, id),
      FOREIGN KEY (shop_id, mechanic_id) REFERENCES users (shop_id, id),
      -- A mechanic can't have two overlapping live appointments.
      CONSTRAINT appointments_no_overlap EXCLUDE USING gist (
        mechanic_id WITH =,
        tstzrange(starts_at, ends_at) WITH &&
      ) WHERE (status <> 'cancelled')
    );
    CREATE INDEX appointments_starts_at_idx ON appointments (shop_id, starts_at);
    CREATE TRIGGER appointments_updated_at BEFORE UPDATE ON appointments
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TABLE appointments;
    DROP TYPE appointment_status;
  `.execute(db);
}
