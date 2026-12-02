import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The API runs separately on :3000 in development; same-origin /api calls avoid CORS.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
