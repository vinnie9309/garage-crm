import { Kysely, sql } from 'kysely';

// The table only. The trigger that fills it comes with the per-request
// tenant/user context in Phase 2.
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE audit_log (
      id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      shop_id    uuid NOT NULL REFERENCES shops (id),
      user_id    uuid,
      table_name text NOT NULL,
      row_id     uuid NOT NULL,
      action     text NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
      diff       jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX audit_log_row_idx ON audit_log (shop_id, table_name, row_id);
    CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
      FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE audit_log;`.execute(db);
}
