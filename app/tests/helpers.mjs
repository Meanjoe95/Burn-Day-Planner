// Shared test setup: answers every network request the page makes, so tests never depend
// on the internet or today's weather.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fakePoints, fakeGrid } from './nws-fake.mjs';

const nm = (p) => fileURLToPath(new URL('../node_modules/' + p, import.meta.url));
const LEAFLET_JS = readFileSync(nm('leaflet/dist/leaflet.js'));
const LEAFLET_CSS = readFileSync(nm('leaflet/dist/leaflet.css'));
// 1x1 transparent PNG for map tiles.
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/**
 * opts.points / opts.grid: fixed NWS responses (objects), or
 * opts.respond(kind, url) -> {body, delayMs} for full control per request.
 */
export async function mockNetwork(page, opts = {}) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/cdnjs\.cloudflare\.com\/.*leaflet\.min\.js/, (r) => r.fulfill({ body: LEAFLET_JS, contentType: 'text/javascript' }));
  await page.route(/cdnjs\.cloudflare\.com\/.*leaflet\.min\.css/, (r) => r.fulfill({ body: LEAFLET_CSS, contentType: 'text/css' }));
  await page.route(/server\.arcgisonline\.com/, (r) => r.fulfill({ body: BLANK_PNG, contentType: 'image/png' }));
  await page.route(/api\.weather\.gov\/(points|gridpoints)\//, async (route) => {
    // opts.isOffline(): when true, NWS requests fail like they do with no signal.
    if (opts.isOffline && opts.isOffline()) return route.abort('internetdisconnected');
    const url = route.request().url();
    const kind = url.includes('/points/') ? 'points' : 'grid';
    let body, delayMs = 0, status = 200;
    if (opts.respond) ({ body, delayMs = 0, status = 200 } = await opts.respond(kind, url));
    else body = kind === 'points' ? (opts.points ?? fakePoints()) : (opts.grid ?? fakeGrid());
    if (delayMs) await new Promise((res) => setTimeout(res, delayMs));
    await route.fulfill({ status, body: JSON.stringify(body), contentType: 'application/geo+json' }).catch(() => {});
  });
}

/** Collects uncaught page errors; tests assert this stays empty. */
export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Opens the planner and waits until the forecast has rendered (or failed). */
export async function openPlanner(page, path = '/index.html') {
  await page.goto(path);
  await page.waitForFunction(() => {
    const s = document.getElementById('bannerStatus').textContent;
    return s && !s.startsWith('Loading');
  });
}

export const banner = (page) => page.locator('#bannerStatus');
export const bannerSub = (page) => page.locator('#bannerSub');
export const confirm = (page) => page.locator('#confirmBtn').click();
