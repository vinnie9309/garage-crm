import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { api, createTestApp, TEST_JWT_SECRET } from './helpers';

const WEB = 'https://app.example.com';

describe('CORS', () => {
  it('lets the web app call the API from its own address, and no other site', async () => {
    const app = await createTestApp({ CORS_ORIGINS: [WEB] });
    try {
      const preflight = await api(app)
        .options('/api/v1/auth/login')
        .set('Origin', WEB)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,authorization,sentry-trace,baggage')
        .expect(204);
      expect(preflight.headers['access-control-allow-origin']).toBe(WEB);
      expect(preflight.headers['access-control-allow-headers']).toBe('Content-Type,Authorization,sentry-trace,baggage');
      expect(preflight.headers['access-control-allow-credentials']).toBeUndefined();

      const other = await api(app).get('/api/v1/health').set('Origin', 'https://other.example.com').expect(200);
      expect(other.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('sends no CORS headers when no web address is set', async () => {
    const app = await createTestApp();
    try {
      const res = await api(app).get('/api/v1/health').set('Origin', WEB).expect(200);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('reads CORS_ORIGINS as a comma-separated list of origins', () => {
    const base = { DATABASE_URL: 'postgres://x', JWT_SECRET: TEST_JWT_SECRET };
    expect(loadConfig({ ...base, CORS_ORIGINS: `${WEB}, http://localhost:5173` }).CORS_ORIGINS).toEqual([WEB, 'http://localhost:5173']);
    expect(loadConfig(base).CORS_ORIGINS).toEqual([]);
    expect(() => loadConfig({ ...base, CORS_ORIGINS: `${WEB}/` })).toThrow(/CORS_ORIGINS/);
  });
});
