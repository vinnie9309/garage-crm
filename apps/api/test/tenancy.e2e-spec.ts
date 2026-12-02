import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { api, bearer, createTestApp, PASSWORD, registerShop, type RegisteredShop, uniqueEmail } from './helpers';

describe('tenant isolation', () => {
  let app: NestExpressApplication;
  let shopA: RegisteredShop;
  let shopB: RegisteredShop;
  let mechanicA: { id: string };

  beforeAll(async () => {
    app = await createTestApp();
    shopA = await registerShop(app, 'Shop A');
    shopB = await registerShop(app, 'Shop B');
    const res = await api(app)
      .post('/api/v1/users')
      .set(bearer(shopA.accessToken))
      .send({ email: uniqueEmail('mech'), fullName: 'Mechanic A', role: 'mechanic', password: PASSWORD })
      .expect(201);
    mechanicA = res.body;
  });
  afterAll(() => app.close());

  it('each shop lists only its own users', async () => {
    const a = await api(app).get('/api/v1/users').set(bearer(shopA.accessToken)).expect(200);
    const b = await api(app).get('/api/v1/users').set(bearer(shopB.accessToken)).expect(200);
    expect(a.body.map((u: { id: string }) => u.id).sort()).toEqual([shopA.userId, mechanicA.id].sort());
    expect(b.body.map((u: { id: string }) => u.id)).toEqual([shopB.userId]);
  });

  it("can't change another shop's user even with its exact id", async () => {
    await api(app)
      .patch(`/api/v1/users/${mechanicA.id}`)
      .set(bearer(shopB.accessToken))
      .send({ fullName: 'Hijacked' })
      .expect(404);

    const a = await api(app).get('/api/v1/users').set(bearer(shopA.accessToken)).expect(200);
    expect(a.body.find((u: { id: string }) => u.id === mechanicA.id).fullName).toBe('Mechanic A');
  });

  describe('in the database itself (as the app role)', () => {
    let client: Client;
    beforeAll(async () => {
      client = new Client({ connectionString: inject('appUrl') });
      await client.connect();
    });
    afterAll(() => client.end());

    it('sees no rows at all when no shop is set (fails closed)', async () => {
      const { rows } = await client.query('SELECT count(*)::int AS n FROM users');
      expect(rows[0].n).toBe(0);
    });

    it("rejects writing a row into another shop", async () => {
      const shopBId = (
        await client.query<{ shop_id: string }>('SELECT shop_id FROM auth_find_user_by_email($1)', [shopB.email])
      ).rows[0].shop_id;
      const shopAId = (
        await client.query<{ shop_id: string }>('SELECT shop_id FROM auth_find_user_by_email($1)', [shopA.email])
      ).rows[0].shop_id;

      await client.query('BEGIN');
      try {
        await client.query(`SELECT set_config('app.shop_id', $1, true)`, [shopAId]);
        await expect(client.query(`INSERT INTO customers (shop_id, name) VALUES ($1, 'Smuggled')`, [shopBId])).rejects.toThrow(
          /row-level security/,
        );
      } finally {
        await client.query('ROLLBACK');
      }
    });
  });

  it('refuses to start when connected as a role that bypasses row-level security', async () => {
    await expect(createTestApp({ DATABASE_URL: inject('ownerUrl') })).rejects.toThrow(/bypasses row-level security/);
  });
});
