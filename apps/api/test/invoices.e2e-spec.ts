import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addStaff, api, bearer, createTestApp, ownerQuery, registerShop, type RegisteredShop } from './helpers';

describe('invoices and payments', () => {
  let app: NestExpressApplication;
  let shop: RegisteredShop;

  beforeAll(async () => {
    app = await createTestApp();
    shop = await registerShop(app, 'Billing Garage');
  });
  afterAll(() => app.close());

  const as = (token: string) => ({
    get: (path: string) => api(app).get(`/api/v1${path}`).set(bearer(token)),
    post: (path: string, body: object = {}) => api(app).post(`/api/v1${path}`).set(bearer(token)).send(body),
  });

  /**
   * A finished work order in `s`: 1.5 h labour at 60.00 and 2 × 45.50 of a part,
   * all at 20% VAT. Net 90.00 + 91.00 = 181.00, VAT 18.00 + 18.20 = 36.20, total 217.20.
   */
  async function finishedOrder(s: RegisteredShop = shop) {
    const o = as(s.accessToken);
    const customer = await o.post('/customers', { name: 'Billable Customer', vatNumber: 'BG123456789' }).expect(201);
    const plate = `CA${Math.floor(1000 + Math.random() * 9000)}${String.fromCharCode(65 + Math.floor(Math.random() * 26))}B`;
    const vehicle = await o.post('/vehicles', { customerId: customer.body.id, plate, make: 'Audi', model: 'A4' }).expect(201);
    const part = await o.post('/parts', { sku: `SKU-${plate}`, name: 'Spark plug', costCents: 3000, priceCents: 4550 }).expect(201);
    await o.post(`/parts/${part.body.id}/receive`, { qty: 10 }).expect(201);

    const order = await o.post('/work-orders', { vehicleId: vehicle.body.id, complaint: 'Misfire' }).expect(201);
    const id = order.body.id as string;
    await o.post(`/work-orders/${id}/labor-lines`, { description: 'Replace plugs', hours: 1.5, rateCents: 6000 }).expect(201);
    await o.post(`/work-orders/${id}/part-lines`, { partId: part.body.id, qty: 2 }).expect(201);
    let version = 1;
    for (const to of ['approved', 'in_progress', 'done']) {
      version = (await o.post(`/work-orders/${id}/transition`, { to, version }).expect(200)).body.version;
    }
    return id;
  }

  it('bills a finished order with per-line VAT and marks the order invoiced', async () => {
    const workOrderId = await finishedOrder();
    const res = await as(shop.accessToken).post(`/work-orders/${workOrderId}/invoice`).expect(201);
    expect(res.body).toMatchObject({
      status: 'issued',
      workOrderId,
      subtotalCents: 18100,
      vatCents: 3620,
      totalCents: 21720,
      paidCents: 0,
      balanceCents: 21720,
      buyer: { name: 'Billable Customer', vatNumber: 'BG123456789' },
      seller: { name: 'Billing Garage' },
      vehicle: { make: 'Audi' },
    });
    expect(res.body.lines).toEqual([
      expect.objectContaining({ kind: 'labor', qty: 1.5, unitPriceCents: 6000, netCents: 9000, vatCents: 1800 }),
      expect.objectContaining({ kind: 'part', qty: 2, unitPriceCents: 4550, netCents: 9100, vatCents: 1820 }),
    ]);

    const order = await as(shop.accessToken).get(`/work-orders/${workOrderId}`).expect(200);
    expect(order.body.status).toBe('invoiced');
    const again = await as(shop.accessToken).post(`/work-orders/${workOrderId}/invoice`).expect(409);
    expect(again.body.code).toBe('INVALID_TRANSITION');
  });

  it('only bills finished orders that have lines', async () => {
    const o = as(shop.accessToken);
    const customer = await o.post('/customers', { name: 'Early' }).expect(201);
    const vehicle = await o.post('/vehicles', { customerId: customer.body.id, plate: 'EARLY01', make: 'Fiat', model: 'Punto' }).expect(201);
    const order = await o.post('/work-orders', { vehicleId: vehicle.body.id, complaint: 'Check' }).expect(201);
    const notDone = await o.post(`/work-orders/${order.body.id}/invoice`).expect(409);
    expect(notDone.body.code).toBe('INVALID_TRANSITION');

    let version = 1;
    for (const to of ['approved', 'in_progress', 'done']) {
      version = (await o.post(`/work-orders/${order.body.id}/transition`, { to, version }).expect(200)).body.version;
    }
    const empty = await o.post(`/work-orders/${order.body.id}/invoice`).expect(409);
    expect(empty.body.code).toBe('NOTHING_TO_INVOICE');
  });

  it('numbers concurrent invoices 1..n with no gaps or duplicates', async () => {
    const s = await registerShop(app, 'Rush Hour');
    const orders = [];
    for (let i = 0; i < 8; i++) orders.push(await finishedOrder(s));

    const results = await Promise.all(orders.map((id) => as(s.accessToken).post(`/work-orders/${id}/invoice`)));
    expect(results.map((r) => r.status)).toEqual(Array(8).fill(201));
    expect(results.map((r) => r.body.number).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('keeps numbers consecutive when an invoice request is rejected', async () => {
    const s = await registerShop(app, 'No Gaps');
    const first = await as(s.accessToken).post(`/work-orders/${await finishedOrder(s)}/invoice`).expect(201);
    const issued = await finishedOrder(s);
    await as(s.accessToken).post(`/work-orders/${issued}/invoice`).expect(201);
    await as(s.accessToken).post(`/work-orders/${issued}/invoice`).expect(409); // rejected: already invoiced
    const third = await as(s.accessToken).post(`/work-orders/${await finishedOrder(s)}/invoice`).expect(201);
    expect([first.body.number, third.body.number]).toEqual([1, 3]);
  });

  it('takes part payments, rejects overpayment, and marks the invoice paid when settled', async () => {
    const invoice = (await as(shop.accessToken).post(`/work-orders/${await finishedOrder()}/invoice`).expect(201)).body;
    const pay = (body: object) => as(shop.accessToken).post(`/invoices/${invoice.id}/payments`, body);

    const partly = await pay({ amountCents: 10000, method: 'cash' }).expect(201);
    expect(partly.body).toMatchObject({ status: 'issued', paidCents: 10000, balanceCents: 11720 });

    const over = await pay({ amountCents: 11721, method: 'card' }).expect(409);
    expect(over.body).toMatchObject({ code: 'OVERPAYMENT', details: { balanceCents: 11720 } });

    const settled = await pay({ amountCents: 11720, method: 'card', paidAt: '2026-11-30T10:00:00Z' }).expect(201);
    expect(settled.body).toMatchObject({ status: 'paid', paidCents: 21720, balanceCents: 0 });
    expect(settled.body.payments.map((p: { method: string }) => p.method)).toEqual(['card', 'cash']);

    const closed = await pay({ amountCents: 1, method: 'cash' }).expect(409);
    expect(closed.body.code).toBe('INVOICE_CLOSED');
    await pay({ amountCents: 1, method: 'cash', paidAt: '2999-01-01T00:00:00Z' }).expect(400);
  });

  it('never accepts more than the total, even when payments arrive at the same moment', async () => {
    const invoice = (await as(shop.accessToken).post(`/work-orders/${await finishedOrder()}/invoice`).expect(201)).body;
    const results = await Promise.all(
      Array.from({ length: 3 }, () => as(shop.accessToken).post(`/invoices/${invoice.id}/payments`, { amountCents: 15000, method: 'card' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const final = await as(shop.accessToken).get(`/invoices/${invoice.id}`).expect(200);
    expect(final.body.paidCents).toBe(15000);
  });

  it('voids an unpaid invoice, keeps its number, and allows reissuing', async () => {
    const s = await registerShop(app, 'Void Garage');
    const workOrderId = await finishedOrder(s);
    const first = (await as(s.accessToken).post(`/work-orders/${workOrderId}/invoice`).expect(201)).body;

    const voided = await as(s.accessToken).post(`/invoices/${first.id}/void`).expect(200);
    expect(voided.body).toMatchObject({ status: 'void', number: 1, balanceCents: 0 });
    expect((await as(s.accessToken).get(`/work-orders/${workOrderId}`).expect(200)).body.status).toBe('done');
    await as(s.accessToken).post(`/invoices/${first.id}/void`).expect(409);

    const reissued = (await as(s.accessToken).post(`/work-orders/${workOrderId}/invoice`).expect(201)).body;
    expect(reissued.number).toBe(2);
    await as(s.accessToken).post(`/invoices/${reissued.id}/payments`, { amountCents: 100, method: 'cash' }).expect(201);
    const paid = await as(s.accessToken).post(`/invoices/${reissued.id}/void`).expect(409);
    expect(paid.body.code).toBe('HAS_PAYMENTS');

    const all = await as(s.accessToken).get('/invoices').expect(200);
    expect(all.body.items.map((i: { number: number; status: string }) => [i.number, i.status])).toEqual([
      [2, 'issued'],
      [1, 'void'],
    ]);
    const live = await as(s.accessToken).get('/invoices?status=void').expect(200);
    expect(live.body.items.map((i: { number: number }) => i.number)).toEqual([1]);
  });

  it('hides invoices from mechanics and from other shops', async () => {
    const invoice = (await as(shop.accessToken).post(`/work-orders/${await finishedOrder()}/invoice`).expect(201)).body;
    const mechanic = await addStaff(app, shop, 'mechanic');
    await as(mechanic.accessToken).get('/invoices').expect(403);
    await as(mechanic.accessToken).get(`/invoices/${invoice.id}`).expect(403);

    const other = await registerShop(app, 'Other Shop');
    await as(other.accessToken).get(`/invoices/${invoice.id}`).expect(404);
    await as(other.accessToken).post(`/invoices/${invoice.id}/payments`, { amountCents: 1, method: 'cash' }).expect(404);
    await as(other.accessToken).post(`/work-orders/${invoice.workOrderId}/invoice`).expect(404);
  });

  it('stores totals that add up for every invoice', async () => {
    const bad = await ownerQuery(
      `SELECT i.id FROM invoices i
       LEFT JOIN (SELECT invoice_id, SUM(amount_cents) AS paid FROM payments GROUP BY invoice_id) p ON p.invoice_id = i.id
       WHERE i.total_cents <> i.subtotal_cents + i.vat_cents
          OR COALESCE(p.paid, 0) > i.total_cents
          OR (i.status = 'paid') <> (COALESCE(p.paid, 0) = i.total_cents AND i.status <> 'void')`,
    );
    expect(bad).toEqual([]);
  });
});
