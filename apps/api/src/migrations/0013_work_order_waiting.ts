import { Kysely, sql } from 'kysely';

/**
 * A repair can be paused while the shop waits for something (a part, the
 * customer's answer about extra work), with an optional note saying what.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TYPE work_order_status ADD VALUE 'waiting' AFTER 'in_progress';
    ALTER TABLE work_orders ADD COLUMN waiting_reason text CHECK (char_length(waiting_reason) <= 200);
  `.execute(db);
}

/** Postgres can't drop an enum value, so the type is rebuilt without it; paused orders go back to in progress. */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    UPDATE work_orders SET status = 'in_progress' WHERE status = 'waiting';
    ALTER TABLE work_orders DROP COLUMN waiting_reason;
    ALTER TYPE work_order_status RENAME TO work_order_status_old;
    CREATE TYPE work_order_status AS ENUM ('draft', 'approved', 'in_progress', 'done', 'invoiced', 'cancelled');
    ALTER TABLE work_orders
      DROP CONSTRAINT work_orders_check,
      ALTER COLUMN status DROP DEFAULT,
      ALTER COLUMN status TYPE work_order_status USING status::text::work_order_status,
      ALTER COLUMN status SET DEFAULT 'draft',
      ADD CONSTRAINT work_orders_check CHECK ((status IN ('done', 'invoiced')) = (completed_at IS NOT NULL));
    DROP TYPE work_order_status_old;
  `.execute(db);
}
