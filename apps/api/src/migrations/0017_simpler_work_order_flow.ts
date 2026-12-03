import { Kysely, sql } from 'kysely';

/**
 * Fewer work order statuses: draft → in_progress → done → invoiced (or cancelled).
 * Approving the offer starts the repair, so `approved` goes; a paused repair stays
 * in progress with the `waiting` flag set, so `waiting` goes too.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE work_orders ADD COLUMN waiting boolean NOT NULL DEFAULT false;
    UPDATE work_orders SET waiting = true WHERE status = 'waiting';
    UPDATE work_orders SET waiting_reason = NULL WHERE NOT waiting;

    ALTER TYPE work_order_status RENAME TO work_order_status_old;
    CREATE TYPE work_order_status AS ENUM ('draft', 'in_progress', 'done', 'invoiced', 'cancelled');
    ALTER TABLE work_orders
      DROP CONSTRAINT work_orders_check,
      ALTER COLUMN status DROP DEFAULT,
      ALTER COLUMN status TYPE work_order_status USING (
        CASE WHEN status::text IN ('approved', 'waiting') THEN 'in_progress' ELSE status::text END
      )::work_order_status,
      ALTER COLUMN status SET DEFAULT 'draft',
      ADD CONSTRAINT work_orders_check CHECK ((status IN ('done', 'invoiced')) = (completed_at IS NOT NULL)),
      ADD CONSTRAINT work_orders_waiting_in_repair CHECK (NOT waiting OR status = 'in_progress'),
      ADD CONSTRAINT work_orders_waiting_reason CHECK (waiting OR waiting_reason IS NULL);
    DROP TYPE work_order_status_old;
  `.execute(db);
}

/** Paused repairs become `waiting` again; the rest of the repairs stay in progress (which were only approved isn't known). */
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TYPE work_order_status RENAME TO work_order_status_old;
    CREATE TYPE work_order_status AS ENUM ('draft', 'approved', 'in_progress', 'waiting', 'done', 'invoiced', 'cancelled');
    ALTER TABLE work_orders
      DROP CONSTRAINT work_orders_check,
      DROP CONSTRAINT work_orders_waiting_in_repair,
      DROP CONSTRAINT work_orders_waiting_reason,
      ALTER COLUMN status DROP DEFAULT,
      ALTER COLUMN status TYPE work_order_status USING (
        CASE WHEN waiting THEN 'waiting' ELSE status::text END
      )::work_order_status,
      ALTER COLUMN status SET DEFAULT 'draft',
      ADD CONSTRAINT work_orders_check CHECK ((status IN ('done', 'invoiced')) = (completed_at IS NOT NULL));
    DROP TYPE work_order_status_old;
    ALTER TABLE work_orders DROP COLUMN waiting;
  `.execute(db);
}
