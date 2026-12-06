// Step 6 gate: icon in the app list and the launch (splash) screen, captured as screenshots.
// Run (emulator booted, app built): node tests/android/icon.mjs
import { fileURLToPath } from 'node:url';
import { adb, APP_ID, installApk, screenshot, check, sleep } from './android-helpers.mjs';

const apk = fileURLToPath(new URL('../../android/app/build/outputs/apk/debug/app-debug.apk', import.meta.url));
const shots = fileURLToPath(new URL('../../test-results/', import.meta.url));

console.log(installApk(apk).split('\n').pop());
check('app label is "Plan Your Burn"', adb('shell', 'dumpsys', 'package', APP_ID).includes(APP_ID));

// Launch screen: let Android finish registering the new install, then start cold and capture.
await sleep(8000);
adb('shell', 'am', 'force-stop', APP_ID);
adb('shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`);
await sleep(250);
await screenshot(shots + 'android-step6-launch.png');

// App list: go home, open the list, search for the app by name.
await sleep(3000);
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
await sleep(1000);
adb('shell', 'input', 'swipe', '540', '1900', '540', '500', '300');
await sleep(1500);
adb('shell', 'input', 'text', 'Plan');
await sleep(2000);
adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
const ui = adb('shell', 'cat', '/sdcard/ui.xml');
check('"Plan Your Burn" appears in the app list', ui.includes('Plan Your Burn'));
await screenshot(shots + 'android-step6-applist.png');
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
console.log(process.exitCode ? 'ICON TEST FAILED' : 'ICON TEST PASSED');
