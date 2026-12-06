// Checks specific to the app copy (www/) versus the website copy (repo root).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mockNetwork, openPlanner } from './helpers.mjs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('app copy is the website page with only the Leaflet tags swapped', () => {
  const site = read('../../index.html');
  const app = read('../www/index.html');
  const expected = site
    .replace('<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">', '<link rel="stylesheet" href="vendor/leaflet/leaflet.css">')
    .replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>', '<script src="vendor/leaflet/leaflet.js"></script>');
  expect(app === expected, 'www/index.html differs from the website beyond the Leaflet tags').toBe(true);
});

test('status log line: written inside the app only (used by the iPhone cloud test)', async ({ page }, info) => {
  const logs = [];
  page.on('console', (m) => logs.push(m.text()));
  const inApp = info.project.name === 'app';
  if (inApp) await page.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, Plugins: {} }; });
  await mockNetwork(page);
  await openPlanner(page);
  const line = logs.find((l) => l.startsWith('PlanYourBurn loaded:'));
  if (inApp) expect(line).toBe('PlanYourBurn loaded: Office TBW · near Testville, FL | NWS forecast updated ' +
    new Date('2026-12-07T11:00:00+00:00').toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }));
  else expect(line).toBeUndefined();
});

test('app loads the map library from its own files, not the internet', async ({ page }, info) => {
  test.skip(info.project.name !== 'app', 'app copy only');
  const cdnRequests = [];
  page.on('request', (r) => { if (r.url().includes('cdnjs.cloudflare.com')) cdnRequests.push(r.url()); });
  await mockNetwork(page);
  await openPlanner(page);
  expect(cdnRequests).toEqual([]);
  expect(await page.evaluate(() => typeof L !== 'undefined' && L.version)).toBe('1.9.4');
  await expect(page.locator('.leaflet-control-layers')).toHaveCount(1);
});
