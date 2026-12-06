// Builds made-up api.weather.gov responses with exact, known values, so each test knows
// precisely which go/no-go result the page should show.
export const TZ = 'America/New_York';

const mph2kmh = (v) => v * 1.60934;
const ft2m = (v) => v / 3.28084;
const f2c = (v) => (v - 32) * 5 / 9;

// Values that are all comfortably inside prescription: the page should say GO.
export const GOOD = { windMph: 8, twMph: 12, mhFt: 3000, di: 40, tempF: 75, rh: 45, lvori: 3, windDir: 90, twDir: 90 };

export function fakePoints({ office = 'TBW', city = 'Testville', lat = 29.2897, lng = -82.5356 } = {}) {
  return {
    properties: {
      timeZone: TZ,
      gridId: office,
      forecastGridData: `https://api.weather.gov/gridpoints/${office}/1,1?lat=${lat}&lng=${lng}`,
      relativeLocation: { properties: { city, state: 'FL' } },
    },
  };
}

// One 10-hour block per day, 9 AM to 6 PM Eastern (14:00 UTC in December), for 7 days.
function series(value, days) {
  return Array.from({ length: days }, (_, i) => {
    const start = new Date(Date.UTC(2026, 11, 7 + i, 14)).toISOString().replace('.000Z', '+00:00');
    return { validTime: `${start}/PT10H`, value };
  });
}

// overrides: change any GOOD value. omit: NWS layer names to leave out entirely.
export function fakeGrid(overrides = {}, { omit = [], days = 7, updateTime = '2026-12-07T11:00:00+00:00' } = {}) {
  const v = { ...GOOD, ...overrides };
  const layer = (uom, value) => ({ uom, values: series(value, days) });
  const props = {
    updateTime,
    windSpeed: layer('wmoUnit:km_h-1', mph2kmh(v.windMph)),
    windDirection: layer('wmoUnit:degree_(angle)', v.windDir),
    transportWindSpeed: layer('wmoUnit:km_h-1', mph2kmh(v.twMph)),
    transportWindDirection: layer('wmoUnit:degree_(angle)', v.twDir),
    mixingHeight: layer('wmoUnit:m', ft2m(v.mhFt)),
    dispersionIndex: layer('-', v.di),
    temperature: layer('wmoUnit:degC', f2c(v.tempF)),
    relativeHumidity: layer('wmoUnit:percent', v.rh),
    lowVisibilityOccurrenceRiskIndex: layer('-', v.lvori),
    skyCover: layer('wmoUnit:percent', 20),
    probabilityOfPrecipitation: layer('wmoUnit:percent', 10),
    quantitativePrecipitation: layer('wmoUnit:mm', 0),
    weather: { values: series([{ coverage: null, weather: null, intensity: null }], days) },
  };
  for (const k of omit) delete props[k];
  return { properties: props };
}
