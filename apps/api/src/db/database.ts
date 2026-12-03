import { Logger } from '@nestjs/common';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import type { DB } from './types';

export const KYSELY = Symbol('KYSELY');

const logger = new Logger('Database');

export function createDb(connectionString = process.env.DATABASE_URL): Kysely<DB> {
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  const pool = new Pool({ connectionString });
  // The server can close an idle connection (a restart, Neon scaling down).
  // The pool then drops it and opens a new one when needed, but it also emits
  // 'error', and unhandled, that error would exit the whole API.
  pool.on('error', (err) => logger.warn(`Idle database connection closed: ${err.message}`));
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}

/**
 * Refuses to run the app as a role that row-level security doesn't apply to
 * (superuser, BYPASSRLS, or the owner of the tables). Without this, pointing
 * DATABASE_URL at the owner connection would silently disable tenant isolation.
 */
export async function assertRowLevelSecurityApplies(db: Kysely<DB>) {
  const { rows } = await sql<{ bypasses: boolean }>`
    SELECT r.rolsuper OR r.rolbypassrls OR EXISTS (
      SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user
    ) AS bypasses
    FROM pg_roles r WHERE r.rolname = current_user
  `.execute(db);
  if (rows[0]?.bypasses) {
    throw new Error(
      'DATABASE_URL connects as a role that bypasses row-level security. ' +
        'Use the restricted app role (garage_app); see docs/DEPLOY.md.',
    );
  }
}
