import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { CONFIG, type Config } from './config';

/** HTTP-level setup shared by main.ts and the tests. */
export function configureApp(app: NestExpressApplication) {
  // One proxy (Railway's edge) sits in front: use its X-Forwarded-For entry as
  // the client IP, so rate limits apply per client rather than per proxy.
  app.set('trust proxy', 1);
  app.use(helmet()); // security headers; also removes X-Powered-By
  // The web app is deployed apart from the API, on its own address, so browsers
  // need CORS to call it. Logins use Bearer tokens, not cookies, so no credentials.
  // sentry-trace and baggage link a browser's trace in Sentry to the API's.
  const { CORS_ORIGINS } = app.get<Config>(CONFIG);
  if (CORS_ORIGINS.length > 0) {
    app.enableCors({ origin: CORS_ORIGINS, allowedHeaders: ['Content-Type', 'Authorization', 'sentry-trace', 'baggage'], maxAge: 600 });
  }
  app.setGlobalPrefix('api/v1');
}
