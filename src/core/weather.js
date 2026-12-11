// Holt Wetterdaten bei Open-Meteo (kostenlos, kein API-Key) und fasst sie
// pro Ort und Tag zu wenigen, für Skifahrer relevanten Werten zusammen.

import { addDays } from './dates.js';

export const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';

export const HOURLY_VARS = [
  'temperature_2m',
  'snowfall',          // cm pro Stunde
  'snow_depth',        // m (Modellwert)
  'cloud_cover',       // %
  'sunshine_duration', // Sekunden Sonne pro Stunde
  'wind_speed_10m',    // km/h
  'wind_gusts_10m',    // km/h
];

/**
 * Jedes Skigebiet hat zwei Abfragepunkte (Tal + Gipfel). Open-Meteo kann
 * mehrere Orte in einer einzigen Anfrage beantworten – das spart Requests.
 * Rückgabe: Liste der Punkte in derselben Reihenfolge wie die Antwort.
 */
export function locationsFor(resorts) {
  return resorts.flatMap((r) => [
    { resortId: r.id, level: 'valley', ...r.valley },
    { resortId: r.id, level: 'summit', ...r.summit },
  ]);
}

export function buildUrl(locations) {
  const p = new URLSearchParams({
    latitude: locations.map((l) => l.lat).join(','),
    longitude: locations.map((l) => l.lon).join(','),
    // Höhe explizit angeben: Open-Meteo rechnet Temperatur etc. auf diese Höhe um.
    elevation: locations.map((l) => l.elevation).join(','),
    hourly: HOURLY_VARS.join(','),
    timezone: 'Europe/Berlin',
    past_days: '1',     // für Neuschnee der Nacht vor einem "heute"-Samstag
    forecast_days: '8', // reicht von jedem Wochentag bis Sonntag
  });
  return `${OPEN_METEO_URL}?${p}`;
}

/** Fragt Open-Meteo ab. fetchFn ist austauschbar (Tests, Demo, Node-Job). */
export async function fetchWeather(locations, fetchFn = fetch) {
  let res;
  try {
    res = await fetchFn(buildUrl(locations));
  } catch {
    // Browser melden Sperren (z. B. Tageslimit, HTTP 429) nur als "Failed to fetch"
    throw new Error('Wetterdienst Open-Meteo nicht erreichbar – evtl. Tageslimit erreicht oder offline');
  }
  const json = await res.json();
  if (!res.ok || json.error) {
    throw new Error(`Open-Meteo: ${json.reason || res.status}`);
  }
  // Bei einem Ort kommt ein Objekt, bei mehreren ein Array.
  return Array.isArray(json) ? json : [json];
}

/**
 * Fasst die Stundenwerte eines Ortes für einen Tag zusammen.
 * - Sonne/Wind/Temperatur: nur während der Skizeit (z. B. 9–16 Uhr)
 * - Neuschnee: Summe der 24 Stunden vor Liftbeginn (Vortag 9 Uhr bis Tag 9 Uhr)
 * - Schneefall tagsüber: separat (bedeutet meist schlechte Sicht)
 * - Schneehöhe: Wert um 12 Uhr
 */
export function summarizeDay(raw, date, skiHours = { from: 9, to: 16 }) {
  const h = raw.hourly;
  const idx = new Map(h.time.map((t, i) => [t, i]));
  const at = (d, hour) => idx.get(`${d}T${String(hour).padStart(2, '0')}:00`);
  const val = (name, i) => (i === undefined ? null : h[name]?.[i] ?? null);

  // Skizeit-Stunden
  const ski = [];
  for (let hr = skiHours.from; hr < skiHours.to; hr++) {
    const i = at(date, hr);
    if (i !== undefined) ski.push({ hr, i });
  }
  if (ski.length === 0) return null; // Tag liegt außerhalb der Vorhersage

  const series = (name) => ski.map(({ i }) => val(name, i)).filter((v) => v !== null);
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  const max = (a) => (a.length ? Math.max(...a) : null);
  const avg = (a) => (a.length ? sum(a) / a.length : null);

  const sunSeconds = series('sunshine_duration');
  const sunHours = sum(sunSeconds) / 3600;
  // Erste Stunde mit mindestens 30 Minuten Sonne
  const firstSun = ski.find(({ i }) => (val('sunshine_duration', i) ?? 0) >= 1800);

  // Neuschnee: 24 h vor Liftbeginn
  const prev = addDays(date, -1);
  let freshSnowCm = 0;
  for (let k = 0; k < 24; k++) {
    const hourAbs = skiHours.from + k; // ab Vortag 9 Uhr
    const d = hourAbs < 24 ? prev : date;
    const i = at(d, hourAbs % 24);
    freshSnowCm += val('snowfall', i) ?? 0;
  }

  const depth = val('snow_depth', at(date, 12));

  return {
    sunHours: round1(sunHours),
    sunFrom: firstSun ? firstSun.hr : null,
    cloudAvg: round0(avg(series('cloud_cover'))),
    windMax: round0(max(series('wind_speed_10m'))),
    gustMax: round0(max(series('wind_gusts_10m'))),
    tempAvg: round1(avg(series('temperature_2m'))),
    tempMin: round1(Math.min(...series('temperature_2m'))),
    tempMax: round1(max(series('temperature_2m'))),
    freshSnowCm: round0(freshSnowCm),
    snowDuringDayCm: round0(sum(series('snowfall'))),
    snowDepthCm: depth === null ? null : round0(depth * 100),
  };
}

function round0(v) { return v === null || Number.isNaN(v) ? null : Math.round(v); }
function round1(v) { return v === null || Number.isNaN(v) ? null : Math.round(v * 10) / 10; }
