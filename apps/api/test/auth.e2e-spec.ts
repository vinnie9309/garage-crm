import type { NestExpressApplication } from '@nestjs/platform-express';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TERMS_VERSION } from '../src/modules/auth/auth.schemas';
import { api, bearer, createTestApp, ownerQuery, PASSWORD, registerShop, uniqueEmail } from './helpers';

describe('auth', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('registers a shop with its owner and logs them in', async () => {
    const shop = await registerShop(app, 'Garage One');

    const me = await api(app).get('/api/v1/auth/me').set(bearer(shop.accessToken)).expect(200);
    expect(me.body).toEqual({
      id: shop.userId,
      email: shop.email,
      fullName: 'Shop Owner',
      role: 'owner',
      active: true,
      deleted: false,
      createdAt: expect.any(String),
      isAdmin: false,
    });
  });

  it('rejects an email that is already registered', async () => {
    const shop = await registerShop(app);
    await api(app)
      .post('/api/v1/auth/register-shop')
      .send({ shopName: 'Copycat', fullName: 'X', email: shop.email.toUpperCase(), password: PASSWORD, acceptTerms: true })
      .expect(409);
  });

  it('validates the request body', async () => {
    const res = await api(app)
      .post('/api/v1/auth/register-shop')
      .send({ shopName: 'Bad', fullName: 'X', email: 'not-an-email', password: 'short' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.details.map((d: { path: string }) => d.path).sort()).toEqual(['acceptTerms', 'email', 'password']);
  });

  it('records which terms the owner accepted, and when', async () => {
    const shop = await registerShop(app, 'Terms Garage');
    const [row] = await ownerQuery<{ terms_version: string; accepted_recently: boolean }>(
      `SELECT s.terms_version, s.terms_accepted_at > now() - interval '1 minute' AS accepted_recently
       FROM shops s JOIN users u ON u.shop_id = s.id WHERE u.id = $1`,
      [shop.userId],
    );
    expect(row).toEqual({ terms_version: TERMS_VERSION, accepted_recently: true });
  });

  it('logs in, and answers a wrong password and an unknown email identically', async () => {
    const shop = await registerShop(app);
    const ok = await api(app).post('/api/v1/auth/login').send({ email: shop.email, password: PASSWORD }).expect(200);
    expect(ok.body).toMatchObject({ accessToken: expect.any(String), refreshToken: expect.any(String), expiresIn: 900 });

    const wrongPassword = await api(app)
      .post('/api/v1/auth/login')
      .send({ email: shop.email, password: 'wrong password!' })
      .expect(401);
    const unknownEmail = await api(app)
      .post('/api/v1/auth/login')
      .send({ email: uniqueEmail('nobody'), password: PASSWORD })
      .expect(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('rotates refresh tokens and treats reuse of an old one as theft', async () => {
    const shop = await registerShop(app);
    const first = await api(app).post('/api/v1/auth/refresh').send({ refreshToken: shop.refreshToken }).expect(200);
    expect(first.body.refreshToken).not.toBe(shop.refreshToken);

    // The rotated-out token is presented again: refuse, and end the newer session too.
    await api(app).post('/api/v1/auth/refresh').send({ refreshToken: shop.refreshToken }).expect(401);
    await api(app).post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401);
  });

  it('logout revokes the refresh token', async () => {
    const shop = await registerShop(app);
    await api(app).post('/api/v1/auth/logout').send({ refreshToken: shop.refreshToken }).expect(204);
    await api(app).post('/api/v1/auth/refresh').send({ refreshToken: shop.refreshToken }).expect(401);
  });

  it('rejects missing, malformed and foreign-signed access tokens', async () => {
    const shop = await registerShop(app);
    await api(app).get('/api/v1/auth/me').expect(401);
    await api(app).get('/api/v1/auth/me').set(bearer('not-a-jwt')).expect(401);

    const forged = await new SignJWT({ shop: '00000000-0000-4000-8000-000000000000', role: 'owner' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(shop.userId)
      .setIssuer('garage-crm')
      .setAudience('garage-crm-api')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('some-other-secret-of-at-least-32-chars!!'));
    await api(app).get('/api/v1/auth/me').set(bearer(forged)).expect(401);
  });

  it('rate-limits login attempts per client', async () => {
    const limited = await createTestApp({ AUTH_RATE_LIMIT_PER_MINUTE: 3 });
    try {
      for (let i = 0; i < 3; i++) {
        await api(limited).post('/api/v1/auth/login').send({ email: uniqueEmail('x'), password: 'guess' }).expect(401);
      }
      await api(limited).post('/api/v1/auth/login').send({ email: uniqueEmail('x'), password: 'guess' }).expect(429);
    } finally {
      await limited.close();
    }
  });

  it('does not hold session refresh to the strict login limit', async () => {
    const limited = await createTestApp({ AUTH_RATE_LIMIT_PER_MINUTE: 3 });
    try {
      for (let i = 0; i < 6; i++) {
        await api(limited).post('/api/v1/auth/refresh').send({ refreshToken: 'x'.repeat(43) }).expect(401);
      }
    } finally {
      await limited.close();
    }
  });

  it('sends security headers and does not advertise the framework', async () => {
    const res = await api(app).get('/api/v1/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
