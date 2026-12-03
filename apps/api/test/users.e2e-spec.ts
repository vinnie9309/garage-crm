import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, createTestApp, ownerQuery, PASSWORD, registerShop, type RegisteredShop, uniqueEmail } from './helpers';

describe('users and roles', () => {
  let app: NestExpressApplication;
  let owner: RegisteredShop;

  beforeAll(async () => {
    app = await createTestApp();
    owner = await registerShop(app);
  });
  afterAll(() => app.close());

  async function addUser(role: 'advisor' | 'mechanic') {
    const email = uniqueEmail(role);
    const created = await api(app)
      .post('/api/v1/users')
      .set(bearer(owner.accessToken))
      .send({ email, fullName: `New ${role}`, role, password: PASSWORD })
      .expect(201);
    const login = await api(app).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return { id: created.body.id as string, email, ...(login.body as { accessToken: string; refreshToken: string }) };
  }

  it('lets advisors list users, but only owners manage them', async () => {
    const advisor = await addUser('advisor');
    const mechanic = await addUser('mechanic');

    await api(app).get('/api/v1/users').set(bearer(advisor.accessToken)).expect(200);
    await api(app).get('/api/v1/users').set(bearer(mechanic.accessToken)).expect(403);
    await api(app)
      .post('/api/v1/users')
      .set(bearer(advisor.accessToken))
      .send({ email: uniqueEmail('x'), fullName: 'X', role: 'owner', password: PASSWORD })
      .expect(403);
    await api(app).patch(`/api/v1/users/${mechanic.id}`).set(bearer(mechanic.accessToken)).send({ role: 'owner' }).expect(403);
  });

  it("stops owners from demoting or deactivating themselves", async () => {
    await api(app).patch(`/api/v1/users/${owner.userId}`).set(bearer(owner.accessToken)).send({ role: 'mechanic' }).expect(400);
    await api(app).patch(`/api/v1/users/${owner.userId}`).set(bearer(owner.accessToken)).send({ active: false }).expect(400);
  });

  it('deactivating a user blocks their login and ends their sessions', async () => {
    const mechanic = await addUser('mechanic');
    await api(app).patch(`/api/v1/users/${mechanic.id}`).set(bearer(owner.accessToken)).send({ active: false }).expect(200);

    await api(app).post('/api/v1/auth/login').send({ email: mechanic.email, password: PASSWORD }).expect(401);
    await api(app).post('/api/v1/auth/refresh').send({ refreshToken: mechanic.refreshToken }).expect(401);
  });

  it('deletes a person: no sign-in, history kept, email free again', async () => {
    const o = (path: string) => ({
      get: () => api(app).get(`/api/v1${path}`).set(bearer(owner.accessToken)),
      post: (body: object) => api(app).post(`/api/v1${path}`).set(bearer(owner.accessToken)).send(body),
    });
    const advisor = await addUser('advisor');
    const mechanic = await addUser('mechanic');
    const customer = await o('/customers').post({ name: 'History' }).expect(201);
    const vehicle = await o('/vehicles').post({ customerId: customer.body.id, plate: 'PB1234AB', make: 'Fiat', model: 'Punto' }).expect(201);
    const order = await o('/work-orders').post({ vehicleId: vehicle.body.id, complaint: 'Brakes' }).expect(201);
    await o(`/work-orders/${order.body.id}/labor-lines`).post({ description: 'Pads', hours: 1, rateCents: 6000, mechanicId: mechanic.id }).expect(201);

    await api(app).delete(`/api/v1/users/${mechanic.id}`).set(bearer(advisor.accessToken)).expect(403);
    await api(app).delete(`/api/v1/users/${owner.userId}`).set(bearer(owner.accessToken)).expect(400);
    await api(app).delete(`/api/v1/users/${mechanic.id}`).set(bearer(owner.accessToken)).expect(204);

    await api(app).post('/api/v1/auth/login').send({ email: mechanic.email, password: PASSWORD }).expect(401);
    await api(app).post('/api/v1/auth/refresh').send({ refreshToken: mechanic.refreshToken }).expect(401);
    const users = await o('/users').get().expect(200);
    expect(users.body).toContainEqual(expect.objectContaining({ id: mechanic.id, active: false, deleted: true }));
    await api(app).patch(`/api/v1/users/${mechanic.id}`).set(bearer(owner.accessToken)).send({ active: true }).expect(404);
    await api(app).delete(`/api/v1/users/${mechanic.id}`).set(bearer(owner.accessToken)).expect(404);

    // Their past work still points at them.
    const wo = await o(`/work-orders/${order.body.id}`).get().expect(200);
    expect(wo.body.laborLines).toEqual([expect.objectContaining({ mechanicId: mechanic.id })]);

    // The email can be used for a new account, which is the one that signs in.
    const again = await o('/users').post({ email: mechanic.email, fullName: 'Rehired', role: 'mechanic', password: PASSWORD }).expect(201);
    const login = await api(app).post('/api/v1/auth/login').send({ email: mechanic.email, password: PASSWORD }).expect(200);
    const me = await api(app).get('/api/v1/auth/me').set(bearer(login.body.accessToken)).expect(200);
    expect(me.body.id ?? me.body.user?.id).toBe(again.body.id);
  });

  it('records changes in the audit log with the acting user, and never password hashes', async () => {
    const mechanic = await addUser('mechanic');
    await api(app).patch(`/api/v1/users/${mechanic.id}`).set(bearer(owner.accessToken)).send({ fullName: 'Renamed' }).expect(200);

    const rows = await ownerQuery<{ action: string; user_id: string; diff: Record<string, unknown> }>(
      `SELECT action, user_id, diff FROM audit_log WHERE table_name = 'users' AND row_id = $1 ORDER BY id`,
      [mechanic.id],
    );
    expect(rows.map((r) => r.action)).toEqual(['INSERT', 'UPDATE']);
    expect(rows.every((r) => r.user_id === owner.userId)).toBe(true);
    expect(rows[0].diff).not.toHaveProperty('password_hash');
    expect(rows[1].diff).toEqual({ full_name: { old: 'New mechanic', new: 'Renamed' } });
  });

  it('returns 400, not a database error, for a malformed id', async () => {
    await api(app).patch('/api/v1/users/not-a-uuid').set(bearer(owner.accessToken)).send({ fullName: 'X' }).expect(400);
  });
});
