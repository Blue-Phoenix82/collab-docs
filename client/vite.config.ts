import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Allow the E2E runner (and CI) to isolate the dev server and API target from
// a developer's running services. Defaults match the documented local setup.
const devHost = process.env.VITE_DEV_HOST ?? 'localhost';
const devPort = Number(process.env.VITE_DEV_PORT ?? 5173);
const devApiTarget =
  process.env.VITE_DEV_API_TARGET ?? 'http://localhost:5000';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // Keep this in sync with CLIENT_ORIGIN in the server environment.
    // strictPort prevents a silent fallback to 5174, which would fail CORS.
    host: devHost,
    port: devPort,
    strictPort: true,
    proxy: {
      '/api': {
        target: devApiTarget,
        changeOrigin: true,
        secure: false,
      },
      '/socket.io': {
        target: devApiTarget,
        changeOrigin: true,
        secure: false,
        ws: true,
      },
    },
  },
});
