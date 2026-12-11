// Berechnet den Score 0–100 eines Skigebiets für einen Tag.
// Reine Funktionen ohne Netzwerk oder DOM – laufen im Browser und in Node.
//
// Jedes Kriterium wird zuerst auf 0…1 gebracht ("Teilscore"), dann mit den
// Gewichtungen aus config/weights.json gemittelt und auf 0–100 skaliert.
// Gilt der Skipass nicht, wird zusätzlich passInvalidPenalty abgezogen.

/** Lineare Abbildung: x=a → 0, x=b → 1 (geklemmt). Funktioniert auch mit a > b. */
export function lin(x, a, b) {
  if (x === null || x === undefined || Number.isNaN(x)) return 0;
  const t = (x - a) / (b - a);
  return Math.max(0, Math.min(1, t));
}

/**
 * Schneehöhe am Berg für die Bewertung: gemessener Stationswert, falls
 * vorhanden (zuverlässiger), sonst der Modellwert von Open-Meteo.
 */
export function effectiveSnowDepth(summit, measured) {
  const m = measured?.summit?.snowDepthCm;
  if (m !== undefined && m !== null) return { cm: m, source: 'gemessen' };
  return { cm: summit.snowDepthCm, source: 'Modell' };
}

/** Teilscores (je 0…1). */
export function partScores(resort, summit, valley, cfg, measured = null) {
  const t = cfg.thresholds;

  // Wetter: Sonne zählt am meisten, Wind und extreme Kälte ziehen ab.
  const sun = lin(summit.sunHours, 0, t.sunHoursFull);
  const wind = Math.min(
    lin(summit.windMax, t.windBadKmh, t.windCalmKmh),
    lin(summit.gustMax, t.gustBadKmh, t.windCalmKmh * 2),
  );
  const cold = lin(summit.tempAvg, t.coldBadC, t.coldBadC + 8);
  const weather = (0.6 * sun + 0.4 * wind) * (0.8 + 0.2 * cold);

  return {
    weather,
    freshSnow: lin(summit.freshSnowCm, 0, t.freshSnowFullCm),
    snowDepth: lin(effectiveSnowDepth(summit, measured).cm, t.snowDepthMinCm, t.snowDepthFullCm),
    travel: lin(resort.travelMinutes, t.travelWorstMin, t.travelBestMin),
    pass: passValid(resort) ? 1 : 0,
  };
}

export function passValid(resort) {
  return resort.snowcardTirol === true;
}

export function scoreDay(resort, summit, valley, cfg, measured = null) {
  const parts = partScores(resort, summit, valley, cfg, measured);
  const w = cfg.weights;
  const totalWeight = Object.values(w).reduce((s, v) => s + v, 0) || 1;
  let raw = 0;
  for (const [k, weight] of Object.entries(w)) raw += weight * (parts[k] ?? 0);
  let score = (100 * raw) / totalWeight;
  if (!passValid(resort)) score -= cfg.passInvalidPenalty ?? 0;
  score = Math.round(Math.max(0, Math.min(100, score)));

  return { score, parts, reasons: buildReasons(resort, summit, cfg, measured) };
}

/** "80" → "1:20 h" */
export function fmtDuration(min) {
  const h = Math.floor(min / 60);
  const m = String(min % 60).padStart(2, '0');
  return `${h}:${m} h`;
}

/** Kurze Begründung, z. B. ["15 cm Neuschnee", "Sonne ab 10 Uhr", "1:20 h Anfahrt"]. */
export function buildReasons(resort, s, cfg, measured = null) {
  const t = cfg.thresholds;
  const r = [];

  if (s.freshSnowCm >= 5) r.push(`${s.freshSnowCm} cm Neuschnee`);
  else if (s.freshSnowCm >= 1) r.push(`etwas Neuschnee (${s.freshSnowCm} cm)`);

  if (s.snowDuringDayCm >= 3) r.push('Schneefall tagsüber');
  if (s.sunHours >= t.sunHoursFull) r.push('ganztags Sonne');
  else if (s.sunHours >= 1.5 && s.sunFrom !== null) {
    r.push(s.sunFrom > t.skiHours.from ? `Sonne ab ${s.sunFrom} Uhr` : `${Math.round(s.sunHours)} h Sonne`);
  } else if (s.snowDuringDayCm < 3) r.push('kaum Sonne');

  if (s.gustMax >= 70) r.push(`Böen bis ${s.gustMax} km/h`);
  else if (s.windMax >= 35) r.push(`Wind bis ${s.windMax} km/h`);

  const depth = effectiveSnowDepth(s, measured).cm;
  if (depth !== null && depth !== undefined && depth < 50) r.push(`wenig Schnee (${depth} cm am Berg)`);

  r.push(`${fmtDuration(resort.travelMinutes)} Anfahrt`);
  if (!passValid(resort)) r.push('keine Snowcard – Tageskarte nötig');
  return r;
}
