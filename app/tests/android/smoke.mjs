// Step 3 gate: the app installs and runs on the Android emulator with live NWS data.
// Run (emulator booted): node tests/android/smoke.mjs
import { fileURLToPath } from 'node:url';
import { installApk, launchFresh, connectToApp, screenshot, check, sleep } from './android-helpers.mjs';

const apk = fileURLToPath(new URL('../../android/app/build/outputs/apk/debug/app-debug.apk', import.meta.url));
const shots = process.env.SHOT_DIR || fileURLToPath(new URL('../../test-results/', import.meta.url));

console.log(installApk(apk).split('\n').pop());
launchFresh();
const { browser, page } = await connectToApp();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.waitForFunction(() => {
  const s = document.getElementById('bannerStatus')?.textContent || '';
  return s && !s.startsWith('Loading');
}, null, { timeout: 45000 });

const office = await page.locator('#locOffice').textContent();
check('live NWS office loaded', /^Office [A-Z]{3}/.test(office), office);
check('banner starts UNCONFIRMED', (await page.locator('#bannerStatus').textContent()) === 'UNCONFIRMED');
check('7 forecast days', (await page.locator('#days .day').count()) === 7);
check('12 weather tiles', (await page.locator('#tiles .tile').count()) === 12);
check('map library bundled (Leaflet 1.9.4)', (await page.evaluate(() => window.L && L.version)) === '1.9.4');

await page.locator('#confirmBtn').click();
const call = await page.locator('#bannerStatus').textContent();
check('a go/no-go call after confirming', ['GO', 'CONDITIONAL GO', 'NO-GO', 'INCOMPLETE'].includes(call), call);

// Map tiles come from the internet; wait for some to draw.
await page.locator('#map').scrollIntoViewIfNeeded();
let tiles = 0;
for (let i = 0; i < 30 && tiles === 0; i++) { tiles = await page.locator('#map img.leaflet-tile-loaded').count(); if (!tiles) await sleep(500); }
check('map tiles drawn', tiles > 0, tiles + ' tiles');

await page.evaluate(() => window.scrollTo(0, 0));
await sleep(500);
await screenshot(shots + 'android-step3-top.png');
await page.locator('#map').scrollIntoViewIfNeeded();
await sleep(800);
await screenshot(shots + 'android-step3-map.png');

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(process.exitCode ? 'SMOKE TEST FAILED' : 'SMOKE TEST PASSED');
