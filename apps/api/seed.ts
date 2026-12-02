/**
 * Wipes the database and fills it with two sample shops and a year of history
 * (in Bulgarian; see src/demo/sample-data.ts). Every user's password is
 * DEMO_PASSWORD; emails look like owner@lozenets.test.
 *
 * Local development only. The live site's "Try the demo" button creates its
 * own private demo shop per visitor and needs no seed.
 */
import { hash } from '@node-rs/argon2';
import { sql } from 'kysely';
import { createDb } from './src/db/database';
import { emptyRows, generateShop, insertRows, Random, TABLES } from './src/demo/sample-data';

const DEMO_PASSWORD = 'password123';

const SHOPS = [
  { name: 'Автосервиз Лозенец', emailDomain: 'lozenets.test' },
  { name: 'Гараж Младост', emailDomain: 'mladost.test' },
];

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database');

  const rnd = Random.seeded(42);
  const now = Date.now();
  const passwordHash = await hash(DEMO_PASSWORD);
  const rows = emptyRows();
  for (const shop of SHOPS) {
    generateShop(rows, { ...shop, passwordHash, counts: { customers: 100, vehicles: 150, workOrders: 500 }, historyDays: 365 }, rnd, now);
  }

  // The seed truncates and bulk-loads every table, so it runs as the owner role.
  const db = createDb(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL);
  try {
    await db.transaction().execute(async (trx) => {
      await sql`TRUNCATE shops RESTART IDENTITY CASCADE`.execute(trx);
      await insertRows(trx, rows);
    });

    for (const table of TABLES) {
      const { n } = await db.selectFrom(table).select(db.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
      console.log(`${table.padEnd(18)} ${n}`);
    }
    const { rows: [check] } = await sql<{ mismatches: string }>`
      SELECT count(*) AS mismatches FROM parts p
      WHERE p.qty_on_hand <> (SELECT coalesce(sum(m.qty_delta), 0) FROM stock_movements m WHERE m.part_id = p.id)
    `.execute(db);
    console.log(`\nStock ledger mismatches: ${check.mismatches}`);
    console.log(`Log in as owner@${SHOPS[0].emailDomain} / ${DEMO_PASSWORD}`);
  } finally {
    await db.destroy();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
