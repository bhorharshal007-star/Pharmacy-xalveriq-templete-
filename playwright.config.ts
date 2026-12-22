import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Use an already-installed local Chromium if Playwright's pinned build is missing (avoids a download).
// Override with PW_CHROMIUM=path/to/chrome.exe.
const localChromium = process.env.PW_CHROMIUM ?? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1243', 'chrome-win64', 'chrome.exe');
const launchOptions = process.env.PW_EDGE?{channel:'msedge'}:existsSync(localChromium) ? { executablePath: localChromium } : {};

// E2E runs against the BUILT app on a separate port and a separate throwaway database (.data/e2e.db),
// so it never touches the demo database. Run `npm run build` first.
const PORT = 8788;
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure', ...devices['Desktop Chrome'], launchOptions },
  webServer: {
    command: 'npm run db:reset && npm start',
    url: `http://127.0.0.1:${PORT}/api/public/config`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { APP_MODE: 'demo', PORT: String(PORT), DB_PATH: '.data/e2e.db' },
  },
});
