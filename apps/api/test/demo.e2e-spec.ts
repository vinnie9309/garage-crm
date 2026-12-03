import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { DemoService } from '../src/modules/auth/demo.service';
import { api, bearer, createTestApp, ownerQuery, registerShop } from './helpers';

const SHOP_TABLES = [
  'users', 'refresh_tokens', 'customers', 'vehicles', 'suppliers', 'parts', 'work_orders',
  'labor_lines', 'part_lines', 'stock_movements', 'invoice_counters', 'invoices', 'payments',
  'appointments', 'audit_log', 'shop_part_orders',
];

describe('private demo shops', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  async function startDemo() {
    const res = await api(app).post('/api/v1/auth/demo').expect(201);
    const me = await api(app).get('/api/v1/auth/me').set(bearer(res.body.accessToken)).expect(200);
    const [{ shop_id }] = await ownerQuery<{ shop_id: string }>('SELECT shop_id FROM users WHERE id = $1', [me.body.id]);
    return { ...res.body, shopId: shop_id, me: me.body } as { accessToken: string; refreshToken: string; shopId: string; me: { role: string } };
  }

  /** Rows left for the shop across every table, including the shop itself. */
  async function rowsLeft(shopId: string) {
    let total = (await ownerQuery('SELECT 1 FROM shops WHERE id = $1', [shopId])).length;
    for (const table of SHOP_TABLES) {
      const [{ n }] = await ownerQuery<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE shop_id = $1`, [shopId]);
      total += n;
    }
    return total;
  }

  const shopExists = async (shopId: string) => (await ownerQuery('SELECT 1 FROM shops WHERE id = $1', [shopId])).length > 0;

  it('gives each visitor their own shop full of sample data', async () => {
    const a = await startDemo();
    const b = await startDemo();
    expect(a.me.role).toBe('owner');
    expect(a.shopId).not.toBe(b.shopId);

    const customers = await api(app).get('/api/v1/customers').set(bearer(a.accessToken)).expect(200);
    expect(customers.body.items.length).toBeGreaterThan(0);

    // What one visitor changes, the other doesn't see.
    const created = await api(app).post('/api/v1/customers').set(bearer(a.accessToken)).send({ name: 'Само в A' }).expect(201);
    await api(app).get(`/api/v1/customers/${created.body.id}`).set(bearer(b.accessToken)).expect(404);
  });

  it('deletes the whole demo shop on logout, including what the visitor did', async () => {
    const demo = await startDemo();
    await api(app).post('/api/v1/customers').set(bearer(demo.accessToken)).send({ name: 'Нов клиент' }).expect(201);
    expect(await rowsLeft(demo.shopId)).toBeGreaterThan(0);

    await api(app).post('/api/v1/auth/logout').send({ refreshToken: demo.refreshToken }).expect(204);
    expect(await rowsLeft(demo.shopId)).toBe(0);
    await api(app).post('/api/v1/auth/refresh').send({ refreshToken: demo.refreshToken }).expect(401);
  });

  it('keeps a real shop on logout', async () => {
    const shop = await registerShop(app);
    await api(app).post('/api/v1/auth/logout').send({ refreshToken: shop.refreshToken }).expect(204);
    await api(app).post('/api/v1/auth/login').send({ email: shop.email, password: shop.password }).expect(200);
  });

  it('deletes demo shops that went idle or got too old when the next demo starts', async () => {
    const idle = await startDemo();
    const old = await startDemo();
    const active = await startDemo();
    await ownerQuery(`UPDATE refresh_tokens SET created_at = now() - interval '31 minutes' WHERE shop_id = $1`, [idle.shopId]);
    await ownerQuery(`UPDATE shops SET created_at = now() - interval '3 hours' WHERE id = $1`, [old.shopId]);

    await startDemo();
    expect(await shopExists(idle.shopId)).toBe(false);
    expect(await shopExists(old.shopId)).toBe(false);
    expect(await shopExists(active.shopId)).toBe(true);
  });

  it('over the cap, drops the demo shops used least recently, not the oldest', async () => {
    const a = await startDemo();
    const b = await startDemo();
    const c = await startDemo();
    // Every demo shop was last used 20 minutes ago (not idle yet), except a just now and c a minute ago.
    await ownerQuery(`UPDATE refresh_tokens SET created_at = now() - interval '20 minutes' WHERE shop_id IN (SELECT id FROM shops WHERE is_demo)`);
    await ownerQuery(`UPDATE refresh_tokens SET created_at = now() WHERE shop_id = $1`, [a.shopId]);
    await ownerQuery(`UPDATE refresh_tokens SET created_at = now() - interval '1 minute' WHERE shop_id = $1`, [c.shopId]);

    await app.get(DemoService).prune(2);
    expect([await shopExists(a.shopId), await shopExists(b.shopId), await shopExists(c.shopId)]).toEqual([true, false, true]);
    const [{ n }] = await ownerQuery<{ n: number }>('SELECT count(*)::int AS n FROM shops WHERE is_demo');
    expect(n).toBe(2);
  });

  it('runs the cleanup timer only while demo shops exist', async () => {
    const demo = app.get(DemoService);
    await startDemo();
    expect(demo.cleaning).toBe(true);

    await ownerQuery('SELECT purge_demo_shop(id) FROM shops WHERE is_demo');
    await demo.cleanup();
    expect(demo.cleaning).toBe(false);

    await startDemo();
    expect(demo.cleaning).toBe(true);
  });

  it('only lets the app delete demo shops, and only through the narrow functions', async () => {
    const shop = await registerShop(app);
    const [{ shop_id }] = await ownerQuery<{ shop_id: string }>('SELECT shop_id FROM users WHERE email = $1', [shop.email]);

    const client = new Client({ connectionString: inject('appUrl') });
    await client.connect();
    try {
      await expect(client.query('SELECT purge_demo_shop($1)', [shop_id])).rejects.toThrow(/permission denied/);

      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.shop_id', $1, true)`, [shop_id]);
      const { rows } = await client.query<{ deleted: boolean }>('SELECT delete_current_demo_shop() AS deleted');
      await client.query('COMMIT');
      expect(rows[0].deleted).toBe(false);
    } finally {
      await client.end();
    }
    expect(await shopExists(shop_id)).toBe(true);
  });

  it('still refuses to edit the stock ledger outside a demo purge', async () => {
    await expect(ownerQuery('DELETE FROM stock_movements WHERE true')).rejects.toThrow(/append-only/);
  });
});
