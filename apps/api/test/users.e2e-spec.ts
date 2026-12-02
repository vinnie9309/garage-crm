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
