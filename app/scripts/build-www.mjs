// Builds app/www/ (what the phone app shows) from the website's ../index.html.
// The only change: the map library (Leaflet) is bundled with the app instead of loaded
// from the internet, so the map code still works offline. Everything else is copied as-is.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('..', import.meta.url));
const www = app + 'www/';
const CDN_CSS = '<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">';
const CDN_JS = '<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>';

let html = await readFile(app + '../index.html', 'utf8');
for (const tag of [CDN_CSS, CDN_JS]) {
  // Fail loudly if the website's Leaflet tags change, instead of building an app without a map.
  if (html.split(tag).length !== 2) throw new Error('build-www: expected exactly one copy of ' + tag);
}
html = html.replace(CDN_CSS, '<link rel="stylesheet" href="vendor/leaflet/leaflet.css">')
           .replace(CDN_JS, '<script src="vendor/leaflet/leaflet.js"></script>');

await rm(www, { recursive: true, force: true });
await mkdir(www + 'vendor', { recursive: true });
await cp(app + 'node_modules/leaflet/dist', www + 'vendor/leaflet', { recursive: true });
await writeFile(www + 'index.html', html);
console.log('build-www: wrote www/index.html with bundled Leaflet');
