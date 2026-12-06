// "Use my location" button: app-only. These browser tests use a fake native bridge
// (window.Capacitor) to check each path; tests/android/gps.mjs checks the real emulator GPS.
import { test, expect } from '@playwright/test';
import { fakePoints, fakeGrid } from './nws-fake.mjs';
import { mockNetwork, watchErrors, openPlanner, banner, confirm } from './helpers.mjs';

let errors;
test.beforeEach(({ page }) => { errors = watchErrors(page); });
test.afterEach(() => { expect(errors, 'uncaught page errors').toEqual([]); });

// Default point answers as office HOME; any other point answers as office GPS.
const byPoint = (kind, url) => {
  const home = url.includes('29.2897');
  if (kind === 'points') return { body: fakePoints({ office: home ? 'HOM' : 'GPS', lat: home ? 29.2897 : 30.1234, lng: home ? -82.5356 : -83.4321 }) };
  return { body: fakeGrid() };
};

async function fakeNativeApp(page, mode) {
  await page.addInitScript((mode) => {
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Geolocation: {
          checkPermissions: async () => ({ location: 'prompt' }),
          requestPermissions: async () => ({ location: mode === 'denied' ? 'denied' : 'granted' }),
          getCurrentPosition: async () => {
            if (mode === 'error') throw new Error('location unavailable');
            return { coords: { latitude: 30.1234, longitude: -83.4321, accuracy: 12 } };
          },
        },
      },
    };
  }, mode);
}

test('website: no location button, how-to text unchanged', async ({ page }) => {
  await mockNetwork(page);
  await openPlanner(page);
  await expect(page.locator('#gpsBtn')).toHaveCount(0);
  await expect(page.locator('.howto li').first()).toHaveText('1Tap the map to set your burn site');
});

test.describe('inside the app', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'app', 'app copy only'));

  test('location allowed: burn site moves to the GPS point and reloads', async ({ page }) => {
    await fakeNativeApp(page, 'granted');
    await mockNetwork(page, { respond: byPoint });
    await openPlanner(page);
    await expect(page.locator('.howto li').first()).toHaveText('1Tap the map or use your location to set your burn site');
    await expect(page.locator('#locOffice')).toContainText('Office HOM');
    await page.locator('#gpsBtn').click();
    await expect(page.locator('#locCoords')).toHaveText('30.1234, -83.4321');
    await expect(page.locator('#locOffice')).toContainText('Office GPS');
    await expect(page.locator('#gpsMsg')).toHaveText('Burn site set to your location (accurate to about 12 m).');
    expect(await page.evaluate(() => { const p = marker.getLatLng(); return [p.lat, p.lng]; })).toEqual([30.1234, -83.4321]);
    await confirm(page);
    await expect(banner(page)).toHaveText('GO');
  });

  test('location denied: clear message, burn site unchanged', async ({ page }) => {
    await fakeNativeApp(page, 'denied');
    await mockNetwork(page, { respond: byPoint });
    await openPlanner(page);
    await page.locator('#gpsBtn').click();
    await expect(page.locator('#gpsMsg')).toContainText('Location permission was not given');
    await expect(page.locator('#gpsMsg')).toHaveClass(/err/);
    await expect(page.locator('#locCoords')).toHaveText('29.2897, -82.5356');
    await expect(page.locator('#gpsBtn')).toBeEnabled();
  });

  test('GPS error: clear message, burn site unchanged', async ({ page }) => {
    await fakeNativeApp(page, 'error');
    await mockNetwork(page, { respond: byPoint });
    await openPlanner(page);
    await page.locator('#gpsBtn').click();
    await expect(page.locator('#gpsMsg')).toContainText('Could not get your location (location unavailable)');
    await expect(page.locator('#locCoords')).toHaveText('29.2897, -82.5356');
  });
});
