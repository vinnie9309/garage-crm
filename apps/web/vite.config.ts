import { sentryVitePlugin } from '@sentry/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// With a Sentry token (production builds), source maps are uploaded to Sentry so
// its stack traces show our code, then deleted: browsers never get them.
// SENTRY_ORG and SENTRY_PROJECT come from the environment too.
const uploadSourceMaps = !!process.env.SENTRY_AUTH_TOKEN;

export default defineConfig({
  plugins: [
    react(),
    uploadSourceMaps &&
      sentryVitePlugin({
        release: { name: process.env.RAILWAY_GIT_COMMIT_SHA },
        sourcemaps: { filesToDeleteAfterUpload: './dist/**/*.map' },
        telemetry: false,
      }),
  ],
  build: { sourcemap: uploadSourceMaps ? 'hidden' : false },
  server: {
    port: 5173,
    // The API runs separately on :3000 in development; same-origin /api calls avoid CORS.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
