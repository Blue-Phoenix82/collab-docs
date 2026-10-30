import { defineConfig, devices } from '@playwright/test';
import {
  API_BASE_URL,
  CLIENT_BASE_URL,
  E2E_API_PORT,
  E2E_CLIENT_PORT,
} from './e2e/support/env';

const isCI = Boolean(process.env.CI);
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  outputDir: './test-results',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  // The suite shares one API process, one Yjs room registry, and one database.
  // A single worker keeps real-time assertions deterministic.
  workers: 1,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: CLIENT_BASE_URL,
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'node e2e/support/start-api.mjs',
      url: `${API_BASE_URL}/health/ready`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        ...(process.env as Record<string, string>),
        E2E_API_PORT: String(E2E_API_PORT),
        E2E_CLIENT_PORT: String(E2E_CLIENT_PORT),
      },
    },
    {
      command: `${npmCommand} run dev --workspace=client`,
      url: CLIENT_BASE_URL,
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        ...(process.env as Record<string, string>),
        VITE_DEV_HOST: '127.0.0.1',
        VITE_DEV_PORT: String(E2E_CLIENT_PORT),
        VITE_DEV_API_TARGET: API_BASE_URL,
        // Same-origin API requests go through the Vite proxy; Socket.IO uses
        // the API origin directly.
        VITE_API_URL: '',
        VITE_WS_URL: API_BASE_URL,
      },
    },
  ],
});
