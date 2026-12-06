import { defineConfig } from '@playwright/test';

// "website" tests the repo-root index.html (what GitHub Pages serves).
export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { trace: 'off', screenshot: 'only-on-failure' },
  projects: [
    { name: 'website', use: { baseURL: 'http://127.0.0.1:4173' } },
  ],
  webServer: [
    { command: 'node tests/serve.mjs', port: 4173, env: { PORT: '4173' }, reuseExistingServer: false },
  ],
});
