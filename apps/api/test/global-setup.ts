import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { Migration } from 'kysely/migration';
import { Client } from 'pg';
import type { TestProject } from 'vitest/node';
import { MIGRATIONS_DIR, runMigrations } from '../src/db/migrator';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Owner connection (bypasses RLS): for assertions on raw table contents. */
    ownerUrl: string;
    /** Restricted garage_app connection: what the app uses. */
    appUrl: string;
  }
}

/** One throwaway Postgres 17 for the whole run, migrated like production. */
export default async function setup(project: TestProject) {
  const container = await new PostgreSqlContainer('postgres:17')
    .withDatabase('garage')
    .withUsername('garage')
    .withPassword('garage')
    .start();
  const ownerUrl = container.getConnectionUri();

  // import() here goes through Vitest, which compiles the .ts migrations.
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.ts')).sort();
  const migrations: Record<string, Migration> = {};
  for (const file of files) {
    migrations[path.basename(file, '.ts')] = await import(path.join(MIGRATIONS_DIR, file));
  }
  const { error } = await runMigrations(ownerUrl, 'latest', { getMigrations: async () => migrations });
  if (error) throw error;

  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  await client.query(`ALTER ROLE garage_app WITH LOGIN PASSWORD 'garage_app'`);
  await client.end();

  const appUrl = new URL(ownerUrl);
  appUrl.username = 'garage_app';
  appUrl.password = 'garage_app';

  project.provide('ownerUrl', ownerUrl);
  project.provide('appUrl', appUrl.toString());

  return async () => {
    await container.stop();
  };
}
