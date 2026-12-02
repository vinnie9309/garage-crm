import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';

/**
 * The built React app (apps/web/dist), which the Docker image copies to
 * /app/public. In local development the folder doesn't exist, the frontend
 * runs on Vite's dev server instead, and this does nothing.
 */
const WEB_ROOT = join(__dirname, '..', 'public');

/** Serves the frontend from the same origin as the API, so no CORS is needed. */
export function serveWeb(app: NestExpressApplication) {
  if (!existsSync(join(WEB_ROOT, 'index.html'))) return;

  app.useStaticAssets(WEB_ROOT, {
    index: false, // index.html is sent below, without caching
    setHeaders: (res, path) => {
      // Vite puts a content hash in every file name under assets/, so those never change.
      if (path.startsWith(join(WEB_ROOT, 'assets'))) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  });

  // Any other GET (or HEAD) that isn't an API call or a file is a page of the app
  // (/work-orders/123, ...): send index.html and let React Router show it.
  // A missing file (/assets/old.js) still gets a 404, not a page.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/') || req.path.includes('.')) return next();
    res.setHeader('Cache-Control', 'no-cache'); // always check for a new release
    res.sendFile(join(WEB_ROOT, 'index.html'));
  });
}
