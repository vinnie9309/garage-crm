import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addStaff, api, bearer, createTestApp, ownerQuery, registerShop, type RegisteredShop } from './helpers';

/**
 * One shop with a known history (all at 20% VAT):
 * - order 1: 2 h by A at 50.00 + 2 × part X at 10.00 → net 120.00, total 144.00, issued 15 Oct
 * - order 2: 1 h by B at 50.00 + 1 × part Y at 30.00 → net 80.00, total 96.00, issued
 *   31 Oct 22:30 UTC, which is already 1 Nov in Sofia
 * - order 3: 3 h by A, invoiced then voided, so not revenue
 */
describe('reports', () => {
  let app: NestExpressApplication;
  let shop: RegisteredShop;
  let mechanicA: { id: string; accessToken: string };
  let mechanicB: { id: string; accessToken: string };

  const as = (token: string) => ({
    get: (path: string) => api(app).get(`/api/v1${path}`).set(bearer(token)),
    post: (path: string, body: object = {}) => api(app).post(`/api/v1${path}`).set(bearer(token)).send(body),
  });

  beforeAll(async () => {
    app = await createTestApp();
    shop = await registerShop(app, 'Report Garage');
    mechanicA = await addStaff(app, shop, 'mechanic');
    mechanicB = await addStaff(app, shop, 'mechanic');
    const o = as(shop.accessToken);

    const customer = await o.post('/customers', { name: 'Reporter' }).expect(201);
    const vehicle = await o.post('/vehicles', { customerId: customer.body.id, plate: 'PB4000PB', make: 'Seat', model: 'Leon' }).expect(201);
    const part = async (sku: string, priceCents: number) => {
      const p = await o.post('/parts', { sku, name: `Part ${sku}`, costCents: 100, priceCents }).expect(201);
      await o.post(`/parts/${p.body.id}/receive`, { qty: 10 }).expect(201);
      return p.body.id as string;
    };
    const partX = await part('X', 1000);
    const partY = await part('Y', 3000);

    const invoicedOrder = async (mechanicId: string, hours: number, partId?: string, qty = 1) => {
      const wo = (await o.post('/work-orders', { vehicleId: vehicle.body.id, complaint: 'Service' }).expect(201)).body;
      await o.post(`/work-orders/${wo.id}/labor-lines`, { description: 'Work', hours, rateCents: 5000, mechanicId }).expect(201);
      if (partId) await o.post(`/work-orders/${wo.id}/part-lines`, { partId, qty }).expect(201);
      let version = 1;
      for (const to of ['approved', 'in_progress', 'done']) {
        version = (await o.post(`/work-orders/${wo.id}/transition`, { to, version }).expect(200)).body.version;
      }
      const invoice = (await o.post(`/work-orders/${wo.id}/invoice`).expect(201)).body;
      return { workOrderId: wo.id as string, invoiceId: invoice.id as string };
    };

    const one = await invoicedOrder(mechanicA.id, 2, partX, 2);
    const two = await invoicedOrder(mechanicB.id, 1, partY);
    const three = await invoicedOrder(mechanicA.id, 3);
    await o.post(`/invoices/${three.invoiceId}/void`).expect(200);

    // Move the history into the past (as the table owner; RLS and the API don't allow backdating).
    await ownerQuery(`UPDATE invoices SET issued_at = '2026-10-15T09:00:00Z' WHERE id = $1`, [one.invoiceId]);
    await ownerQuery(`UPDATE invoices SET issued_at = '2026-10-31T22:30:00Z' WHERE id = $1`, [two.invoiceId]);
    await ownerQuery(`UPDATE work_orders SET completed_at = '2026-10-15T08:00:00Z' WHERE id = $1`, [one.workOrderId]);
    await ownerQuery(`UPDATE work_orders SET completed_at = '2026-10-31T21:00:00Z' WHERE id = $1`, [two.workOrderId]);

    // Mechanic A's calendar: 4 h inside the range, 3 h that started before it (2 h of them fall
    // inside, since 1 Oct begins at 30 Sep 21:00 UTC in Sofia summer time), and 2 h cancelled.
    const appt = (startsAt: string, endsAt: string) =>
      o.post('/appointments', { vehicleId: vehicle.body.id, mechanicId: mechanicA.id, startsAt, endsAt }).expect(201);
    await appt('2026-10-20T08:00:00Z', '2026-10-20T12:00:00Z');
    await appt('2026-09-30T20:00:00Z', '2026-09-30T23:00:00Z');
    const cancelled = await appt('2026-10-21T08:00:00Z', '2026-10-21T10:00:00Z');
    await api(app).patch(`/api/v1/appointments/${cancelled.body.id}`).set(bearer(shop.accessToken)).send({ status: 'cancelled' }).expect(200);
  });
  afterAll(() => app.close());

  const range = 'from=2026-10-01&to=2026-11-30';

  it('totals revenue by Sofia calendar month, with a running total', async () => {
    const res = await as(shop.accessToken).get(`/reports/revenue?${range}`).expect(200);
    expect(res.body.items).toEqual([
      { month: '2026-10', invoices: 1, netCents: 12000, vatCents: 2400, totalCents: 14400, runningTotalCents: 14400 },
      { month: '2026-11', invoices: 1, netCents: 8000, vatCents: 1600, totalCents: 9600, runningTotalCents: 24000 },
    ]);

    const october = await as(shop.accessToken).get('/reports/revenue?from=2026-10-01&to=2026-10-31').expect(200);
    expect(october.body.items.map((i: { month: string }) => i.month)).toEqual(['2026-10']);
  });

  it('ranks mechanics by labour revenue and leaves out voided invoices', async () => {
    const res = await as(shop.accessToken).get(`/reports/revenue?${range}&groupBy=mechanic`).expect(200);
    expect(res.body.items).toEqual([
      { mechanicId: mechanicA.id, name: 'Test mechanic', hours: 2, laborNetCents: 10000, rank: 1, sharePct: 66.7 },
      { mechanicId: mechanicB.id, name: 'Test mechanic', hours: 1, laborNetCents: 5000, rank: 2, sharePct: 33.3 },
    ]);
  });

  it('compares booked hours with billed hours per mechanic', async () => {
    const res = await as(shop.accessToken).get(`/reports/mechanic-utilisation?${range}`).expect(200);
    const byId = Object.fromEntries(res.body.items.map((i: { mechanicId: string }) => [i.mechanicId, i]));
    expect(byId[mechanicA.id]).toMatchObject({ bookedHours: 6, billedHours: 2, utilisationPct: 33.3 });
    expect(byId[mechanicB.id]).toMatchObject({ bookedHours: 0, billedHours: 1, utilisationPct: null });
  });

  it('lists top parts by revenue with their share', async () => {
    const res = await as(shop.accessToken).get(`/reports/top-parts?${range}`).expect(200);
    expect(res.body.items.map((p: { sku: string; qty: number; revenueCents: number; sharePct: number }) => [p.sku, p.qty, p.revenueCents, p.sharePct])).toEqual([
      ['Y', 1, 3000, 60],
      ['X', 2, 2000, 40],
    ]);
    const top1 = await as(shop.accessToken).get(`/reports/top-parts?${range}&limit=1`).expect(200);
    expect(top1.body.items).toHaveLength(1);
    expect(top1.body.items[0].sharePct).toBe(60); // share of all parts, not just the ones returned
  });

  it('is for owners and advisors, validates the range, and sees only its own shop', async () => {
    await as(mechanicA.accessToken).get(`/reports/revenue?${range}`).expect(403);
    await as(shop.accessToken).get('/reports/revenue?from=2026-11-30&to=2026-10-01').expect(400);
    await as(shop.accessToken).get('/reports/revenue?from=2026-10-01').expect(400);
    await as(shop.accessToken).get(`/reports/revenue?${range}&groupBy=year`).expect(400);

    const other = await registerShop(app, 'Empty Shop');
    const res = await as(other.accessToken).get(`/reports/revenue?${range}`).expect(200);
    expect(res.body.items).toEqual([]);
  });
});
