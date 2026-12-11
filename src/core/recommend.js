// Zentrale Funktion: Konfiguration rein → fertige Empfehlung raus.
// Das Ergebnis ist reines JSON. So kann es später (Phase 2) auch ein
// Freitags-Job in Node erzeugen, als Push verschicken und für den
// Vorwochen-Vergleich speichern – ohne Code doppelt zu schreiben.

import { weekendDates, dayLabel } from './dates.js';
import { locationsFor, fetchWeather, summarizeDay } from './weather.js';
import { fetchStations, stationReading } from './stations.js';
import { scoreDay } from './scoring.js';

/**
 * @param {object} o
 * @param {object} o.resortsCfg  Inhalt von config/resorts.json
 * @param {object} o.weightsCfg  Inhalt von config/weights.json
 * @param {Function} [o.fetchFn] fetch-kompatible Funktion
 * @param {Date} [o.now]
 */
export async function buildRecommendation({ resortsCfg, weightsCfg, fetchFn = fetch, now = new Date() }) {
  const resorts = resortsCfg.resorts.filter((r) => r.enabled !== false);
  const locations = locationsFor(resorts);
  const skiHours = weightsCfg.thresholds.skiHours;

  // Wetter ist Pflicht, Messstationen sind optional (Fehler → Modellwerte).
  const [raw, stations] = await Promise.all([
    fetchWeather(locations, fetchFn),
    fetchStations(resortsCfg.snowStationSources ?? [], fetchFn).catch((err) => {
      console.warn(err.message);
      return null;
    }),
  ]);

  const measuredFor = (resort) => ({
    summit: stationReading(stations, resort.snowStations?.summit),
    valley: stationReading(stations, resort.snowStations?.valley),
  });

  const days = weekendDates(now).map(({ key, date }) => {
    const ranking = resorts
      .map((resort) => {
        const vi = locations.findIndex((l) => l.resortId === resort.id && l.level === 'valley');
        const si = locations.findIndex((l) => l.resortId === resort.id && l.level === 'summit');
        const valley = summarizeDay(raw[vi], date, skiHours);
        const summit = summarizeDay(raw[si], date, skiHours);
        if (!valley || !summit) return null;
        const measured = measuredFor(resort);
        const { score, parts, reasons } = scoreDay(resort, summit, valley, weightsCfg, measured);
        return { resortId: resort.id, name: resort.name, score, parts, reasons, summit, valley, measured, resort };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score);
    return { key, date, label: dayLabel(date), ranking };
  });

  return { generatedAt: now.toISOString(), stationsAvailable: stations !== null, days };
}
