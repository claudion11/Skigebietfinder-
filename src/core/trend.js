// Vergleich mit der Vorwoche. Grundlage sind die Ergebnisse, die der
// Freitags-Job (scripts/notify.js) unter history/ speichert:
//   history/index.json   → { entries: [{ file, saturday, generatedAt }] }
//   history/<datum>.json → schlanke Kopie der Empfehlung (slimResult)

import { addDays } from './dates.js';

/** Nur das Nötigste speichern, damit die Dateien klein bleiben. */
export function slimResult(result) {
  return {
    generatedAt: result.generatedAt,
    saturday: result.days.find((d) => d.key === 'sa')?.date ?? null,
    days: result.days.map((d) => ({
      key: d.key,
      date: d.date,
      ranking: d.ranking.map((e) => ({ resortId: e.resortId, name: e.name, score: e.score, reasons: e.reasons })),
    })),
  };
}

/** Eintrag des Wochenendes genau eine Woche vor `saturday` (oder null). */
export function findPreviousEntry(index, saturday) {
  const target = addDays(saturday, -7);
  const hits = (index?.entries ?? []).filter((e) => e.saturday === target);
  // mehrere Läufe für dasselbe Wochenende → den letzten nehmen
  return hits.sort((a, b) => a.generatedAt.localeCompare(b.generatedAt)).at(-1) ?? null;
}

/**
 * Vergleicht aktuelles Ergebnis mit dem der Vorwoche.
 * Rückgabe: { sa: { winner, byResort: { id: { prev, delta } } }, so: … }
 */
export function compareWithPrevious(result, prev) {
  if (!prev) return null;
  const out = {};
  for (const day of result.days) {
    const p = prev.days.find((d) => d.key === day.key);
    if (!p) continue;
    const byResort = {};
    for (const e of day.ranking) {
      const old = p.ranking.find((x) => x.resortId === e.resortId);
      if (old) byResort[e.resortId] = { prev: old.score, delta: e.score - old.score };
    }
    out[day.key] = { winner: p.ranking[0] ? { name: p.ranking[0].name, score: p.ranking[0].score } : null, byResort };
  }
  return out;
}
