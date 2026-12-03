import * as Sentry from '@sentry/react';
import { useEffect } from 'react';
import { createRoutesFromChildren, matchRoutes, Routes, useLocation, useNavigationType } from 'react-router';
import { ApiError } from '../api/client';
import type { User } from '../api/types';

/**
 * Error reporting. Without VITE_SENTRY_DSN (local development, tests) it stays
 * off. Page changes and redirects are recorded as navigations, and calls to the
 * API carry a trace id, so an error in Sentry links to the API request behind it.
 */
export function initSentry() {
  const apiUrl = import.meta.env.VITE_API_URL;
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    integrations: [
      Sentry.reactRouterBrowserTracingIntegration({ useEffect, useLocation, useNavigationType, createRoutesFromChildren, matchRoutes }),
    ],
    // Production traces one page load or navigation in five; development traces all.
    // Errors are always sent.
    tracesSampleRate: import.meta.env.PROD ? 0.2 : 1,
    tracePropagationTargets: [/^\/api\//, ...(apiUrl ? [apiUrl] : [])],
    // Customer names, phones and search terms pass through requests and URLs: send none of them.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ['user-agent'] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
    },
  });
}

/** <Routes> that names each navigation after its route (/work-orders/:id), not the URL. */
export const SentryRoutes = Sentry.wrapReactRouterRouting(Routes);

/** Tags errors with who hit them: the user's id and role only, never their name or email. */
export function identify(user: User | null) {
  Sentry.setUser(user && { id: user.id });
  Sentry.setTag('role', user?.role);
}

/**
 * Whether a failed request or other error is worth a report. The API reports
 * its own 5xx, and 4xx are the user's case (wrong password, duplicate plate);
 * left are code bugs, and failures where the API never answered (a proxy's
 * 502 has none of the API's error codes). A dropped connection while the
 * device is offline is not a bug.
 */
export function isReportable(error: unknown, online: boolean): boolean {
  if (error instanceof ApiError) return error.status >= 500 && error.code === 'ERROR';
  return online;
}

/** Sends an error to Sentry if it is worth a report (see isReportable). */
export function reportError(error: unknown) {
  if (isReportable(error, navigator.onLine)) Sentry.captureException(error);
}
