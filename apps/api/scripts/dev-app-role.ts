/**
 * Local development and CI only: lets the restricted `garage_app` role log in
 * with the password "garage_app". In production the password is set by hand
 * (see docs/DEPLOY.md), so this refuses to touch anything but a local database.
 */
import { Client } from 'pg';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]', 'postgres'];

async function main() {
  const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set MIGRATION_DATABASE_URL (the owner connection)');
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.includes(host)) throw new Error(`Refusing to set a dev password on non-local host "${host}"`);

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(`ALTER ROLE garage_app WITH LOGIN PASSWORD 'garage_app'`);
    console.log('garage_app can now log in locally (password: garage_app)');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
