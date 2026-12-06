// Offline use (phone app only). Owner's rule: offline, the go/no-go call is shown only if
// NWS issued the saved forecast 6 hours ago or less. tests/android/offline.mjs repeats the
// key cases on the emulator in airplane mode.
import { test, expect } from '@playwright/test';
import { fakePoints, fakeGrid } from './nws-fake.mjs';
import { mockNetwork, watchErrors, openPlanner, banner, bannerSub, confirm } from './helpers.mjs';

const KEY = 'planyourburn.lastForecast.v1';
const H = 3600_000, MIN = 60_000;
let errors;
test.beforeEach(({ page }) => { errors = watchErrors(page); });
test.afterEach(() => { expect(errors, 'uncaught page errors').toEqual([]); });

const fakeNativeApp = (page) => page.addInitScript(() => {
  window.Capacitor = { isNativePlatform: () => true, Plugins: {} };
});

/** Loads online once (which saves the forecast), sets its NWS issue time to `ageMs` ago
 *  (or removes it when ageMs is null), then reopens the app with no signal. */
async function openOfflineWithSave(page, ageMs, net) {
  await openPlanner(page);
  await page.evaluate(({ KEY, ageMs }) => {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (ageMs === null) delete s.data.updateTime;
    else s.data.updateTime = new Date(Date.now() - ageMs).toISOString();
    localStorage.setItem(KEY, JSON.stringify(s));
  }, { KEY, ageMs });
  net.offline = true;
  await page.reload();
  await page.waitForFunction(() => document.getElementById('liveTag').textContent.startsWith('Offline'));
}

