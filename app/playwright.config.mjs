import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const www = fileURLToPath(new URL('./www', import.meta.url));

// "website" tests the repo-root index.html (what GitHub Pages serves).
// "app" tests app/www/index.html (what the phone app shows), built by scripts/build-www.mjs.
export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { trace: 'off', screenshot: 'only-on-failure' },
  projects: [
    { name: 'website', use: { baseURL: 'http://127.0.0.1:4173' } },
    { name: 'app', use: { baseURL: 'http://127.0.0.1:4174' } },
  ],
  webServer: [
    { command: 'node tests/serve.mjs', port: 4173, env: { PORT: '4173' }, reuseExistingServer: false },
    { command: 'node tests/serve.mjs', port: 4174, env: { PORT: '4174', SITE_ROOT: www }, reuseExistingServer: false },
  ],
});
