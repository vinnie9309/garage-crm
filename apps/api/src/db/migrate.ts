import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Kysely, PostgresDialect } from 'kysely';
import { FileMigrationProvider, Migrator } from 'kysely/migration';
import { Pool } from 'pg';

// Usage: tsx src/db/migrate.ts latest|down
async function main() {
  const direction = process.argv[2];
  if (direction !== 'latest' && direction !== 'down') {
    throw new Error('Usage: migrate.ts latest|down');
  }

  const db = new Kysely<unknown>({
    dialect: new PostgresDialect({
      pool: new Pool({ connectionString: process.env.DATABASE_URL }),
    }),
  });

  const migrator = new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: path.join(__dirname, '../migrations'),
    }),
  });

  const { error, results } =
    direction === 'latest'
      ? await migrator.migrateToLatest()
      : await migrator.migrateDown();

  for (const r of results ?? []) {
    console.log(`${r.status.padEnd(8)} ${r.direction.padEnd(4)} ${r.migrationName}`);
  }
  if (results?.length === 0) console.log('Nothing to do.');

  await db.destroy();
  if (error) throw error;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