test.describe('inside the app', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'app', 'app copy only'));
  let net;
  test.beforeEach(async ({ page }) => {
    net = { offline: false };
    await fakeNativeApp(page);
    await mockNetwork(page, { isOffline: () => net.offline });
  });

  test('a forecast loaded online is saved on the phone', async ({ page }) => {
    await openPlanner(page);
    const saved = await page.evaluate((KEY) => JSON.parse(localStorage.getItem(KEY)), KEY);
    expect(saved.lat).toBe(29.2897);
    expect(saved.data.days).toHaveLength(7);
    expect(saved.data.updateTime).toBe('2026-12-07T11:00:00+00:00');
    await expect(page.locator('#offlineBox')).toBeHidden();
  });

  test('offline, 2 hours old: call shown under an OLD FORECAST warning', async ({ page }) => {
    await openOfflineWithSave(page, 2 * H, net);
    await expect(page.locator('#liveTag')).toHaveText('Offline: showing saved NWS forecast');
    await expect(page.locator('#locOffice')).toHaveText('Office TBW · near Testville, FL (saved)');
    await expect(page.locator('#offlineBox .offtitle')).toHaveText('OFFLINE: OLD FORECAST');
    await expect(page.locator('#offlineBox .offtext')).toContainText('was issued 2 h 0 min ago');
    await expect(page.locator('#offlineBox .offtext')).toContainText('Confirm with a current forecast before burning.');
    await expect(page.locator('#mapOfflineMsg')).toBeVisible();
    await expect(page.locator('#tiles .tile')).toHaveCount(12);
    await confirm(page);
    await expect(banner(page)).toHaveText('GO');
    await expect(page.locator('#days .day.u')).toHaveCount(0);
  });

  test('offline, 7 hours old: NO CALL, numbers still shown', async ({ page }) => {
    await openOfflineWithSave(page, 7 * H, net);
    await expect(page.locator('#offlineBox .offtitle')).toHaveText('OFFLINE: FORECAST TOO OLD');
    await expect(page.locator('#offlineBox .offtext')).toContainText('more than 6 hours old, so no go/no-go call is shown');
    await expect(page.locator('#tiles .tile')).toHaveCount(12);
    await confirm(page);
    await expect(banner(page)).toHaveText('NO CALL');
    await expect(bannerSub(page)).toContainText('Offline: forecast too old, no call. The saved NWS forecast was issued 7 h 0 min ago');
    await expect(page.locator('#bannerNote')).toHaveText('');
    await expect(page.locator('#days .day.u')).toHaveCount(7);
  });

  test('6-hour edge: 5 h 58 min shows the call, 6 h 2 min does not', async ({ page }) => {
    await openOfflineWithSave(page, 6 * H - 2 * MIN, net);
    await confirm(page);
    await expect(banner(page)).toHaveText('GO');
    net.offline = false;
    await openOfflineWithSave(page, 6 * H + 2 * MIN, net);
    await confirm(page);
    await expect(banner(page)).toHaveText('NO CALL');
  });

  test('unknown issue time counts as too old', async ({ page }) => {
    await openOfflineWithSave(page, null, net);
    await confirm(page);
    await expect(banner(page)).toHaveText('NO CALL');
    await expect(bannerSub(page)).toContainText('issued at an unknown time');
  });

  test('the call is withdrawn when the saved forecast crosses 6 hours while the app is open', async ({ page }) => {
    await page.clock.install();
    await openOfflineWithSave(page, 6 * H - 5 * MIN, net);
    await confirm(page);
    await expect(banner(page)).toHaveText('GO');
    await page.clock.fastForward('00:07:00');
    await expect(banner(page)).toHaveText('NO CALL');
    await expect(page.locator('#offlineBox .offtitle')).toHaveText('OFFLINE: FORECAST TOO OLD');
  });

  test('offline with nothing saved: clear message, no call', async ({ page }) => {
    net.offline = true;
    await openPlanner(page);
    await expect(banner(page)).toHaveText('OFFLINE');
    await expect(bannerSub(page)).toHaveText('Offline, no forecast saved. Connect to the internet, then tap Try again.');
    await expect(page.locator('#offlineBox .offtitle')).toHaveText('OFFLINE');
    await expect(page.locator('#confirmBtn')).toBeHidden();
    await expect(page.locator('#tiles .tile')).toHaveCount(0);
  });

  test('Try again loads a fresh forecast once back online', async ({ page }) => {
    await openOfflineWithSave(page, 7 * H, net);
    net.offline = false;
    await page.locator('#retryBtn').click();
    await expect(page.locator('#liveTag')).toContainText('NWS forecast updated');
    await expect(page.locator('#offlineBox')).toBeHidden();
    await expect(page.locator('#mapOfflineMsg')).toBeHidden();
    await confirm(page);
    await expect(banner(page)).toHaveText('GO');
  });

  test('phone reports offline while cached NWS answers still arrive: saved forecast with warning, not "live"', async ({ page }) => {
    // Mimics the phone's web cache: NWS requests still "succeed" though the phone has no signal.
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => sessionStorage.getItem('forceOffline') !== '1' });
    });
    await openPlanner(page);
    await page.evaluate((KEY) => {
      const s = JSON.parse(localStorage.getItem(KEY));
      s.data.updateTime = new Date(Date.now() - 7 * 3600_000).toISOString();
      localStorage.setItem(KEY, JSON.stringify(s));
      sessionStorage.setItem('forceOffline', '1');
    }, KEY);
    await page.reload();
    await page.waitForFunction(() => document.getElementById('liveTag').textContent.startsWith('Offline'));
    await expect(page.locator('#liveTag')).toHaveText('Offline: showing saved NWS forecast');
    await confirm(page);
    await expect(banner(page)).toHaveText('NO CALL');
    // Signal returns: the app refreshes by itself.
    await page.evaluate(() => { sessionStorage.removeItem('forceOffline'); window.dispatchEvent(new Event('online')); });
    await expect(page.locator('#liveTag')).toContainText('NWS forecast updated');
    await expect(page.locator('#offlineBox')).toBeHidden();
  });

  test('the app reopens at the last burn site', async ({ page }) => {
    await openPlanner(page);
    await page.evaluate(() => map.fire('click', { latlng: L.latLng(30.1234, -83.4321) }));
    await expect(page.locator('#locCoords')).toHaveText('30.1234, -83.4321');
    await page.waitForFunction((KEY) => JSON.parse(localStorage.getItem(KEY)).lat === 30.1234, KEY);
    await page.reload();
    await openPlanner(page);
    await expect(page.locator('#locCoords')).toHaveText('30.1234, -83.4321');
    expect(await page.evaluate(() => { const p = marker.getLatLng(); return [p.lat, p.lng]; })).toEqual([30.1234, -83.4321]);
  });
});

test('website: offline behaves exactly as before and saves nothing', async ({ page }, info) => {
  test.skip(info.project.name !== 'website', 'website copy only');
  const net = { offline: false };
  await mockNetwork(page, { isOffline: () => net.offline });
  await openPlanner(page);
  expect(await page.evaluate((KEY) => localStorage.getItem(KEY), KEY)).toBeNull();
  net.offline = true;
  await page.reload();
  await openPlanner(page);
  await expect(banner(page)).toHaveText('No data');
  await expect(page.locator('#liveTag')).toHaveText('Fetch failed');
  await expect(page.locator('#offlineBox')).toHaveCount(0);
});
