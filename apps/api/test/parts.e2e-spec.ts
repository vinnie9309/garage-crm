import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addStaff, api, bearer, createTestApp, ownerQuery, registerShop, type RegisteredShop } from './helpers';

describe('parts and stock', () => {
  let app: NestExpressApplication;
  let shop: RegisteredShop;
  let other: RegisteredShop;

  beforeAll(async () => {
    app = await createTestApp();
    shop = await registerShop(app, 'Parts Garage');
    other = await registerShop(app, 'Other Garage');
  });
  afterAll(() => app.close());

  const newPart = async (s: RegisteredShop, sku: string, extra: object = {}) => {
    const res = await api(app)
      .post('/api/v1/parts')
      .set(bearer(s.accessToken))
      .send({ sku, name: `Part ${sku}`, costCents: 1000, priceCents: 1500, ...extra })
      .expect(201);
    return res.body as { id: string; qtyOnHand: number };
  };

  it('starts at zero stock and records every receipt and adjustment in the ledger', async () => {
    const part = await newPart(shop, 'OIL-5W30');
    expect(part.qtyOnHand).toBe(0);

    const received = await api(app).post(`/api/v1/parts/${part.id}/receive`).set(bearer(shop.accessToken)).send({ qty: 10, costCents: 1100 }).expect(201);
    expect(received.body.qtyOnHand).toBe(10);
    const adjusted = await api(app).post(`/api/v1/parts/${part.id}/adjust`).set(bearer(shop.accessToken)).send({ qtyDelta: -3 }).expect(201);
    expect(adjusted.body.qtyOnHand).toBe(7);

    const got = await api(app).get(`/api/v1/parts/${part.id}`).set(bearer(shop.accessToken)).expect(200);
    expect(got.body).toMatchObject({ qtyOnHand: 7, costCents: 1100 });

    const movements = await api(app).get(`/api/v1/parts/${part.id}/movements`).set(bearer(shop.accessToken)).expect(200);
    expect(movements.body.items.map((m: { qtyDelta: number; reason: string }) => [m.reason, m.qtyDelta])).toEqual([
      ['adjustment', -3],
      ['purchase', 10],
    ]);
  });

  it('lets a count go below zero, but not adjust by nothing', async () => {
    const part = await newPart(shop, 'FILTER-01');
    await api(app).post(`/api/v1/parts/${part.id}/receive`).set(bearer(shop.accessToken)).send({ qty: 2 }).expect(201);
    const res = await api(app).post(`/api/v1/parts/${part.id}/adjust`).set(bearer(shop.accessToken)).send({ qtyDelta: -3 }).expect(201);
    expect(res.body.qtyOnHand).toBe(-1);
    await api(app).post(`/api/v1/parts/${part.id}/adjust`).set(bearer(shop.accessToken)).send({ qtyDelta: 0 }).expect(400);
  });

  it('does not let the API set stock directly', async () => {
    const part = await newPart(shop, 'BULB-H7');
    const res = await api(app).patch(`/api/v1/parts/${part.id}`).set(bearer(shop.accessToken)).send({ qtyOnHand: 99, name: 'H7 bulb' }).expect(200);
    expect(res.body).toMatchObject({ qtyOnHand: 0, name: 'H7 bulb' });
  });

  it('finds parts by SKU or name and lists low stock', async () => {
    const s = await registerShop(app, 'Search Parts');
    const low = await newPart(s, 'PAD-FR', { name: 'Brake pads front', reorderLevel: 5 });
    const ok = await newPart(s, 'PAD-RR', { name: 'Brake pads rear', reorderLevel: 5 });
    await api(app).post(`/api/v1/parts/${ok.id}/receive`).set(bearer(s.accessToken)).send({ qty: 20 }).expect(201);
    await api(app).post(`/api/v1/parts/${low.id}/receive`).set(bearer(s.accessToken)).send({ qty: 2 }).expect(201);

    const skus = async (query: string) =>
      (await api(app).get(`/api/v1/parts?${query}`).set(bearer(s.accessToken)).expect(200)).body.items.map((p: { sku: string }) => p.sku);
    expect(await skus('q=brake')).toEqual(['PAD-FR', 'PAD-RR']);
    expect(await skus('q=rr')).toEqual(['PAD-RR']);
    expect(await skus('lowStock=true')).toEqual(['PAD-FR']);
  });

  it('pages through the ledger without repeats, even within the same millisecond', async () => {
    const part = await newPart(shop, 'CLIP-01');
    for (let i = 1; i <= 7; i++) {
      await api(app).post(`/api/v1/parts/${part.id}/receive`).set(bearer(shop.accessToken)).send({ qty: i }).expect(201);
    }
    const seen: number[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `?limit=3&cursor=${cursor}` : '?limit=3';
      const res = await api(app).get(`/api/v1/parts/${part.id}/movements${query}`).set(bearer(shop.accessToken)).expect(200);
      seen.push(...res.body.items.map((m: { qtyDelta: number }) => m.qtyDelta));
      cursor = res.body.nextCursor;
    } while (cursor);
    expect(seen).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });

  it('lets mechanics look up parts but not change stock', async () => {
    const mechanic = await addStaff(app, shop, 'mechanic');
    const part = await newPart(shop, 'WIPER-01');
    await api(app).get(`/api/v1/parts/${part.id}`).set(bearer(mechanic.accessToken)).expect(200);
    await api(app).post(`/api/v1/parts/${part.id}/receive`).set(bearer(mechanic.accessToken)).send({ qty: 1 }).expect(403);
  });

  it("keeps each shop's catalogue separate", async () => {
    const part = await newPart(shop, 'SHARED-SKU');
    await newPart(other, 'SHARED-SKU'); // SKUs are unique per shop only
    await api(app).get(`/api/v1/parts/${part.id}`).set(bearer(other.accessToken)).expect(404);
    await api(app).post(`/api/v1/parts/${part.id}/receive`).set(bearer(other.accessToken)).send({ qty: 5 }).expect(404);
    const dup = await api(app).post('/api/v1/parts').set(bearer(shop.accessToken)).send({ sku: 'SHARED-SKU', name: 'x', costCents: 1, priceCents: 1 }).expect(409);
    expect(dup.body.code).toBe('ALREADY_EXISTS');
    expect(dup.body.details).toEqual({ constraint: 'parts_shop_id_sku_key' });
  });

  it('keeps qty_on_hand equal to the sum of the ledger for every part', async () => {
    const mismatches = await ownerQuery(
      `SELECT p.id FROM parts p
       LEFT JOIN (SELECT part_id, SUM(qty_delta) AS total FROM stock_movements GROUP BY part_id) m ON m.part_id = p.id
       WHERE p.qty_on_hand <> COALESCE(m.total, 0)`,
    );
    expect(mismatches).toEqual([]);
  });
});
