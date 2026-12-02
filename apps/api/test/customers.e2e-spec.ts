import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, createTestApp, PASSWORD, registerShop, type RegisteredShop, uniqueEmail } from './helpers';

describe('customers', () => {
  let app: NestExpressApplication;
  let shopA: RegisteredShop;
  let shopB: RegisteredShop;

  beforeAll(async () => {
    app = await createTestApp();
    shopA = await registerShop(app, 'Garage A');
    shopB = await registerShop(app, 'Garage B');
  });
  afterAll(() => app.close());

  const create = (token: string, body: object) =>
    api(app).post('/api/v1/customers').set(bearer(token)).send(body);

  it('creates, reads, updates and deletes a customer', async () => {
    const created = await create(shopA.accessToken, { name: 'Ivan Petrov', phone: '+359888123456' }).expect(201);
    expect(created.body).toMatchObject({ type: 'person', name: 'Ivan Petrov', phone: '+359888123456', email: null });
    const id = created.body.id as string;

    const got = await api(app).get(`/api/v1/customers/${id}`).set(bearer(shopA.accessToken)).expect(200);
    expect(got.body).toMatchObject({ id, name: 'Ivan Petrov', vehicles: [] });

    const updated = await api(app)
      .patch(`/api/v1/customers/${id}`)
      .set(bearer(shopA.accessToken))
      .send({ email: 'ivan@example.com' })
      .expect(200);
    expect(updated.body.email).toBe('ivan@example.com');

    await api(app).delete(`/api/v1/customers/${id}`).set(bearer(shopA.accessToken)).expect(204);
    await api(app).get(`/api/v1/customers/${id}`).set(bearer(shopA.accessToken)).expect(404);
  });

  it('lets mechanics read but not change customers', async () => {
    const email = uniqueEmail('mechanic');
    await api(app)
      .post('/api/v1/users')
      .set(bearer(shopA.accessToken))
      .send({ email, fullName: 'Mechanic', role: 'mechanic', password: PASSWORD })
      .expect(201);
    const login = await api(app).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);

    await api(app).get('/api/v1/customers').set(bearer(login.body.accessToken)).expect(200);
    await create(login.body.accessToken, { name: 'Nope' }).expect(403);
  });

  it("hides other shops' customers", async () => {
    const { body } = await create(shopA.accessToken, { name: 'Private Customer' }).expect(201);

    await api(app).get(`/api/v1/customers/${body.id}`).set(bearer(shopB.accessToken)).expect(404);
    await api(app).patch(`/api/v1/customers/${body.id}`).set(bearer(shopB.accessToken)).send({ name: 'Hacked' }).expect(404);
    await api(app).delete(`/api/v1/customers/${body.id}`).set(bearer(shopB.accessToken)).expect(404);
    const list = await api(app).get('/api/v1/customers?q=Private').set(bearer(shopB.accessToken)).expect(200);
    expect(list.body.items).toEqual([]);
  });

  it('pages through results by name without repeats or gaps', async () => {
    const shop = await registerShop(app, 'Paging Garage');
    const names = ['Anna', 'Boris', 'Boris', 'Dimitar', 'Elena', 'Georgi', 'Maria'];
    for (const name of names) await create(shop.accessToken, { name }).expect(201);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `?limit=3&cursor=${cursor}` : '?limit=3';
      const res = await api(app).get(`/api/v1/customers${query}`).set(bearer(shop.accessToken)).expect(200);
      seen.push(...res.body.items.map((c: { id: string; name: string }) => `${c.name}:${c.id}`));
      cursor = res.body.nextCursor;
    } while (cursor);

    expect(seen.map((s) => s.split(':')[0])).toEqual(names);
    expect(new Set(seen).size).toBe(names.length);
  });

  it('searches name, phone and email, treating % and _ literally', async () => {
    const shop = await registerShop(app, 'Search Garage');
    await create(shop.accessToken, { name: 'Stoyan Kolev', phone: '0887111222' }).expect(201);
    await create(shop.accessToken, { name: 'Firma OOD', type: 'company', email: 'office@firma.bg' }).expect(201);
    await create(shop.accessToken, { name: '100% Auto' }).expect(201);

    const search = async (q: string) => {
      const res = await api(app).get(`/api/v1/customers?q=${encodeURIComponent(q)}`).set(bearer(shop.accessToken)).expect(200);
      return res.body.items.map((c: { name: string }) => c.name);
    };
    expect(await search('kolev')).toEqual(['Stoyan Kolev']);
    expect(await search('111')).toEqual(['Stoyan Kolev']);
    expect(await search('firma.bg')).toEqual(['Firma OOD']);
    expect(await search('%')).toEqual(['100% Auto']);
    expect(await search('_')).toEqual([]);
  });

  it('refuses to delete a customer who still owns vehicles', async () => {
    const { body: customer } = await create(shopA.accessToken, { name: 'Has A Car' }).expect(201);
    await api(app)
      .post('/api/v1/vehicles')
      .set(bearer(shopA.accessToken))
      .send({ customerId: customer.id, plate: 'CB0001AA', make: 'VW', model: 'Golf' })
      .expect(201);

    const res = await api(app).delete(`/api/v1/customers/${customer.id}`).set(bearer(shopA.accessToken)).expect(409);
    expect(res.body.code).toBe('IN_USE');
  });

  it('returns a consistent error shape for bad input', async () => {
    const res = await create(shopA.accessToken, { name: '', email: 'not-an-email' }).expect(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED', message: 'Request is invalid' });
    expect(res.body.details.map((d: { path: string }) => d.path).sort()).toEqual(['email', 'name']);

    await api(app).get('/api/v1/customers/not-a-uuid').set(bearer(shopA.accessToken)).expect(400);
    const cursor = await api(app).get('/api/v1/customers?cursor=garbage').set(bearer(shopA.accessToken)).expect(400);
    expect(cursor.body.code).toBe('INVALID_CURSOR');
    await api(app).patch(`/api/v1/customers/${shopA.userId}`).set(bearer(shopA.accessToken)).send({}).expect(400);
  });
});
