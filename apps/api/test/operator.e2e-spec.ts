import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addStaff, ADMIN_EMAIL, api, bearer, createTestApp, login, ownerQuery, PASSWORD, registerShop, signUp, uniqueEmail } from './helpers';

describe('operator: sign-up approval and shops', () => {
  let app: NestExpressApplication;
  let admin: { accessToken: string };
  beforeAll(async () => {
    app = await createTestApp();
    // The operator's own sign-up needs no approval: it logs in straight away.
    const res = await api(app)
      .post('/api/v1/auth/register-shop')
      .send({ shopName: 'CaRM', fullName: 'Operator', email: ADMIN_EMAIL, password: PASSWORD, acceptTerms: true })
      .expect(201);
    admin = res.body;
  });
  afterAll(() => app.close());

  const signups = async () =>
    (await api(app).get('/api/v1/admin/signups').set(bearer(admin.accessToken)).expect(200)).body as { shopId: string; ownerEmail: string }[];

  it('gives the operator tokens at once and marks them as admin', async () => {
    expect(admin).toMatchObject({ accessToken: expect.any(String) });
    const me = await api(app).get('/api/v1/auth/me').set(bearer(admin.accessToken)).expect(200);
    expect(me.body.isAdmin).toBe(true);
  });

  it('keeps a new shop out until the operator approves it', async () => {
    const email = await signUp(app, 'Waiting Garage');

    const refused = await api(app).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(403);
    expect(refused.body.code).toBe('PENDING_APPROVAL');
    // A wrong password learns nothing about the shop waiting.
    await api(app).post('/api/v1/auth/login').send({ email, password: 'wrong password!' }).expect(401);

    const waiting = (await signups()).find((s) => s.ownerEmail === email);
    expect(waiting).toMatchObject({ shopName: 'Waiting Garage', ownerName: 'Shop Owner', createdAt: expect.any(String) });

    await api(app).post(`/api/v1/admin/signups/${waiting!.shopId}/approve`).set(bearer(admin.accessToken)).expect(204);
    await login(app, email);
    expect((await signups()).some((s) => s.ownerEmail === email)).toBe(false);
  });

  it('deletes a rejected sign-up, so the email can sign up again', async () => {
    const email = await signUp(app, 'Spam Garage');
    const { shopId } = (await signups()).find((s) => s.ownerEmail === email)!;

    await api(app).delete(`/api/v1/admin/signups/${shopId}`).set(bearer(admin.accessToken)).expect(204);
    expect(await ownerQuery('SELECT 1 FROM shops WHERE id = $1', [shopId])).toEqual([]);
    await api(app).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(401);
    await signUp(app, 'Spam Garage', email);
  });

  it('never approves or deletes a shop that is already approved', async () => {
    const shop = await registerShop(app);
    const [{ shop_id }] = await ownerQuery<{ shop_id: string }>('SELECT shop_id FROM users WHERE id = $1', [shop.userId]);
    await api(app).delete(`/api/v1/admin/signups/${shop_id}`).set(bearer(admin.accessToken)).expect(404);
    await api(app).post(`/api/v1/admin/signups/${shop_id}/approve`).set(bearer(admin.accessToken)).expect(404);
    await api(app).get('/api/v1/auth/me').set(bearer(shop.accessToken)).expect(200);
  });

  it('lets only the operator see or decide sign-ups', async () => {
    const owner = await registerShop(app);
    const me = await api(app).get('/api/v1/auth/me').set(bearer(owner.accessToken)).expect(200);
    expect(me.body.isAdmin).toBe(false);
    await api(app).get('/api/v1/admin/signups').set(bearer(owner.accessToken)).expect(403);
    await api(app).get('/api/v1/admin/signups').expect(401);
  });

  it('quietly drops a sign-up that filled in the hidden field', async () => {
    const email = uniqueEmail('bot');
    const res = await api(app)
      .post('/api/v1/auth/register-shop')
      .send({ shopName: 'Bot', fullName: 'Bot', email, password: PASSWORD, acceptTerms: true, website: 'http://spam.example' })
      .expect(201);
    expect(res.body).toEqual({ pending: true });
    expect(await ownerQuery('SELECT 1 FROM users WHERE email = $1', [email])).toEqual([]);
  });

  it('limits sign-ups per client per hour, without slowing logins', async () => {
    const limited = await createTestApp({ SIGNUP_LIMIT_PER_HOUR: 2 });
    try {
      await signUp(limited);
      await signUp(limited);
      await api(limited)
        .post('/api/v1/auth/register-shop')
        .send({ shopName: 'Third', fullName: 'X', email: uniqueEmail('x'), password: PASSWORD, acceptTerms: true })
        .expect(429);
      for (let i = 0; i < 3; i++) {
        await api(limited).post('/api/v1/auth/login').send({ email: uniqueEmail('x'), password: PASSWORD }).expect(401);
      }
    } finally {
      await limited.close();
    }
  });

  it('turns sign-ups away while too many are waiting', async () => {
    await signUp(app, 'Queued Garage'); // so at least one is waiting
    const full = await createTestApp({ MAX_PENDING_SIGNUPS: 1 });
    try {
      const res = await api(full)
        .post('/api/v1/auth/register-shop')
        .send({ shopName: 'One Too Many', fullName: 'X', email: uniqueEmail('x'), password: PASSWORD, acceptTerms: true })
        .expect(503);
      expect(res.body.code).toBe('SIGNUPS_PAUSED');
    } finally {
      await full.close();
    }
  });

  const shops = async () =>
    (await api(app).get('/api/v1/admin/shops').set(bearer(admin.accessToken)).expect(200)).body as {
      shopId: string;
      ownerEmail: string;
      suspended: boolean;
      own: boolean;
    }[];
  const shopIdOf = async (userId: string) =>
    (await ownerQuery<{ shop_id: string }>('SELECT shop_id FROM users WHERE id = $1', [userId]))[0].shop_id;

  it('lists approved shops with usage counts, but not waiting ones', async () => {
    const owner = await registerShop(app, 'Busy Garage');
    await addStaff(app, owner, 'mechanic');
    const waiting = await signUp(app, 'Not Yet');

    const list = await shops();
    expect(list.find((s) => s.ownerEmail === owner.email)).toMatchObject({
      shopName: 'Busy Garage',
      ownerName: 'Shop Owner',
      people: 2,
      workOrders30d: 0,
      lastActive: expect.any(String),
      suspended: false,
      own: false,
    });
    expect(list.some((s) => s.ownerEmail === waiting)).toBe(false);
    expect(list.find((s) => s.ownerEmail === ADMIN_EMAIL)?.own).toBe(true);
  });

  it('suspends a shop: open sessions end, logins are refused, the data stays', async () => {
    const owner = await registerShop(app, 'Rule Breaker');
    const shopId = await shopIdOf(owner.userId);

    await api(app).post(`/api/v1/admin/shops/${shopId}/suspend`).set(bearer(admin.accessToken)).expect(204);
    const cut = await api(app).get('/api/v1/auth/me').set(bearer(owner.accessToken)).expect(401);
    expect(cut.body.code).toBe('SHOP_SUSPENDED');
    await api(app).post('/api/v1/auth/refresh').send({ refreshToken: owner.refreshToken }).expect(401);
    const refused = await api(app).post('/api/v1/auth/login').send({ email: owner.email, password: PASSWORD }).expect(403);
    expect(refused.body.code).toBe('SHOP_SUSPENDED');
    expect((await shops()).find((s) => s.shopId === shopId)?.suspended).toBe(true);

    await api(app).post(`/api/v1/admin/shops/${shopId}/restore`).set(bearer(admin.accessToken)).expect(204);
    await login(app, owner.email);
  });

  it('does not let the operator suspend their own shop', async () => {
    const own = (await shops()).find((s) => s.own)!;
    await api(app).post(`/api/v1/admin/shops/${own.shopId}/suspend`).set(bearer(admin.accessToken)).expect(400);
  });

  it('keeps the shop list and suspending to the operator', async () => {
    const owner = await registerShop(app);
    const shopId = await shopIdOf(owner.userId);
    await api(app).get('/api/v1/admin/shops').set(bearer(owner.accessToken)).expect(403);
    await api(app).post(`/api/v1/admin/shops/${shopId}/suspend`).set(bearer(owner.accessToken)).expect(403);
  });
});
