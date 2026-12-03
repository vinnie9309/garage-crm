import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, createTestApp, registerShop, type RegisteredShop } from './helpers';

/** Sorted lists, read two rows at a time so every sort is checked across page breaks. */
describe('sorted lists', () => {
  let app: NestExpressApplication;
  let shop: RegisteredShop;

  beforeAll(async () => {
    app = await createTestApp();
    shop = await registerShop(app, 'Sorting garage');
  });
  afterAll(() => app.close());

  const post = (path: string, body: object) => api(app).post(`/api/v1${path}`).set(bearer(shop.accessToken)).send(body).expect(201);

  /** Every page of `path` with this sort, flattened, two rows per page. */
  async function all<T>(path: string, sort: string, dir: 'asc' | 'desc', pick: (row: Record<string, unknown>) => T) {
    const rows: T[] = [];
    let cursor: string | null = null;
    do {
      const query: string = `?limit=2&sort=${sort}&dir=${dir}${cursor ? `&cursor=${cursor}` : ''}`;
      const res = await api(app).get(`/api/v1${path}${query}`).set(bearer(shop.accessToken)).expect(200);
      rows.push(...(res.body.items as Record<string, unknown>[]).map(pick));
      cursor = res.body.nextCursor;
    } while (cursor);
    return rows;
  }

  it('sorts customers by name as in Bulgarian (Cyrillic first, ignoring case)', async () => {
    for (const name of ['bora', 'Anna', 'Цветан', 'Boris', 'ana']) await post('/customers', { name });
    const name = (r: Record<string, unknown>) => r.name;
    expect(await all('/customers', 'name', 'asc', name)).toEqual(['Цветан', 'ana', 'Anna', 'bora', 'Boris']);
    expect(await all('/customers', 'name', 'desc', name)).toEqual(['Boris', 'bora', 'Anna', 'ana', 'Цветан']);
  });

  it('sorts parts by price', async () => {
    for (const [sku, priceCents] of [['P-1', 900], ['P-2', 15000], ['P-3', 4500]]) {
      await post('/parts', { sku, name: sku, costCents: 100, priceCents });
    }
    expect(await all('/parts', 'price', 'desc', (r) => r.priceCents)).toEqual([15000, 4500, 900]);
  });

  it('sorts invoices by what is owed, by total and by date', async () => {
    const customer = (await post('/customers', { name: 'Payer' })).body.id;
    const vehicleId = (await post('/vehicles', { customerId: customer, plate: 'CB5000BB', make: 'VW', model: 'Golf' })).body.id;
    /** An issued invoice for `hours` of labour at 100.00 an hour (plus 20% VAT). */
    async function invoice(hours: number) {
      const order = (await post('/work-orders', { vehicleId, complaint: 'Service' })).body;
      await post(`/work-orders/${order.id}/labor-lines`, { description: 'Work', hours, rateCents: 10000 });
      let version = order.version as number;
      for (const to of ['approved', 'in_progress', 'done']) {
        const res = await api(app).post(`/api/v1/work-orders/${order.id}/transition`).set(bearer(shop.accessToken)).send({ to, version }).expect(200);
        version = res.body.version;
      }
      return (await post(`/work-orders/${order.id}/invoice`, {})).body.id as string;
    }
    const small = await invoice(1); // owes 120.00
    const large = await invoice(3); // owes 360.00, then is paid
    const voided = await invoice(2); // voided: owes nothing
    await post(`/invoices/${large}/payments`, { amountCents: 36000, method: 'cash' });
    await api(app).post(`/api/v1/invoices/${voided}/void`).set(bearer(shop.accessToken)).expect(200);

    const owed = await all('/invoices', 'owed', 'desc', (r) => [r.id, r.balanceCents]);
    expect(owed).toEqual([[small, 12000], expect.anything(), expect.anything()]);
    expect(await all('/invoices', 'total', 'asc', (r) => r.totalCents)).toEqual([12000, 24000, 36000]);
    expect(await all('/invoices', 'issued', 'asc', (r) => r.id)).toEqual([small, large, voided]);
  });

  it('refuses unknown sort keys', async () => {
    await api(app).get('/api/v1/customers?sort=email').set(bearer(shop.accessToken)).expect(400);
    await api(app).get('/api/v1/parts?dir=sideways').set(bearer(shop.accessToken)).expect(400);
  });
});
