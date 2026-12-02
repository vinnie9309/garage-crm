import { runMigrations } from './migrator';

// Usage: node dist/db/migrate.js latest|down
async function main() {
  const direction = process.argv[2];
  if (direction !== 'latest' && direction !== 'down') {
    throw new Error('Usage: migrate.ts latest|down');
  }

  // Migrations run as the table owner. Hosted Postgres often has a pooled URL
  // for the app and a direct one for schema changes; this is the direct one.
  const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  const { error, results } = await runMigrations(connectionString, direction);

  for (const r of results ?? []) {
    console.log(`${r.status.padEnd(8)} ${r.direction.padEnd(4)} ${r.migrationName}`);
  }
  if (results?.length === 0) console.log('Nothing to do.');
  if (error) throw error;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
