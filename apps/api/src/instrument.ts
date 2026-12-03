import { existsSync } from 'node:fs';
import * as Sentry from '@sentry/nestjs';

/**
 * Error reporting. Loaded before anything else (see main.ts), so Sentry can
 * hook into HTTP and Postgres as they load. Without SENTRY_DSN it stays off:
 * local development, CI and tests send nothing.
 */
if (existsSync('.env')) process.loadEnvFile();

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV ?? 'development',
  release: process.env.RAILWAY_GIT_COMMIT_SHA, // set by Railway on every deploy
  // Production traces one request in five; development traces all, to see them while testing.
  // Errors are always sent.
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.2 : 1,
  // Customer names, phones, VINs and tokens pass through requests, queries and
  // variables. Send none of them: the route, the stack trace and ids are enough.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    stackFrameVariables: false,
  },
});
