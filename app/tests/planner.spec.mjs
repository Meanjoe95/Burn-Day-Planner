// Safety-net tests for the planner page. They pin down today's behavior so any later
// change that breaks the go/no-go logic is caught.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fakePoints, fakeGrid } from './nws-fake.mjs';
import { mockNetwork, watchErrors, openPlanner, banner, bannerSub, confirm } from './helpers.mjs';

let errors;
test.beforeEach(({ page }) => { errors = watchErrors(page); });
test.afterEach(() => { expect(errors, 'uncaught page errors').toEqual([]); });

test('loads as UNCONFIRMED with sample-value hints and waiting day dots', async ({ page }) => {
  await mockNetwork(page);
  await openPlanner(page);
  await expect(banner(page)).toHaveText('UNCONFIRMED');
  await expect(page.locator('#confirmBtn')).toBeVisible();
  await expect(page.locator('.samplehint').first()).toBeVisible();
  await expect(page.locator('#days .day')).toHaveCount(7);
  await expect(page.locator('#days .day.u')).toHaveCount(7);
  await expect(page.locator('#tiles .tile')).toHaveCount(12);
  await expect(page.locator('#locOffice')).toContainText('Office TBW');
});

test('GO when every value is inside prescription', async ({ page }) => {
  await mockNetwork(page);
  await openPlanner(page);
  await confirm(page);
  await expect(banner(page)).toHaveText('GO');
  await expect(bannerSub(page)).toHaveText('All checked parameters within prescription.');
  await expect(page.locator('#bannerNote')).toContainText('weather and your fuel numbers only');
  await expect(page.locator('#days .day:not(.c):not(.n):not(.u)')).toHaveCount(7);
});

test('editing an input after confirming goes back to UNCONFIRMED', async ({ page }) => {
  await mockNetwork(page);
  await openPlanner(page);
  await confirm(page);
  await expect(banner(page)).toHaveText('GO');
  await page.locator('#kbdi').fill('390');
  await expect(banner(page)).toHaveText('UNCONFIRMED');
  await confirm(page);
  await expect(banner(page)).toHaveText('GO');
});

test('CONDITIONAL GO when a value needs approval (humidity 25%)', async ({ page }) => {
  await mockNetwork(page, { grid: fakeGrid({ rh: 25 }) });
  await openPlanner(page);
  await confirm(page);
  await expect(banner(page)).toHaveText('CONDITIONAL GO');
  await expect(bannerSub(page)).toContainText('1 parameter(s) in the Manager Approval range (humidity 25%)');
  await expect(bannerSub(page)).toContainText('). Manager approval required.');
});

test('CONDITIONAL GO when one value is outside guidelines (transport wind 6 mph)', async ({ page }) => {
  await mockNetwork(page, { grid: fakeGrid({ twMph: 6 }) });
  await openPlanner(page);
  await confirm(page);
  await expect(banner(page)).toHaveText('CONDITIONAL GO');
  await expect(bannerSub(page)).toContainText('1 parameter(s) outside guidelines (transport wind 6 mph), within the 2-parameter max. Manager approval required.');
  await expect(page.locator('.tile.nogo')).toHaveCount(1);
});

test('NO-GO when three values are outside guidelines', async ({ page }) => {
  await mockNetwork(page, { grid: fakeGrid({ twMph: 6, mhFt: 1500, di: 15 }) });
  await openPlanner(page);
  await confirm(page);
  await expect(banner(page)).toHaveText('NO-GO');
  await expect(bannerSub(page)).toContainText('3 parameters outside guidelines (transport wind 6 mph, mixing height 1500 ft, dispersion index 15)');
  await expect(bannerSub(page)).toContainText('That exceeds the 2-parameter maximum. Higher-level approval required.');
  await expect(page.locator('#days .day.n')).toHaveCount(7);
});

test('INCOMPLETE when NWS leaves out mixing height', async ({ page }) => {
  await mockNetwork(page, { grid: fakeGrid({}, { omit: ['mixingHeight'] }) });
  await openPlanner(page);
  await confirm(page);
  await expect(banner(page)).toHaveText('INCOMPLETE');
  await expect(bannerSub(page)).toContainText('Missing: mixing height.');
  await expect(page.locator('#warnBox')).toContainText('Mixing height not reported');
});

test('INCOMPLETE when the KBDI box is empty', async ({ page }) => {
  await mockNetwork(page);
  await openPlanner(page);
  await page.locator('#kbdi').fill('');
  await confirm(page);
  await expect(banner(page)).toHaveText('INCOMPLETE');
  await expect(bannerSub(page)).toContainText('Missing: KBDI or days since rain.');
});

test('missing LVORI does not block GO but is reported', async ({ page }) => {
  await mockNetwork(page, { grid: fakeGrid({}, { omit: ['lowVisibilityOccurrenceRiskIndex'] }) });
  await openPlanner(page);
  await confirm(page);
  await expect(banner(page)).toHaveText('GO');
  await expect(bannerSub(page)).toContainText('LVORI was not checked.');
});

