import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Kysely, PostgresDialect } from 'kysely';
import { FileMigrationProvider, type MigrationProvider, Migrator } from 'kysely/migration';
import { Pool } from 'pg';

export const MIGRATIONS_DIR = path.join(__dirname, '../migrations');

/**
 * Applies all pending migrations ('latest') or rolls back the last one ('down').
 * Tests pass their own provider so migrations load through Vitest's TypeScript loader.
 */
export async function runMigrations(
  connectionString: string | undefined,
  direction: 'latest' | 'down',
  provider: MigrationProvider = new FileMigrationProvider({ fs, path, migrationFolder: MIGRATIONS_DIR }),
) {
  const db = new Kysely<unknown>({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }),
  });
  const migrator = new Migrator({ db, provider });
  try {
    return direction === 'latest' ? await migrator.migrateToLatest() : await migrator.migrateDown();
  } finally {
    await db.destroy();
  }
}
