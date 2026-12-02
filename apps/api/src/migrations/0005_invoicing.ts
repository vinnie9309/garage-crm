import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    -- One row per shop. Incremented with UPDATE ... RETURNING inside the invoice
    -- transaction: the row lock serialises concurrent invoices and a rollback
    -- releases the number, so numbering has no gaps (a SEQUENCE would leave gaps).
    CREATE TABLE invoice_counters (
      shop_id     uuid PRIMARY KEY REFERENCES shops (id),
      last_number integer NOT NULL CHECK (last_number >= 0)
    );

    CREATE TYPE invoice_status AS ENUM ('issued', 'paid', 'void');

    CREATE TABLE invoices (
      id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id        uuid NOT NULL REFERENCES shops (id),
      work_order_id  uuid NOT NULL,
      number         integer NOT NULL,
      issued_at      timestamptz NOT NULL DEFAULT now(),
      subtotal_cents integer NOT NULL CHECK (subtotal_cents >= 0),
      vat_cents      integer NOT NULL CHECK (vat_cents >= 0),
      total_cents    integer NOT NULL,
      status         invoice_status NOT NULL DEFAULT 'issued',
      created_at     timestamptz NOT NULL DEFAULT now(),
      updated_at     timestamptz NOT NULL DEFAULT now(),
      UNIQUE (shop_id, id),
      UNIQUE (shop_id, number),
      FOREIGN KEY (shop_id, work_order_id) REFERENCES work_orders (shop_id, id),
      CHECK (total_cents = subtotal_cents + vat_cents)
    );
    -- A work order has at most one live invoice; a voided one can be reissued.
    CREATE UNIQUE INDEX invoices_one_live_per_work_order
      ON invoices (work_order_id) WHERE status <> 'void';
    CREATE TRIGGER invoices_updated_at BEFORE UPDATE ON invoices
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TYPE payment_method AS ENUM ('cash', 'card', 'transfer');

    CREATE TABLE payments (
      id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_id      uuid NOT NULL REFERENCES shops (id),
      invoice_id   uuid NOT NULL,
      amount_cents integer NOT NULL CHECK (amount_cents > 0),
      method       payment_method NOT NULL,
      paid_at      timestamptz NOT NULL DEFAULT now(),
      created_at   timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY (shop_id, invoice_id) REFERENCES invoices (shop_id, id)
    );
    CREATE INDEX payments_invoice_idx ON payments (shop_id, invoice_id);
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TABLE payments;
    DROP TYPE payment_method;
    DROP TABLE invoices;
    DROP TYPE invoice_status;
    DROP TABLE invoice_counters;
  `.execute(db);
}
