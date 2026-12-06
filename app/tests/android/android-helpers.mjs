// Helpers for driving the Plan Your Burn app inside the Android emulator.
// The app's web view is reached through Chrome's debugging protocol (debug builds only).
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

export const APP_ID = 'com.meanjoe95.planyourburn';
const sdk = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA, 'Android', 'Sdk');
const ADB = join(sdk, 'platform-tools', 'adb.exe');

export const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8' }).trim();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function installApk(apk) { return adb('install', '-r', apk); }

export function launchFresh() {
  adb('shell', 'am', 'force-stop', APP_ID);
  adb('shell', 'am', 'start', '-n', `${APP_ID}/.MainActivity`);
}

// Finds the app's web view debug socket and connects Playwright to it.
export async function connectToApp(port = 9333, timeoutMs = 30000) {
  const t0 = Date.now();
  let socket;
  while (Date.now() - t0 < timeoutMs) {
    let pid = '';
    try { pid = adb('shell', 'pidof', APP_ID).split(/\s+/)[0]; } catch { /* not started yet */ }
    const unix = adb('shell', 'cat', '/proc/net/unix');
    socket = pid && unix.split('\n').map((l) => l.trim().split(' ').pop()).find((n) => n === `@webview_devtools_remote_${pid}`);
    if (socket) break;
    await sleep(500);
  }
  if (!socket) throw new Error('app web view debug socket not found (is the app running?)');
  try { adb('forward', '--remove', `tcp:${port}`); } catch {}
  adb('forward', `tcp:${port}`, `localabstract:${socket.slice(1)}`);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  let page;
  while (Date.now() - t0 < timeoutMs && !page) {
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes('localhost'));
    if (!page) await sleep(300);
  }
  if (!page) throw new Error('app page not found in web view');
  return { browser, page };
}

export function screenshot(file) {
  // exec-out returns raw PNG bytes.
  const png = execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 });
  return import('node:fs').then(({ writeFileSync }) => writeFileSync(file, png));
}

// Small assertion helper so failures say exactly what was wrong.
export function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) process.exitCode = 1;
  return ok;
}
