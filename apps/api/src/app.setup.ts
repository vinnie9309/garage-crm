import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';

/** HTTP-level setup shared by main.ts and the tests. */
export function configureApp(app: NestExpressApplication) {
  // One proxy (Railway's edge) sits in front: use its X-Forwarded-For entry as
  // the client IP, so rate limits apply per client rather than per proxy.
  app.set('trust proxy', 1);
  app.use(helmet()); // security headers; also removes X-Powered-By
  app.setGlobalPrefix('api/v1');
}
