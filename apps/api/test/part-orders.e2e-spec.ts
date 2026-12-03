import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addStaff, api, bearer, createTestApp, registerShop, type RegisteredShop } from './helpers';

describe('part orders', () => {
  let app: NestExpressApplication;
  let shop: RegisteredShop;
  let vehicleId: string;

  beforeAll(async () => {
    app = await createTestApp();
    shop = await registerShop(app, 'Parts Shop');
    const customer = await as(shop.accessToken).post('/customers', { name: 'Customer' }).expect(201);
    const vehicle = await as(shop.accessToken).post('/vehicles', { customerId: customer.body.id, plate: 'PB1234AA', make: 'Skoda' }).expect(201);
    vehicleId = vehicle.body.id;
  });
  afterAll(() => app.close());

  const as = (token: string) => ({
    get: (path: string) => api(app).get(`/api/v1${path}`).set(bearer(token)),
    post: (path: string, body: object = {}) => api(app).post(`/api/v1${path}`).set(bearer(token)).send(body),
    patch: (path: string, body: object) => api(app).patch(`/api/v1${path}`).set(bearer(token)).send(body),
  });
  const o = () => as(shop.accessToken);

  async function newOrder() {
    return (await o().post('/work-orders', { vehicleId }).expect(201)).body as { id: string; number: number; version: number };
  }
  async function moveTo(id: string, ...actions: string[]) {
    let version = (await o().get(`/work-orders/${id}`).expect(200)).body.version;
    for (const action of actions) version = (await o().post(`/work-orders/${id}/actions`, { action, version }).expect(200)).body.version;
  }
  const idsIn = async (status: string) =>
    (await o().get(`/part-orders?status=${status}`).expect(200)).body.map((l: { id: string }) => l.id) as string[];

  it('takes a typed-in part with its own price, which never touches stock', async () => {
    const order = await newOrder();
    const line = await o().post(`/work-orders/${order.id}/part-lines`, { name: 'Timing belt', sku: 'CT1028', qty: 1, unitPriceCents: 3800 }).expect(201);
    expect(line.body).toMatchObject({ partId: null, name: 'Timing belt', sku: 'CT1028', unitPriceCents: 3800, orderStatus: 'needed', supplierName: null });
    await o().post(`/work-orders/${order.id}/part-lines`, { name: 'Coolant', qty: 2, unitPriceCents: 900 }).expect(201);

    // Finishing doesn't wait for stock, and the invoice names the parts.
    await moveTo(order.id, 'approve', 'finish');
    const invoice = await o().post(`/work-orders/${order.id}/invoice`).expect(201);
    expect(invoice.body.lines.map((l: { description: string }) => l.description)).toEqual(['Timing belt (CT1028)', 'Coolant']);
    expect(invoice.body.subtotalCents).toBe(3800 + 2 * 900);

    // A day either side, so the Sofia date is covered whatever the time zone.
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const top = await o().get(`/reports/top-parts?from=${day(-1)}&to=${day(1)}`).expect(200);
    expect(top.body.items).toContainEqual(expect.objectContaining({ partId: null, sku: 'CT1028', name: 'Timing belt', qty: 1, revenueCents: 3800 }));
  });

  it('refuses a line that is both a catalogue part and a typed-in one', async () => {
    const order = await newOrder();
    await o().post(`/work-orders/${order.id}/part-lines`, { partId: order.id, name: 'x', qty: 1, unitPriceCents: 1 }).expect(400);
    await o().post(`/work-orders/${order.id}/part-lines`, { name: 'No price', qty: 1 }).expect(400);
  });

  it('lists parts to order once the customer approves, then follows them until they arrive', async () => {
    const order = await newOrder();
    const line = (await o().post(`/work-orders/${order.id}/part-lines`, { name: 'Brake pads', qty: 1, unitPriceCents: 4200 }).expect(201)).body;
    expect(await idsIn('needed')).not.toContain(line.id); // still an offer

    await moveTo(order.id, 'approve');
    expect(await idsIn('needed')).toContain(line.id);

    const ordered = await o()
      .patch(`/work-orders/${order.id}/part-lines/${line.id}`, { orderStatus: 'ordered', supplierName: 'Auto Parts North', expectedOn: '2026-12-05' })
      .expect(200);
    expect(ordered.body).toMatchObject({ orderStatus: 'ordered', supplierName: 'Auto Parts North', expectedOn: '2026-12-05' });

    const onTheWay = (await o().get('/part-orders?status=ordered').expect(200)).body.find((l: { id: string }) => l.id === line.id);
    expect(onTheWay).toMatchObject({
      name: 'Brake pads',
      workOrder: { id: order.id, number: order.number },
      vehicle: { plate: 'PB1234AA', make: 'Skoda', model: null },
    });
    expect(await idsIn('needed')).not.toContain(line.id);

    // The same supplier typed differently is the same supplier.
    const other = (await o().post(`/work-orders/${order.id}/part-lines`, { name: 'Discs', qty: 2, unitPriceCents: 5000 }).expect(201)).body;
    await o().patch(`/work-orders/${order.id}/part-lines/${other.id}`, { orderStatus: 'ordered', supplierName: ' auto parts NORTH ' }).expect(200);
    const suppliers = (await o().get('/suppliers').expect(200)).body as { name: string }[];
    expect(suppliers.map((s) => s.name)).toEqual(['Auto Parts North']);

    await o().patch(`/work-orders/${order.id}/part-lines/${line.id}`, { orderStatus: 'received' }).expect(200);
    expect([...(await idsIn('needed')), ...(await idsIn('ordered'))]).not.toContain(line.id);
    const back = await o().patch(`/work-orders/${order.id}/part-lines/${line.id}`, { orderStatus: 'ordered' }).expect(409);
    expect(back.body.code).toBe('PART_RECEIVED');
  });

  it('marks a catalogue part as received when stock covers it, and books an ordered one into stock on arrival', async () => {
    await o().patch('/shop', { keepsStock: true }).expect(200);
    const make = async (sku: string, stock: number) => {
      const part = await o().post('/parts', { sku, name: sku, costCents: 1000, priceCents: 2000 }).expect(201);
      if (stock) await o().post(`/parts/${part.body.id}/receive`, { qty: stock }).expect(201);
      return part.body.id as string;
    };
    const onShelf = await make('FILTER-1', 5);
    const missing = await make('SENSOR-1', 0);
    const order = await newOrder();
    const shelfLine = await o().post(`/work-orders/${order.id}/part-lines`, { partId: onShelf, qty: 1 }).expect(201);
    const missingLine = await o().post(`/work-orders/${order.id}/part-lines`, { partId: missing, qty: 2 }).expect(201);
    expect(shelfLine.body).toMatchObject({ orderStatus: 'received', name: 'FILTER-1', sku: 'FILTER-1' });
    expect(missingLine.body.orderStatus).toBe('needed');

    await moveTo(order.id, 'approve');
    await o().patch(`/work-orders/${order.id}/part-lines/${missingLine.body.id}`, { orderStatus: 'received' }).expect(200);
    expect((await o().get(`/parts/${missing}`).expect(200)).body.qtyOnHand).toBe(2);

    await moveTo(order.id, 'finish');
    expect((await o().get(`/parts/${missing}`).expect(200)).body.qtyOnHand).toBe(0);
  });

  it('adds a part to a car as already ordered', async () => {
    const order = await newOrder();
    await moveTo(order.id, 'approve');
    const line = await o()
      .post(`/work-orders/${order.id}/part-lines`, {
        name: 'Wiper blades', qty: 2, unitPriceCents: 1500, orderStatus: 'ordered', supplierName: 'Wipers Ltd', expectedOn: '2026-12-03',
      })
      .expect(201);
    expect(line.body).toMatchObject({ orderStatus: 'ordered', supplierName: 'Wipers Ltd', expectedOn: '2026-12-03' });
    expect(await idsIn('ordered')).toContain(line.body.id);
  });

  it('orders parts for the shop itself, then receives or takes them back', async () => {
    const oil = await o().post('/part-orders', { name: 'Engine oil 5W-30, 20 l', qty: 2, supplierName: 'Oil Depot', expectedOn: '2026-12-01' }).expect(201);
    expect(oil.body).toMatchObject({ orderStatus: 'ordered', supplierName: 'Oil Depot', workOrder: null, vehicle: null, partId: null });

    // Listed with the cars' parts, earliest expected first.
    const ordered = (await o().get('/part-orders?status=ordered').expect(200)).body as { id: string; expectedOn: string | null }[];
    expect(ordered[0].id).toBe(oil.body.id);
    expect(await idsIn('needed')).not.toContain(oil.body.id);

    await o().patch(`/part-orders/${oil.body.id}`, { status: 'received' }).expect(200);
    expect(await idsIn('ordered')).not.toContain(oil.body.id);
    expect((await o().patch(`/part-orders/${oil.body.id}`, { status: 'received' }).expect(409)).body.code).toBe('PART_RECEIVED');
    await api(app).delete(`/api/v1/part-orders/${oil.body.id}`).set(bearer(shop.accessToken)).expect(409);

    const mistake = await o().post('/part-orders', { name: 'Brake fluid', qty: 1 }).expect(201);
    await api(app).delete(`/api/v1/part-orders/${mistake.body.id}`).set(bearer(shop.accessToken)).expect(204);
    expect(await idsIn('ordered')).not.toContain(mistake.body.id);

    await o().post('/part-orders', { qty: 1 }).expect(400);
    await o().post('/part-orders', { name: 'Filter', qty: 1, unitPriceCents: 100 }).expect(400);
  });

  it('is for the front desk, and only shows a shop its own parts', async () => {
    const mechanic = await addStaff(app, shop, 'mechanic');
    await as(mechanic.accessToken).get('/part-orders?status=needed').expect(403);
    await as(mechanic.accessToken).get('/suppliers').expect(403);
    await as(mechanic.accessToken).post('/part-orders', { name: 'Oil', qty: 1 }).expect(403);
    const ours = await o().post('/part-orders', { name: 'Coolant, 5 l', qty: 1 }).expect(201);

    const other = await registerShop(app, 'Other Shop');
    expect((await as(other.accessToken).get('/part-orders?status=ordered').expect(200)).body).toEqual([]);
    expect((await as(other.accessToken).get('/suppliers').expect(200)).body).toEqual([]);
    await as(other.accessToken).patch(`/part-orders/${ours.body.id}`, { status: 'received' }).expect(404);
  });
});