test('smoke cone points downwind (wind from E, plume toward W)', async ({ page }) => {
  await mockNetwork(page, { grid: fakeGrid({ twDir: 90, windDir: 90 }) });
  await openPlanner(page);
  await expect(page.locator('#plumeTxt')).toHaveText('W');
  await expect(page.locator('#windTxt')).toHaveText('from E, 12 mph');
  expect(await page.evaluate(() => !!ssaLayer && !!critLayer)).toBe(true);
});

test('no smoke cone without a wind direction', async ({ page }) => {
  await mockNetwork(page, { grid: fakeGrid({}, { omit: ['windDirection', 'transportWindDirection'] }) });
  await openPlanner(page);
  await expect(page.locator('#plumeTxt')).toHaveText('unknown (no wind direction)');
  expect(await page.evaluate(() => ssaLayer === null && critLayer === null)).toBe(true);
});

test('a slow older forecast cannot overwrite a newer map point', async ({ page }) => {
  await mockNetwork(page, {
    respond: (kind, url) => {
      const isOld = url.includes('29.2897') || url.includes('lat=29.2897');
      const office = isOld ? 'OLD' : 'NEW';
      if (kind === 'points') return { body: fakePoints({ office, lat: isOld ? 29.2897 : 30.1, lng: isOld ? -82.5356 : -83.1 }), delayMs: isOld ? 2500 : 0 };
      return { body: fakeGrid(isOld ? { twMph: 6, mhFt: 1500, di: 15 } : {}) };
    },
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof map !== 'undefined' && map);
  await page.evaluate(() => map.fire('click', { latlng: L.latLng(30.1, -83.1) }));
  await expect(page.locator('#locOffice')).toContainText('Office NEW');
  await page.waitForTimeout(3500); // let the slow old request finish
  await expect(page.locator('#locOffice')).toContainText('Office NEW');
  await expect(page.locator('#locCoords')).toHaveText('30.1000, -83.1000');
  await confirm(page);
  await expect(banner(page)).toHaveText('GO');
});

test('both print buttons prepare their print view and call print', async ({ page }) => {
  await mockNetwork(page);
  await page.addInitScript(() => { window.__prints = 0; window.print = () => { window.__prints++; }; });
  await openPlanner(page);
  await page.locator('#printMapBtn').click();
  await expect.poll(() => page.evaluate(() => window.__prints)).toBe(1);
  await expect(page.locator('body')).toHaveClass(/printing-map/);
  await expect(page.locator('#mapPrintInfo')).toContainText('Forecast day');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.locator('#printTableBtn').click();
  await expect.poll(() => page.evaluate(() => window.__prints)).toBe(2);
  await expect(page.locator('body')).toHaveClass(/printing-table/);
  await expect(page.locator('#printWeekTable table.hourly')).toHaveCount(7);
});

test('real recorded NWS data renders without errors', async ({ page }) => {
  const dir = new URL('./fixtures/', import.meta.url);
  const points = JSON.parse(readFileSync(new URL('live-points.json', dir)));
  const grid = JSON.parse(readFileSync(new URL('live-grid.json', dir)));
  await mockNetwork(page, { points, grid });
  await openPlanner(page);
  await expect(page.locator('#locOffice')).toContainText('Office TBW');
  await expect(page.locator('#days .day')).toHaveCount(7);
  await expect(page.locator('#tiles .tile')).toHaveCount(12);
  await confirm(page);
  await expect(banner(page)).toHaveText(/^(GO|CONDITIONAL GO|NO-GO|INCOMPLETE)$/);
  await expect(page.locator('#hourlyTable tbody tr').first()).toBeVisible();
  await expect(page.locator('#weeklyTable tbody tr')).toHaveCount(20);
});

test('page text: no agency names; tools link and State Forest labels', async ({ page }) => {
  await mockNetwork(page);
  await openPlanner(page);
  const html = await page.content();
  for (const banned of ['FDACS', 'Florida Forest Service', 'Deputy Chief', 'District/Center', 'Forest boundary']) {
    expect(html, `page still contains "${banned}"`).not.toContain(banned);
  }
  await expect(page.locator('.spotlink a').nth(2)).toHaveText('Prescribed Fire Tools and Information →');
  await expect(page.locator('.spotlink a').nth(2)).toHaveAttribute('href', 'https://www.fdacs.gov/Forest-Wildfire/Wildland-Fire/Prescribed-Fire/Prescribed-Fire-Tools-and-Information');
  await expect(page.locator('.fuelnote')).toHaveText("This is a planning estimate based on general fire behavior principles, not an official smoke screening tool's calculation. Always cross-check with an official smoke screening tool, VSmoke-Web, or a test fire.");
  await expect(page.locator('#mapLegend')).toContainText('State Forest');
  await expect(page.locator('.leaflet-control-layers-overlays')).toContainText('State Forest');
});
