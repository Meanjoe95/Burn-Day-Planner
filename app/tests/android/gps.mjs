// Step 4 gate: "Use my location" with the emulator's real location system.
// Run (emulator booted, app built): node tests/android/gps.mjs
import { fileURLToPath } from 'node:url';
import { adb, APP_ID, installApk, launchFresh, connectToApp, screenshot, check, sleep } from './android-helpers.mjs';

const apk = fileURLToPath(new URL('../../android/app/build/outputs/apk/debug/app-debug.apk', import.meta.url));
const shots = fileURLToPath(new URL('../../test-results/', import.meta.url));
const TARGET = { lat: 30.4383, lng: -84.2807 }; // near Tallahassee, FL (NWS office TAE)

const ready = (page) => page.waitForFunction(() => {
  const s = document.getElementById('bannerStatus')?.textContent || '';
  return s && !s.startsWith('Loading');
}, null, { timeout: 45000 });

// Taps an on-screen button (e.g. Android's permission dialog) by its visible text.
async function tapText(re, timeoutMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
    const xml = adb('shell', 'cat', '/sdcard/ui.xml');
    for (const m of xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)) {
      if (re.test(m[1])) {
        const x = (Number(m[2]) + Number(m[4])) >> 1, y = (Number(m[3]) + Number(m[5])) >> 1;
        adb('shell', 'input', 'tap', String(x), String(y));
        return m[1];
      }
    }
    await sleep(700);
  }
  return null;
}

console.log(installApk(apk).split('\n').pop());

// --- Part 1: permission allowed ---
adb('shell', 'pm', 'grant', APP_ID, 'android.permission.ACCESS_FINE_LOCATION');
adb('shell', 'pm', 'grant', APP_ID, 'android.permission.ACCESS_COARSE_LOCATION');
adb('emu', 'geo', 'fix', String(TARGET.lng), String(TARGET.lat));
launchFresh();
let { browser, page } = await connectToApp();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await ready(page);
check('button shown in the app', (await page.locator('#gpsBtn').count()) === 1);
await page.locator('#gpsBtn').click();
await page.waitForFunction(() => /Burn site set|Could not|not given/.test(document.getElementById('gpsMsg').textContent), null, { timeout: 30000 });
const msg = await page.locator('#gpsMsg').textContent();
check('location found', msg.startsWith('Burn site set to your location'), msg);
const [lat, lng] = (await page.locator('#locCoords').textContent()).split(',').map(Number);
check('burn site moved to the GPS point', Math.abs(lat - TARGET.lat) < 0.01 && Math.abs(lng - TARGET.lng) < 0.01, `${lat}, ${lng}`);
await ready(page);
const office = await page.locator('#locOffice').textContent();
check('forecast reloaded for the new point (office TAE)', office.includes('Office TAE'), office);
await screenshot(shots + 'android-step4-gps-allowed.png');
await browser.close();

// --- Part 2: permission refused in Android's own dialog ---
adb('shell', 'pm', 'revoke', APP_ID, 'android.permission.ACCESS_FINE_LOCATION');
adb('shell', 'pm', 'revoke', APP_ID, 'android.permission.ACCESS_COARSE_LOCATION');
adb('shell', 'pm', 'clear-permission-flags', APP_ID, 'android.permission.ACCESS_FINE_LOCATION', 'user-set', 'user-fixed');
adb('shell', 'pm', 'clear-permission-flags', APP_ID, 'android.permission.ACCESS_COARSE_LOCATION', 'user-set', 'user-fixed');
launchFresh();
({ browser, page } = await connectToApp());
page.on('pageerror', (e) => errors.push(e.message));
await ready(page);
const before = await page.locator('#locCoords').textContent();
await page.locator('#gpsBtn').click();
const tapped = await tapText(/^(Don.t allow|Deny)$/i);
check('Android asked for permission and "Don\'t allow" was tapped', !!tapped, tapped || 'dialog not found');
await page.waitForFunction(() => /not given|Could not/.test(document.getElementById('gpsMsg').textContent), null, { timeout: 15000 });
const msg2 = await page.locator('#gpsMsg').textContent();
check('refusal shows a clear message', msg2.startsWith('Location permission was not given'), msg2);
check('burn site unchanged after refusal', (await page.locator('#locCoords').textContent()) === before);
await screenshot(shots + 'android-step4-gps-denied.png');
await browser.close();

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(process.exitCode ? 'GPS TEST FAILED' : 'GPS TEST PASSED');
