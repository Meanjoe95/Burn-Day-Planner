// Records one real api.weather.gov response for the planner's default point, so the
// tests can check the page against the real NWS data format without depending on today's
// weather. Run: node tests/record-live.mjs
import { writeFile, mkdir } from 'node:fs/promises';

const LAT = '29.2897', LNG = '-82.5356';
const headers = { 'User-Agent': '(plan-your-burn-tests)', Accept: 'application/geo+json' };
const dir = new URL('./fixtures/', import.meta.url);

const pointsRes = await fetch(`https://api.weather.gov/points/${LAT},${LNG}`, { headers });
if (!pointsRes.ok) throw new Error('points lookup failed: ' + pointsRes.status);
const points = await pointsRes.json();

const gridUrl = points.properties.forecastGridData;
const gridRes = await fetch(gridUrl, { headers });
if (!gridRes.ok) throw new Error('grid fetch failed: ' + gridRes.status);
const grid = await gridRes.json();

await mkdir(dir, { recursive: true });
await writeFile(new URL('live-points.json', dir), JSON.stringify(points));
await writeFile(new URL('live-grid.json', dir), JSON.stringify(grid));

const p = grid.properties;
console.log('grid url:', gridUrl);
console.log('timeZone:', points.properties.timeZone, '| updateTime:', p.updateTime);
for (const k of ['windSpeed', 'transportWindSpeed', 'mixingHeight', 'atmosphericDispersionIndex',
  'dispersionIndex', 'temperature', 'relativeHumidity', 'lowVisibilityOccurrenceRiskIndex',
  'twentyFootWindSpeed', 'windDirection', 'transportWindDirection']) {
  const l = p[k];
  console.log(k.padEnd(34), 'uom=' + (l?.uom ?? '-').padEnd(22), 'values=' + (l?.values?.length ?? 0));
}
