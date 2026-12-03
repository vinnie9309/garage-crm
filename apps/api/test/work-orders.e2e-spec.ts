import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addStaff, api, bearer, createTestApp, ownerQuery, registerShop, type RegisteredShop } from './helpers';

describe('work orders', () => {
  let app: NestExpressApplication;
  let shop: RegisteredShop;
  let vehicleId: string;

  beforeAll(async () => {
    app = await createTestApp();
    shop = await registerShop(app, 'Workshop');
    vehicleId = await newVehicle(shop, 'CA1000AA');
    await as(shop.accessToken).patch('/shop', { keepsStock: true }).expect(200);
  });
  afterAll(() => app.close());

  const as = (token: string) => ({
    get: (path: string) => api(app).get(`/api/v1${path}`).set(bearer(token)),
    post: (path: string, body: object = {}) => api(app).post(`/api/v1${path}`).set(bearer(token)).send(body),
    patch: (path: string, body: object) => api(app).patch(`/api/v1${path}`).set(bearer(token)).send(body),
    delete: (path: string) => api(app).delete(`/api/v1${path}`).set(bearer(token)),
  });

  async function newVehicle(s: RegisteredShop, plate: string) {
    const customer = await as(s.accessToken).post('/customers', { name: `Customer ${plate}` }).expect(201);
    const vehicle = await as(s.accessToken)
      .post('/vehicles', { customerId: customer.body.id, plate, make: 'Toyota', model: 'Corolla' })
      .expect(201);
    return vehicle.body.id as string;
  }

  async function newPart(s: RegisteredShop, sku: string, stock: number, priceCents = 2000) {
    const part = await as(s.accessToken).post('/parts', { sku, name: sku, costCents: 1000, priceCents }).expect(201);
    if (stock > 0) await as(s.accessToken).post(`/parts/${part.body.id}/receive`, { qty: stock }).expect(201);
    return part.body.id as string;
  }

  async function newOrder(s: RegisteredShop = shop, vehicle = vehicleId) {
    const res = await as(s.accessToken).post('/work-orders', { vehicleId: vehicle, complaint: 'Noise from the front' }).expect(201);
    return res.body as { id: string; number: number; version: number; status: string };
  }

  /** Takes the given actions on an order in turn, returning its final version. */
  async function moveTo(token: string, id: string, version: number, ...actions: string[]) {
    for (const action of actions) {
      const res = await as(token).post(`/work-orders/${id}/actions`, { action, version }).expect(200);
      version = res.body.version;
    }
    return version;
  }

  const stockOf = async (partId: string, s: RegisteredShop = shop) => (await as(s.accessToken).get(`/parts/${partId}`).expect(200)).body.qtyOnHand as number;

  it('remembers the total the customer approved, and carries what the printed offer needs', async () => {
    const o = as(shop.accessToken);
    const order = await newOrder();
    await o.post(`/work-orders/${order.id}/labor-lines`, { description: 'Replace pads', hours: 1.5, rateCents: 6000 }).expect(201);
    const partId = await newPart(shop, `PADS-${order.number}`, 5);
    await o.post(`/work-orders/${order.id}/part-lines`, { partId, qty: 2 }).expect(201);

    const draft = await o.get(`/work-orders/${order.id}`).expect(200);
    expect(draft.body).toMatchObject({
      approvedTotalCents: null,
      customer: { name: 'Customer CA1000AA', phone: null },
      shop: { name: 'Workshop' },
    });

    // 1.5 h × 60.00 = 90.00 + 20% VAT, plus 2 × 20.00 + 20% VAT = 108.00 + 48.00
    const approved = await o.post(`/work-orders/${order.id}/actions`, { action: 'approve', version: draft.body.version }).expect(200);
    expect(approved.body).toMatchObject({ status: 'in_progress', approvedTotalCents: 15_600 });

    // Extra work after approval leaves the approved figure as it was.
    await o.post(`/work-orders/${order.id}/labor-lines`, { description: 'Bleed brakes', hours: 0.5, rateCents: 6000 }).expect(201);
    expect((await o.get(`/work-orders/${order.id}`).expect(200)).body.approvedTotalCents).toBe(15_600);
  });

  it('pauses a repair with what it waits for, and resumes it', async () => {
    const o = as(shop.accessToken);
    const order = await newOrder();
    const version = await moveTo(shop.accessToken, order.id, order.version, 'approve');

    const paused = await o.post(`/work-orders/${order.id}/actions`, { action: 'pause', version, reason: '  Brake pads  ' }).expect(200);
    expect(paused.body).toMatchObject({ status: 'in_progress', waiting: true, waitingReason: 'Brake pads', actions: ['resume'] });

    // Still editable, but it has to be resumed before it can be finished.
    await o.post(`/work-orders/${order.id}/labor-lines`, { description: 'Fit pads', hours: 1, rateCents: 6000 }).expect(201);
    const current = (await o.get(`/work-orders/${order.id}`).expect(200)).body.version;
    await o.post(`/work-orders/${order.id}/actions`, { action: 'finish', version: current }).expect(409);

    const resumed = await o.post(`/work-orders/${order.id}/actions`, { action: 'resume', version: current }).expect(200);
    expect(resumed.body).toMatchObject({ status: 'in_progress', waiting: false, waitingReason: null });

    // A pause without a reason is fine too.
    const again = await o.post(`/work-orders/${order.id}/actions`, { action: 'pause', version: resumed.body.version }).expect(200);
    expect(again.body).toMatchObject({ waiting: true, waitingReason: null });
  });

  it('opens an order without a complaint, e.g. a routine oil change', async () => {
    const res = await as(shop.accessToken).post('/work-orders', { vehicleId }).expect(201);
    expect(res.body.complaint).toBe('');
    await as(shop.accessToken).patch(`/work-orders/${res.body.id}`, { version: res.body.version, complaint: '', mileageInKm: 1000 }).expect(200);
  });

  it('opens a draft with the next number, then runs it to done', async () => {
    const order = await newOrder();
    expect(order).toMatchObject({ status: 'draft', version: 1 });
    const next = await newOrder();
    expect(next.number).toBe(order.number + 1);

    const version = await moveTo(shop.accessToken, order.id, order.version, 'approve', 'finish');
    const done = await as(shop.accessToken).get(`/work-orders/${order.id}`).expect(200);
    expect(done.body).toMatchObject({ status: 'done', version });
    expect(done.body.completedAt).not.toBeNull();
  });

  it('rejects skipped steps, finished orders being cancelled, and unknown actions', async () => {
    const order = await newOrder();
    expect((await as(shop.accessToken).get(`/work-orders/${order.id}`).expect(200)).body.actions).toEqual(['approve', 'cancel']);
    const skip = await as(shop.accessToken).post(`/work-orders/${order.id}/actions`, { action: 'finish', version: 1 }).expect(409);
    expect(skip.body.code).toBe('INVALID_TRANSITION');

    const version = await moveTo(shop.accessToken, order.id, 1, 'approve', 'finish');
    await as(shop.accessToken).post(`/work-orders/${order.id}/actions`, { action: 'cancel', version }).expect(409);
    await as(shop.accessToken).post(`/work-orders/${order.id}/actions`, { action: 'invoice', version }).expect(400);
  });

  it('cancels a repair that has not been finished', async () => {
    const order = await newOrder();
    const version = await moveTo(shop.accessToken, order.id, 1, 'approve', 'cancel');
    const cancelled = await as(shop.accessToken).get(`/work-orders/${order.id}`).expect(200);
    expect(cancelled.body).toMatchObject({ status: 'cancelled', version, actions: [], editable: false });
  });

  it('rejects changes based on a stale version', async () => {
    const order = await newOrder();
    await as(shop.accessToken).patch(`/work-orders/${order.id}`, { version: 1, diagnosis: 'Worn wheel bearing' }).expect(200);

    const stale = await as(shop.accessToken).patch(`/work-orders/${order.id}`, { version: 1, diagnosis: 'Something else' }).expect(409);
    expect(stale.body).toMatchObject({ code: 'VERSION_CONFLICT', details: { currentVersion: 2 } });
    await as(shop.accessToken).post(`/work-orders/${order.id}/actions`, { action: 'approve', version: 1 }).expect(409);
  });

  it('copies the part price onto the line and merges repeated parts', async () => {
    const partId = await newPart(shop, 'BEARING-FL', 5, 4500);
    const order = await newOrder();
    const first = await as(shop.accessToken).post(`/work-orders/${order.id}/part-lines`, { partId, qty: 1 }).expect(201);
    expect(first.body).toMatchObject({ qty: 1, unitPriceCents: 4500, vatBp: 2000 });
    const merged = await as(shop.accessToken).post(`/work-orders/${order.id}/part-lines`, { partId, qty: 2 }).expect(201);
    expect(merged.body).toMatchObject({ id: first.body.id, qty: 3 });

    // A later catalogue price change does not touch the existing line.
    await as(shop.accessToken).patch(`/parts/${partId}`, { priceCents: 9900 }).expect(200);
    await as(shop.accessToken)
      .post(`/work-orders/${order.id}/labor-lines`, { description: 'Replace bearing', hours: 1.25, rateCents: 6000 })
      .expect(201);

    const got = await as(shop.accessToken).get(`/work-orders/${order.id}`).expect(200);
    expect(got.body.partLines).toEqual([expect.objectContaining({ partId, sku: 'BEARING-FL', qty: 3, unitPriceCents: 4500 })]);
    expect(got.body.laborLines).toEqual([expect.objectContaining({ description: 'Replace bearing', hours: 1.25, rateCents: 6000 })]);
    await as(shop.accessToken).post(`/work-orders/${order.id}/labor-lines`, { description: 'x', hours: 1.234, rateCents: 1 }).expect(400);
  });

  it('takes parts out of stock when the order is done, and freezes the order', async () => {
    const pads = await newPart(shop, 'PADS-F', 10);
    const discs = await newPart(shop, 'DISCS-F', 4);
    const order = await newOrder();
    await as(shop.accessToken).post(`/work-orders/${order.id}/part-lines`, { partId: pads, qty: 1 }).expect(201);
    await as(shop.accessToken).post(`/work-orders/${order.id}/part-lines`, { partId: discs, qty: 2 }).expect(201);

    const version = await moveTo(shop.accessToken, order.id, 1, 'approve', 'finish');
    expect([await stockOf(pads), await stockOf(discs)]).toEqual([9, 2]);

    const movements = await ownerQuery<{ part_id: string; qty_delta: number }>(
      `SELECT part_id, qty_delta FROM stock_movements WHERE work_order_id = $1 AND reason = 'work_order' ORDER BY qty_delta`,
      [order.id],
    );
    expect(movements).toEqual([
      { part_id: discs, qty_delta: -2 },
      { part_id: pads, qty_delta: -1 },
    ]);

    const closed = await as(shop.accessToken).post(`/work-orders/${order.id}/part-lines`, { partId: pads, qty: 1 }).expect(409);
    expect(closed.body.code).toBe('WORK_ORDER_CLOSED');
    await as(shop.accessToken).patch(`/work-orders/${order.id}`, { version, diagnosis: 'late edit' }).expect(409);
  });

  it('steps back one stage at a time, and a reopened order puts its parts back into stock', async () => {
    const o = as(shop.accessToken);
    const mechanic = await addStaff(app, shop, 'mechanic');
    const pads = await newPart(shop, 'PADS-BACK', 5);
    const order = await newOrder();
    await o.post(`/work-orders/${order.id}/labor-lines`, { description: 'Pads', hours: 1, rateCents: 6000, mechanicId: mechanic.id }).expect(201);
    await o.post(`/work-orders/${order.id}/part-lines`, { partId: pads, qty: 2 }).expect(201);
    const read = async () => (await o.get(`/work-orders/${order.id}`).expect(200)).body;

    // Withdrawing an approval forgets the approved total.
    let version = await moveTo(shop.accessToken, order.id, 1, 'approve');
    expect((await read()).approvedTotalCents).not.toBeNull();
    version = await moveTo(shop.accessToken, order.id, version, 'backToOffer');
    expect((await read())).toMatchObject({ status: 'draft', approvedTotalCents: null });

    version = await moveTo(shop.accessToken, order.id, version, 'approve', 'finish');
    expect(await stockOf(pads)).toBe(3);

    // Only the front desk reopens a finished order.
    expect((await as(mechanic.accessToken).get(`/work-orders/${order.id}`).expect(200)).body.actions).toEqual([]);
    await as(mechanic.accessToken).post(`/work-orders/${order.id}/actions`, { action: 'reopen', version }).expect(403);
    version = await moveTo(shop.accessToken, order.id, version, 'reopen');
    expect(await stockOf(pads)).toBe(5);
    expect((await read()).completedAt).toBeNull();

    // Open again: lines can change, and finishing takes the new quantities.
    await o.post(`/work-orders/${order.id}/part-lines`, { partId: pads, qty: 1 }).expect(201);
    await o.post(`/work-orders/${order.id}/labor-lines`, { description: 'Missed job', hours: 0.5, rateCents: 6000 }).expect(201);
    await moveTo(shop.accessToken, order.id, version, 'finish');
    expect(await stockOf(pads)).toBe(2);
  });

  it('finishes a repair even when the stock count is short, which then goes below zero', async () => {
    const plenty = await newPart(shop, 'OIL-1L', 10);
    const scarce = await newPart(shop, 'SENSOR-X', 1);
    const order = await newOrder();
    await as(shop.accessToken).post(`/work-orders/${order.id}/part-lines`, { partId: plenty, qty: 4 }).expect(201);
    await as(shop.accessToken).post(`/work-orders/${order.id}/part-lines`, { partId: scarce, qty: 2 }).expect(201);
    await moveTo(shop.accessToken, order.id, 1, 'approve', 'finish');
    expect([await stockOf(plenty), await stockOf(scarce)]).toEqual([6, -1]);
  });

  it('lets two orders racing for the last unit both finish, and counts both', async () => {
    const last = await newPart(shop, 'LAST-ONE', 1);
    const orders = await Promise.all([newOrder(), newOrder()]);
    const versions: number[] = [];
    for (const order of orders) {
      await as(shop.accessToken).post(`/work-orders/${order.id}/part-lines`, { partId: last, qty: 1 }).expect(201);
      versions.push(await moveTo(shop.accessToken, order.id, 1, 'approve'));
    }

    const results = await Promise.all(
      orders.map((o, i) => as(shop.accessToken).post(`/work-orders/${o.id}/actions`, { action: 'finish', version: versions[i] })),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(await stockOf(last)).toBe(-1);
  });

  it('leaves stock alone in a shop that keeps none, also when the setting changes later', async () => {
    const s = await registerShop(app, 'No Shelf');
    expect((await as(s.accessToken).get('/shop').expect(200)).body).toMatchObject({ name: 'No Shelf', keepsStock: false });
    const part = await newPart(s, 'PADS-NS', 3);
    const order = await newOrder(s, await newVehicle(s, 'NS1000NS'));
    const line = await as(s.accessToken).post(`/work-orders/${order.id}/part-lines`, { partId: part, qty: 1 }).expect(201);
    expect(line.body.orderStatus).toBe('needed'); // on the shelf, but no stock is kept
    await as(s.accessToken).patch(`/work-orders/${order.id}/part-lines/${line.body.id}`, { orderStatus: 'received' }).expect(200);

    let version = await moveTo(s.accessToken, order.id, 1, 'approve', 'finish');
    expect(await stockOf(part, s)).toBe(3);
    // Turning stock on later doesn't give back what was never taken.
    await as(s.accessToken).patch('/shop', { keepsStock: true }).expect(200);
    version = await moveTo(s.accessToken, order.id, version, 'reopen');
    expect(await stockOf(part, s)).toBe(3);
    await moveTo(s.accessToken, order.id, version, 'finish');
    expect(await stockOf(part, s)).toBe(2);
  });

  it('suggests parts from the catalogue and from parts typed in before, with their last price', async () => {
    const s = await registerShop(app, 'Suggestions');
    const o = as(s.accessToken);
    await newPart(s, 'W712/95', 0, 1240);
    const order = await newOrder(s, await newVehicle(s, 'SG1000SG'));
    for (const price of [1100, 1190]) {
      await o.post(`/work-orders/${order.id}/part-lines`, { name: 'Маслен филтър Bosch', sku: 'F026407', qty: 1, unitPriceCents: price }).expect(201);
    }
    const res = await o.get(`/parts/suggestions?q=${encodeURIComponent('филтър')}`).expect(200);
    expect(res.body).toEqual([{ name: 'Маслен филтър Bosch', sku: 'F026407', priceCents: 1190 }]);
    const bySku = await o.get('/parts/suggestions?q=w712').expect(200);
    expect(bySku.body).toEqual([{ name: 'W712/95', sku: 'W712/95', priceCents: 1240 }]);
    await o.get('/parts/suggestions?q=').expect(400);
  });

  it('lets only the owner change the shop settings', async () => {
    const advisor = await addStaff(app, shop, 'advisor');
    const mechanic = await addStaff(app, shop, 'mechanic');
    expect((await as(mechanic.accessToken).get('/shop').expect(200)).body.keepsStock).toBe(true);
    await as(advisor.accessToken).patch('/shop', { keepsStock: false }).expect(403);
    await as(mechanic.accessToken).patch('/shop', { keepsStock: false }).expect(403);
    await as(shop.accessToken).patch('/shop', { keepsStock: 'yes' }).expect(400);
  });

  it('gives orders opened at the same moment distinct consecutive numbers', async () => {
    const s = await registerShop(app, 'Busy Morning');
    const vehicle = await newVehicle(s, 'PB2000BB');
    const orders = await Promise.all(Array.from({ length: 8 }, () => newOrder(s, vehicle)));
    expect(orders.map((o) => o.number).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('shows mechanics only their own jobs, and only lets them diagnose, pause, resume and finish', async () => {
    const mechanic = await addStaff(app, shop, 'mechanic');
    const other = await addStaff(app, shop, 'mechanic');
    const mine = await newOrder();
    const theirs = await newOrder();
    await as(shop.accessToken)
      .post(`/work-orders/${mine.id}/labor-lines`, { description: 'Diagnose', hours: 0.5, rateCents: 6000, mechanicId: mechanic.id })
      .expect(201);
    await as(shop.accessToken)
      .post(`/work-orders/${theirs.id}/labor-lines`, { description: 'Diagnose', hours: 0.5, rateCents: 6000, mechanicId: other.id })
      .expect(201);

    const m = as(mechanic.accessToken);
    const listed = await m.get('/work-orders?limit=100').expect(200);
    expect(listed.body.items.map((o: { id: string }) => o.id)).toEqual([mine.id]);
    await m.get(`/work-orders/${theirs.id}`).expect(404);
    await m.patch(`/work-orders/${theirs.id}`, { version: 1, diagnosis: 'x' }).expect(404);

    await m.post('/work-orders', { vehicleId, complaint: 'x' }).expect(403);
    await m.post(`/work-orders/${mine.id}/part-lines`, { partId: mine.id, qty: 1 }).expect(403);
    await m.patch(`/work-orders/${mine.id}`, { version: 1, complaint: 'rewritten' }).expect(403);
    await m.post(`/work-orders/${mine.id}/actions`, { action: 'approve', version: 1 }).expect(403);

    const diagnosed = await m.patch(`/work-orders/${mine.id}`, { version: 1, diagnosis: 'Loose heat shield', mileageInKm: 150000 }).expect(200);
    const approved = await as(shop.accessToken).post(`/work-orders/${mine.id}/actions`, { action: 'approve', version: diagnosed.body.version }).expect(200);
    expect((await m.get(`/work-orders/${mine.id}`).expect(200)).body.actions).toEqual(['pause', 'finish']);
    await moveTo(mechanic.accessToken, mine.id, approved.body.version, 'pause', 'resume', 'finish');

    const byMechanic = await as(shop.accessToken).get(`/work-orders?mechanicId=${other.id}`).expect(200);
    expect(byMechanic.body.items.map((o: { id: string }) => o.id)).toEqual([theirs.id]);
  });

  it("keeps other shops' orders, vehicles and parts out of reach", async () => {
    const intruder = await registerShop(app, 'Intruder');
    const order = await newOrder();
    const partId = await newPart(shop, 'PRIVATE-PART', 1);
    const theirOrder = await newOrder(intruder, await newVehicle(intruder, 'X1111XX'));

    await as(intruder.accessToken).get(`/work-orders/${order.id}`).expect(404);
    await as(intruder.accessToken).post(`/work-orders/${order.id}/actions`, { action: 'approve', version: 1 }).expect(404);
    await as(intruder.accessToken).post('/work-orders', { vehicleId, complaint: 'x' }).expect(422);
    const part = await as(intruder.accessToken).post(`/work-orders/${theirOrder.id}/part-lines`, { partId, qty: 1 }).expect(422);
    expect(part.body.code).toBe('REFERENCE_NOT_FOUND');
  });

  it('filters by status and pages newest first', async () => {
    const s = await registerShop(app, 'Paging Orders');
    const vehicle = await newVehicle(s, 'CB3000CC');
    for (let i = 0; i < 5; i++) await newOrder(s, vehicle);
    const p1 = await as(s.accessToken).get('/work-orders?limit=2').expect(200);
    const p2 = await as(s.accessToken).get(`/work-orders?limit=2&cursor=${p1.body.nextCursor}`).expect(200);
    const p3 = await as(s.accessToken).get(`/work-orders?limit=2&cursor=${p2.body.nextCursor}`).expect(200);
    const numbers = [...p1.body.items, ...p2.body.items, ...p3.body.items].map((o: { number: number }) => o.number);
    expect(numbers).toEqual([5, 4, 3, 2, 1]);
    expect(p3.body.nextCursor).toBeNull();
    expect(p1.body.items[0].vehicle).toMatchObject({ plate: 'CB3000CC' });

    const inRepair = await as(s.accessToken).get('/work-orders?status=in_progress').expect(200);
    expect(inRepair.body.items).toEqual([]);
  });
});
