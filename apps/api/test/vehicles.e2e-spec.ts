import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { normalizePlate } from '../src/modules/vehicles/vehicles.schemas';
import { api, bearer, createTestApp, ownerQuery, registerShop, type RegisteredShop } from './helpers';

describe('normalizePlate', () => {
  it('stores Cyrillic and Latin spellings of a plate the same way', () => {
    expect(normalizePlate('СА 1234 КХ')).toBe('CA1234KX'); // Cyrillic
    expect(normalizePlate('ca-1234-kx')).toBe('CA1234KX'); // Latin
  });
});

describe('vehicles', () => {
  let app: NestExpressApplication;
  let shopA: RegisteredShop;
  let shopB: RegisteredShop;
  let customerA: string;

  beforeAll(async () => {
    app = await createTestApp();
    shopA = await registerShop(app, 'Garage A');
    shopB = await registerShop(app, 'Garage B');
    customerA = await newCustomer(shopA, 'Owner A');
  });
  afterAll(() => app.close());

  async function newCustomer(shop: RegisteredShop, name: string) {
    const res = await api(app).post('/api/v1/customers').set(bearer(shop.accessToken)).send({ name }).expect(201);
    return res.body.id as string;
  }
  const create = (shop: RegisteredShop, body: object) =>
    api(app).post('/api/v1/vehicles').set(bearer(shop.accessToken)).send(body);

  it('normalises the plate and VIN, and returns the owner with the vehicle', async () => {
    const created = await create(shopA, {
      customerId: customerA,
      plate: 'са 1234 кх',
      vin: ' wvwzzz1kzaw000001 ',
      make: 'VW',
      model: 'Golf',
      year: 2010,
      mileageKm: 210000,
    }).expect(201);
    expect(created.body).toMatchObject({ plate: 'CA1234KX', vin: 'WVWZZZ1KZAW000001', mileageKm: 210000 });

    const got = await api(app).get(`/api/v1/vehicles/${created.body.id}`).set(bearer(shopA.accessToken)).expect(200);
    expect(got.body.customer).toMatchObject({ id: customerA, name: 'Owner A' });
  });

  it('rejects duplicate plates and invalid VINs', async () => {
    await create(shopA, { customerId: customerA, plate: 'PB1111AA', make: 'Opel', model: 'Astra' }).expect(201);
    const dup = await create(shopA, { customerId: customerA, plate: 'РВ 1111 АА', make: 'Opel', model: 'Corsa' }).expect(409);
    expect(dup.body.code).toBe('ALREADY_EXISTS');
    expect(dup.body.details).toEqual({ constraint: 'vehicles_shop_id_plate_key' });

    // The same plate in another shop is fine: uniqueness is per shop.
    await create(shopB, { customerId: await newCustomer(shopB, 'Owner B'), plate: 'PB1111AA', make: 'Opel', model: 'Astra' }).expect(201);

    const badVin = await create(shopA, { customerId: customerA, plate: 'PB2222AA', vin: 'IOQ12345678901234', make: 'X', model: 'Y' }).expect(400);
    expect(badVin.body.details[0].path).toBe('vin');
  });

  it("cannot attach a vehicle to another shop's customer or see another shop's vehicles", async () => {
    const res = await create(shopB, { customerId: customerA, plate: 'E5555BB', make: 'BMW', model: 'X5' }).expect(422);
    expect(res.body.code).toBe('REFERENCE_NOT_FOUND');

    const { body } = await create(shopA, { customerId: customerA, plate: 'E6666BB', make: 'BMW', model: 'X3' }).expect(201);
    await api(app).get(`/api/v1/vehicles/${body.id}`).set(bearer(shopB.accessToken)).expect(404);
    await api(app).get(`/api/v1/vehicles/${body.id}/history`).set(bearer(shopB.accessToken)).expect(404);
    await api(app).patch(`/api/v1/vehicles/${body.id}`).set(bearer(shopA.accessToken)).send({ customerId: await newCustomer(shopB, 'B2') }).expect(422);
  });

  it('searches by plate in either alphabet, by VIN, make or model, and filters by customer', async () => {
    const shop = await registerShop(app, 'Search Garage');
    const c1 = await newCustomer(shop, 'One');
    const c2 = await newCustomer(shop, 'Two');
    await create(shop, { customerId: c1, plate: 'CA1234KX', make: 'Toyota', model: 'Corolla' }).expect(201);
    await create(shop, { customerId: c1, plate: 'CB9876AB', vin: 'JTDBR32E720000001', make: 'Toyota', model: 'Yaris' }).expect(201);
    await create(shop, { customerId: c2, plate: 'PB5555MM', make: 'Skoda', model: 'Octavia' }).expect(201);

    const search = async (query: string) => {
      const res = await api(app).get(`/api/v1/vehicles?${query}`).set(bearer(shop.accessToken)).expect(200);
      return res.body.items.map((v: { plate: string }) => v.plate);
    };
    expect(await search(`q=${encodeURIComponent('са 12')}`)).toEqual(['CA1234KX']);
    expect(await search('q=jtdbr')).toEqual(['CB9876AB']);
    expect(await search('q=toyota')).toEqual(['CA1234KX', 'CB9876AB']);
    expect(await search('q=octav')).toEqual(['PB5555MM']);
    expect(await search(`customerId=${c2}`)).toEqual(['PB5555MM']);

    const page1 = await api(app).get('/api/v1/vehicles?limit=2').set(bearer(shop.accessToken)).expect(200);
    const page2 = await api(app).get(`/api/v1/vehicles?limit=2&cursor=${page1.body.nextCursor}`).set(bearer(shop.accessToken)).expect(200);
    expect([...page1.body.items, ...page2.body.items].map((v: { plate: string }) => v.plate)).toEqual(['CA1234KX', 'CB9876AB', 'PB5555MM']);
    expect(page2.body.nextCursor).toBeNull();
  });

  it('adds a car with only its make, and pages past cars without a plate', async () => {
    const shop = await registerShop(app, 'Quick Garage');
    const c = await newCustomer(shop, 'Walk-in');
    const bare = await create(shop, { customerId: c, make: 'Honda', model: '' }).expect(201);
    expect(bare.body).toMatchObject({ plate: null, model: null, make: 'Honda' });
    await create(shop, { customerId: c, plate: null, make: 'Lada' }).expect(201);
    await create(shop, { customerId: c, plate: 'CA1111AA', make: 'Opel', model: 'Astra' }).expect(201);
    await create(shop, { customerId: c, plate: 'CA2222AA', make: 'Opel', model: 'Corsa' }).expect(201);

    // Plated cars first in plate order, then the rest; one per page so every cursor is used.
    const makes: string[] = [];
    let cursor: string | null = null;
    do {
      const { body }: { body: { items: { plate: string | null; make: string }[]; nextCursor: string | null } } = await api(app)
        .get(`/api/v1/vehicles?limit=1${cursor ? `&cursor=${cursor}` : ''}`)
        .set(bearer(shop.accessToken))
        .expect(200);
      makes.push(...body.items.map((v) => `${v.plate ?? '-'} ${v.make}`));
      cursor = body.nextCursor;
    } while (cursor);
    expect(makes.slice(0, 2)).toEqual(['CA1111AA Opel', 'CA2222AA Opel']);
    expect(makes.slice(2).sort()).toEqual(['- Honda', '- Lada']);

    // A plate can be added later, and cleared again.
    await api(app).patch(`/api/v1/vehicles/${bare.body.id}`).set(bearer(shop.accessToken)).send({ plate: 'са 3333 аа' }).expect(200);
    const cleared = await api(app).patch(`/api/v1/vehicles/${bare.body.id}`).set(bearer(shop.accessToken)).send({ plate: null }).expect(200);
    expect(cleared.body.plate).toBeNull();
  });

  it('lists service history newest first and blocks deleting a serviced vehicle', async () => {
    const { body: vehicle } = await create(shopA, { customerId: customerA, plate: 'CO7777CC', make: 'Ford', model: 'Focus' }).expect(201);
    await ownerQuery(
      `INSERT INTO work_orders (shop_id, number, vehicle_id, status, complaint, mileage_in_km, opened_at, completed_at)
       VALUES ((SELECT shop_id FROM vehicles WHERE id = $1), 900001, $1, 'done', 'Oil change', 100000, now() - interval '1 year', now() - interval '1 year'),
              ((SELECT shop_id FROM vehicles WHERE id = $1), 900002, $1, 'in_progress', 'Brakes squeal', 115000, now(), NULL)`,
      [vehicle.id],
    );

    const history = await api(app).get(`/api/v1/vehicles/${vehicle.id}/history`).set(bearer(shopA.accessToken)).expect(200);
    expect(history.body.map((w: { complaint: string }) => w.complaint)).toEqual(['Brakes squeal', 'Oil change']);
    expect(history.body[1]).toMatchObject({ number: 900001, status: 'done', mileageInKm: 100000 });

    const del = await api(app).delete(`/api/v1/vehicles/${vehicle.id}`).set(bearer(shopA.accessToken)).expect(409);
    expect(del.body.code).toBe('IN_USE');

    const { body: unused } = await create(shopA, { customerId: customerA, plate: 'CO8888CC', make: 'Ford', model: 'Fiesta' }).expect(201);
    await api(app).delete(`/api/v1/vehicles/${unused.id}`).set(bearer(shopA.accessToken)).expect(204);
  });
});
