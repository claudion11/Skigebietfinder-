// Erzeugt erfundene Wetterdaten im Open-Meteo-Format.
// Nur für Demo (?demo in der URL), Tests und Offline-Entwicklung.

import { berlinDateString, addDays } from '../core/dates.js';
import { OPEN_METEO_URL } from '../core/weather.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function demoResponse(url, now = new Date()) {
  const p = new URL(url).searchParams;
  const lats = p.get('latitude').split(',').map(Number);
  const elevs = p.get('elevation').split(',').map(Number);
  const start = addDays(berlinDateString(now), -1);

  return lats.map((lat, li) => {
    const rand = rng(Math.round(lat * 1000) + li * 7919);
    const elev = elevs[li];
    const hourly = {
      time: [], temperature_2m: [], snowfall: [], snow_depth: [], cloud_cover: [],
      sunshine_duration: [], wind_speed_10m: [], wind_gusts_10m: [],
    };
    let depth = 0.3 + elev / 2000; // höher = mehr Schnee
    for (let d = 0; d < 9; d++) {
      const date = addDays(start, d);
      const cloudyDay = rand();      // 0 = klar, 1 = bedeckt
      const snowyNight = rand() > 0.6;
      const windy = rand();
      for (let hr = 0; hr < 24; hr++) {
        hourly.time.push(`${date}T${String(hr).padStart(2, '0')}:00`);
        const cloud = Math.min(100, Math.max(0, cloudyDay * 100 + (rand() - 0.5) * 40 - (hr > 10 ? 15 : 0)));
        const day = hr >= 8 && hr <= 16;
        const snow = snowyNight && (hr < 8 || hr > 20) ? rand() * 1.5 * (elev / 1500) : 0;
        depth += snow / 100;
        hourly.temperature_2m.push(Math.round((4 - elev * 0.0065 + (day ? 3 : -2) + (rand() - 0.5) * 2) * 10) / 10);
        hourly.snowfall.push(Math.round(snow * 10) / 10);
        hourly.snow_depth.push(Math.round(depth * 100) / 100);
        hourly.cloud_cover.push(Math.round(cloud));
        hourly.sunshine_duration.push(day ? Math.round(3600 * (1 - cloud / 100)) : 0);
        const ws = 5 + windy * 40 * (elev / 1800) + rand() * 8;
        hourly.wind_speed_10m.push(Math.round(ws));
        hourly.wind_gusts_10m.push(Math.round(ws * 1.6));
      }
    }
    return { latitude: lat, elevation: elev, hourly };
  });
}

/** Erfundene Messstationen im GeoJSON-Format des LWD Tirol. */
export function demoStations(names = []) {
  const rand = rng(names.join('').length || 1);
  return {
    type: 'FeatureCollection',
    features: names.map((name) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [11.5, 47.2, 1000 + Math.round(rand() * 1200)] },
      properties: { name, HS: Math.round(20 + rand() * 120), HSD24: Math.round(rand() * 10), date: new Date().toISOString() },
    })),
  };
}

/** Erfundener Lawinenbericht im CAAML-v6-Format. */
export function demoBulletins(regionIds = []) {
  const vals = ['low', 'moderate', 'considerable', 'moderate', 'high'];
  return {
    bulletins: regionIds.map((id, i) => ({
      regions: [{ regionID: id }],
      validTime: { endTime: new Date(Date.now() + 8 * 3600e3).toISOString() },
      dangerRatings: [
        { mainValue: vals[i % 3], elevation: { upperBound: 'treeline' } },
        { mainValue: vals[(i % 4) + 1], elevation: { lowerBound: 'treeline' } },
      ],
    })),
  };
}

/** fetch-Ersatz, der Demo-Daten liefert. resortsCfg: Inhalt von resorts.json. */
export function demoFetch(now = new Date(), resortsCfg = { resorts: [] }) {
  const regions = [...new Set(resortsCfg.resorts.map((r) => r.avalancheRegion).filter(Boolean))];
  return async (url) => {
    let body;
    if (url.startsWith(OPEN_METEO_URL)) body = demoResponse(url, now);
    else if (url === resortsCfg.avalancheSource) body = demoBulletins(regions);
    else if (url.startsWith('history/')) return { ok: false, status: 404, json: async () => ({}) };
    else body = demoStations(stationNamesFrom(resortsCfg));
    return { ok: true, status: 200, json: async () => body };
  };
}

/** Alle in resorts.json eingetragenen Stationsnamen. */
export function stationNamesFrom(resortsCfg) {
  return [...new Set(resortsCfg.resorts.flatMap((r) => [r.snowStations?.summit, r.snowStations?.valley]).filter(Boolean))];
}
