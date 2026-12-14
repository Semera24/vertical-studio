// Automated browser tests (Q17). Uses the browser already installed on the
// machine instead of downloading one: Microsoft Edge on Windows, Google Chrome
// elsewhere. Override with BROWSER_CHANNEL (e.g. "chrome", "msedge").
import { defineConfig } from '@playwright/test';

const channel = process.env.BROWSER_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
const PORT = 5191;

export default defineConfig({
  testDir: 'tests/browser',
  testMatch: '*.spec.ts',
  timeout: 120_000,
  workers: 1,
  reporter: 'list',
  use: { channel, baseURL: `http://localhost:${PORT}`, headless: true },
  webServer: {
    command: `node node_modules/vite/bin/vite.js src/app/export-check --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
