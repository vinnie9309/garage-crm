import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { inject } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { CONFIG, type Config } from '../src/config';

export const TEST_JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
export const PASSWORD = 'correct horse battery staple';

/** The real app (guards, interceptor, RLS) against the test database. */
export async function createTestApp(overrides: Partial<Config> = {}) {
  const config: Config = {
    DATABASE_URL: inject('appUrl'),
    JWT_SECRET: TEST_JWT_SECRET,
    PORT: 0,
    AUTH_RATE_LIMIT_PER_MINUTE: 1000,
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

/** Registers a fresh shop + owner. Each test uses its own shops, so files can run in parallel. */
export async function registerShop(app: NestExpressApplication, shopName = 'Test Garage'): Promise<RegisteredShop> {
  const email = uniqueEmail('owner');
  const res = await api(app)
    .post('/api/v1/auth/register-shop')
    .send({ shopName, fullName: 'Shop Owner', email, password: PASSWORD, acceptTerms: true })
    .expect(201);
  const me = await api(app).get('/api/v1/auth/me').set(bearer(res.body.accessToken)).expect(200);
  return { email, password: PASSWORD, ...res.body, userId: me.body.id };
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
