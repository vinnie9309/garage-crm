import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { expect, inject } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { CONFIG, type Config } from '../src/config';

export const TEST_JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
export const PASSWORD = 'correct horse battery staple';
/** The operator's login in tests (ADMIN_EMAILS). */
export const ADMIN_EMAIL = 'operator@carm.test';

/** The real app (guards, interceptor, RLS) against the test database. */
export async function createTestApp(overrides: Partial<Config> = {}) {
  const config: Config = {
    DATABASE_URL: inject('appUrl'),
    JWT_SECRET: TEST_JWT_SECRET,
    PORT: 0,
    AUTH_RATE_LIMIT_PER_MINUTE: 1000,
    SIGNUP_LIMIT_PER_HOUR: 1000,
    MAX_PENDING_SIGNUPS: 1000,
    ADMIN_EMAILS: [ADMIN_EMAIL],
    CORS_ORIGINS: [],
    ...overrides,
  };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(CONFIG)
    .useValue(config)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  return app;
}

export const api = (app: NestExpressApplication) => request(app.getHttpServer());
export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
export const uniqueEmail = (prefix: string) => `${prefix}-${randomUUID()}@example.com`;

export interface RegisteredShop {
  email: string;
  password: string;
  accessToken: string;
  refreshToken: string;
  userId: string;
}

/** Signs up a shop, which then waits for approval. Returns the owner's email. */
export async function signUp(app: NestExpressApplication, shopName = 'Test Garage', email = uniqueEmail('owner')) {
  const res = await api(app)
    .post('/api/v1/auth/register-shop')
    .send({ shopName, fullName: 'Shop Owner', email, password: PASSWORD, acceptTerms: true })
    .expect(201);
  expect(res.body).toEqual({ pending: true });
  return email;
}

export async function login(app: NestExpressApplication, email: string, password = PASSWORD): Promise<RegisteredShop> {
  const res = await api(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
  const me = await api(app).get('/api/v1/auth/me').set(bearer(res.body.accessToken)).expect(200);
  return { email, password, ...res.body, userId: me.body.id };
}

/**
 * Registers a fresh shop + owner, approves it straight in the database, and logs
 * the owner in. Each test uses its own shops, so files can run in parallel.
 */
export async function registerShop(app: NestExpressApplication, shopName = 'Test Garage'): Promise<RegisteredShop> {
  const email = await signUp(app, shopName);
  await ownerQuery(`UPDATE shops SET approved_at = now() WHERE id = (SELECT shop_id FROM users WHERE email = $1)`, [email]);
  return login(app, email);
}

/** Runs a query as the owner role (bypasses RLS), to check what is really stored. */
export async function ownerQuery<T extends object>(text: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: inject('ownerUrl') });
  await client.connect();
  try {
    return (await client.query<T>(text, params)).rows;
  } finally {
    await client.end();
  }
}

/** Adds a staff member to the shop and logs them in. */
export async function addStaff(app: NestExpressApplication, owner: RegisteredShop, role: 'advisor' | 'mechanic') {
  const email = uniqueEmail(role);
  const created = await api(app)
    .post('/api/v1/users')
    .set(bearer(owner.accessToken))
    .send({ email, fullName: `Test ${role}`, role, password: PASSWORD })
    .expect(201);
  const login = await api(app).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
  return { id: created.body.id as string, accessToken: login.body.accessToken as string };
}
