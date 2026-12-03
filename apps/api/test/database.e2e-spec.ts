import { sql } from 'kysely';
import { Client } from 'pg';
import { describe, expect, inject, it } from 'vitest';
import { createDb } from '../src/db/database';

describe('database connections', () => {
  it('survives the server closing idle connections, and reconnects', async () => {
    // Named, so only this test's connections are closed, not those of tests running alongside.
    const db = createDb(`${inject('appUrl')}?application_name=idle-close-test`);
    const owner = new Client({ connectionString: inject('ownerUrl') });
    try {
      await sql`SELECT 1`.execute(db); // leaves an idle connection in the pool
      await owner.connect();
      await owner.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'idle-close-test'`);
      await new Promise((resolve) => setTimeout(resolve, 100)); // let the pool see it close

      const { rows } = await sql<{ ok: number }>`SELECT 1 AS ok`.execute(db);
      expect(rows).toEqual([{ ok: 1 }]);
    } finally {
      await owner.end();
      await db.destroy();
    }
  });
});
