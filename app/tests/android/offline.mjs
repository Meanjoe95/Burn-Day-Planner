// Step 5 gate: offline behavior on the emulator, using real airplane mode.
// Run (emulator booted, app built): node tests/android/offline.mjs
import { fileURLToPath } from 'node:url';
import { adb, APP_ID, installApk, launchFresh, connectToApp, screenshot, check, sleep } from './android-helpers.mjs';

const apk = fileURLToPath(new URL('../../android/app/build/outputs/apk/debug/app-debug.apk', import.meta.url));
const shots = fileURLToPath(new URL('../../test-results/', import.meta.url));
const KEY = 'planyourburn.lastForecast.v1';
const SIX_H = 6 * 3600_000;
const errors = [];

async function airplane(on) {
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', on ? 'enable' : 'disable');
  await sleep(on ? 3000 : 8000); // give the network time to drop / come back
}
async function open() {
  launchFresh();
  const s = await connectToApp();
  s.page.on('pageerror', (e) => errors.push(e.message));
  await s.page.waitForFunction(() => {
    const t = document.getElementById('liveTag').textContent;
    return /^(Offline|NWS forecast updated|Fetch failed)/.test(t);
  }, null, { timeout: 45000 });
  return s;
}
const text = (page, sel) => page.locator(sel).textContent();

console.log(installApk(apk).split('\n').pop());
adb('shell', 'pm', 'clear', APP_ID); // start with nothing saved
try {
  // 1. Offline with nothing saved.
  await airplane(true);
  let { browser, page } = await open();
  check('no save: banner says OFFLINE', (await text(page, '#bannerStatus')) === 'OFFLINE');
  check('no save: clear message', (await text(page, '#bannerSub')).startsWith('Offline, no forecast saved'));
  await screenshot(shots + 'android-step5-nothing-saved.png');
  await browser.close();

  // 2. Online once: the forecast gets saved.
  await airplane(false);
  ({ browser, page } = await open());
  check('online: live forecast loaded', (await text(page, '#liveTag')).startsWith('NWS forecast updated'));
  const saved = await page.evaluate((KEY) => JSON.parse(localStorage.getItem(KEY)), KEY);
  check('online: forecast saved on the phone', !!saved && saved.data.days.length === 7);
  const liveAge = Date.now() - new Date(saved.data.updateTime).getTime();
  await browser.close();

  // 3. Offline with that real saved forecast: the 6-hour rule decides.
  await airplane(true);
  ({ browser, page } = await open());
  check('offline: shows the saved forecast', (await text(page, '#liveTag')) === 'Offline: showing saved NWS forecast');
  check('offline: map note shown', await page.locator('#mapOfflineMsg').isVisible());
  await page.locator('#confirmBtn').click();
  const fresh = liveAge <= SIX_H;
  const title = await text(page, '#offlineBox .offtitle');
  const call = await text(page, '#bannerStatus');
  console.log(`      real NWS forecast was issued ${(liveAge / 3600_000).toFixed(1)} h ago`);
  check('offline: warning matches the 6-hour rule', title === (fresh ? 'OFFLINE: OLD FORECAST' : 'OFFLINE: FORECAST TOO OLD'), title);
  check('offline: call matches the 6-hour rule', fresh ? call !== 'NO CALL' : call === 'NO CALL', call);
  await screenshot(shots + 'android-step5-saved-real.png');

  // 4. Same, but the saved forecast made 7 hours old: no call.
  await page.evaluate((KEY) => {
    const s = JSON.parse(localStorage.getItem(KEY));
    s.data.updateTime = new Date(Date.now() - 7 * 3600_000).toISOString();
    localStorage.setItem(KEY, JSON.stringify(s));
  }, KEY);
  await sleep(8000); // Android's web storage writes to disk a few seconds after a change
  await browser.close();
  ({ browser, page } = await open());
  await page.locator('#confirmBtn').click();
  check('7 h old: NO CALL', (await text(page, '#bannerStatus')) === 'NO CALL', await text(page, '#bannerStatus'));
  check('7 h old: TOO OLD warning', (await text(page, '#offlineBox .offtitle')) === 'OFFLINE: FORECAST TOO OLD', await text(page, '#offlineBox .offtext'));
  check('7 h old: numbers still shown', (await page.locator('#tiles .tile').count()) === 12);
  check('7 h old: all day dots show no call', (await page.locator('#days .day.u').count()) === 7);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(500);
  await screenshot(shots + 'android-step5-too-old.png');
  await browser.close();
} finally {
  await airplane(false); // always restore the network
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(process.exitCode ? 'OFFLINE TEST FAILED' : 'OFFLINE TEST PASSED');
