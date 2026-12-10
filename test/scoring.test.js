import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lin, scoreDay, buildReasons, fmtDuration } from '../src/core/scoring.js';
import { weekendDates, dayLabel } from '../src/core/dates.js';
import { summarizeDay } from '../src/core/weather.js';
import { buildRecommendation } from '../src/core/recommend.js';
import { demoFetch } from '../src/dev/demo-data.js';

const cfg = JSON.parse(readFileSync(new URL('../config/weights.json', import.meta.url)));
const resortsCfg = JSON.parse(readFileSync(new URL('../config/resorts.json', import.meta.url)));
const resort = { id: 'x', name: 'Test', travelMinutes: 80, snowcardTirol: true };

const perfect = { sunHours: 7, sunFrom: 9, windMax: 10, gustMax: 20, tempAvg: -4, freshSnowCm: 25, snowDuringDayCm: 0, snowDepthCm: 200 };
const awful = { sunHours: 0, sunFrom: null, windMax: 70, gustMax: 110, tempAvg: -20, freshSnowCm: 0, snowDuringDayCm: 0, snowDepthCm: 10 };

test('lin klemmt und funktioniert in beide Richtungen', () => {
  assert.equal(lin(5, 0, 10), 0.5);
  assert.equal(lin(-1, 0, 10), 0);
  assert.equal(lin(99, 0, 10), 1);
  assert.equal(lin(30, 60, 20), 0.75);
  assert.equal(lin(null, 0, 10), 0);
});

test('perfekter Tag nahe 100, schlechter Tag niedrig', () => {
  const good = scoreDay(resort, perfect, perfect, cfg).score;
  const bad = scoreDay(resort, awful, awful, cfg).score;
  assert.ok(good >= 95, `good=${good}`);
  assert.ok(bad <= 30, `bad=${bad}`);
});

test('ungültiger Pass kostet Gewicht + Strafpunkte', () => {
  const a = scoreDay(resort, perfect, perfect, cfg).score;
  const b = scoreDay({ ...resort, snowcardTirol: false }, perfect, perfect, cfg).score;
  assert.equal(a - b, 10 + cfg.passInvalidPenalty);
});

test('Begründung enthält Neuschnee, Sonne und Anfahrt', () => {
  const r = buildReasons(resort, { ...perfect, freshSnowCm: 15, sunHours: 4, sunFrom: 10 }, cfg);
  assert.deepEqual(r, ['15 cm Neuschnee', 'Sonne ab 10 Uhr', '1:20 h Anfahrt']);
});

test('fmtDuration', () => {
  assert.equal(fmtDuration(80), '1:20 h');
  assert.equal(fmtDuration(125), '2:05 h');
});

test('Wochenende: Freitag → Sa+So, Sonntag → So+nächster Sa', () => {
  const fri = weekendDates(new Date('2026-12-11T15:00:00Z'));
  assert.deepEqual(fri.map((d) => d.date), ['2026-12-12', '2026-12-13']);
  const sun = weekendDates(new Date('2026-12-13T10:00:00Z'));
  assert.deepEqual(sun.map((d) => d.key), ['so', 'sa']);
  assert.equal(dayLabel('2026-12-12'), 'Samstag, 12.12.');
});

test('summarizeDay: Neuschnee = 24 h vor 9 Uhr, Sonne nur Skizeit', () => {
  const time = [];
  const snowfall = [];
  const sun = [];
  for (const d of ['2026-12-11', '2026-12-12']) {
    for (let h = 0; h < 24; h++) {
      time.push(`${d}T${String(h).padStart(2, '0')}:00`);
      snowfall.push(d === '2026-12-11' && h === 8 ? 50 : 1); // 8 Uhr Vortag zählt nicht
      sun.push(d === '2026-12-12' && h >= 10 && h < 16 ? 3600 : 0);
    }
  }
  const n = time.length;
  const raw = { hourly: { time, snowfall, sunshine_duration: sun,
    temperature_2m: Array(n).fill(-5), snow_depth: Array(n).fill(1.2), cloud_cover: Array(n).fill(20),
    wind_speed_10m: Array(n).fill(15), wind_gusts_10m: Array(n).fill(25) } };
  const s = summarizeDay(raw, '2026-12-12', { from: 9, to: 16 });
  assert.equal(s.freshSnowCm, 24);
  assert.equal(s.sunHours, 6);
  assert.equal(s.sunFrom, 10);
  assert.equal(s.snowDepthCm, 120);
});

test('Gesamtablauf mit Demo-Daten liefert sortiertes Ranking für beide Tage', async () => {
  const now = new Date('2026-12-11T16:00:00Z');
  const res = await buildRecommendation({ resortsCfg, weightsCfg: cfg, fetchFn: demoFetch(now), now });
  assert.equal(res.days.length, 2);
  for (const d of res.days) {
    assert.equal(d.ranking.length, resortsCfg.resorts.length);
    const scores = d.ranking.map((e) => e.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  }
});
