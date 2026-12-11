import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lin, scoreDay, buildReasons, fmtDuration } from '../src/core/scoring.js';
import { weekendDates, dayLabel } from '../src/core/dates.js';
import { summarizeDay } from '../src/core/weather.js';
import { buildRecommendation } from '../src/core/recommend.js';
import { demoFetch, stationNamesFrom } from '../src/dev/demo-data.js';
import { stationReading } from '../src/core/stations.js';
import { dangerFor } from '../src/core/avalanche.js';
import { slimResult, findPreviousEntry, compareWithPrevious } from '../src/core/trend.js';
import { formatNotification } from '../src/core/message.js';
import { pointsFor, explainLead } from '../src/core/scoring.js';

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
  const res = await buildRecommendation({ resortsCfg, weightsCfg: cfg, fetchFn: demoFetch(now, resortsCfg), now });
  assert.equal(res.stationsAvailable, true);
  assert.equal(res.days.length, 2);
  for (const d of res.days) {
    assert.equal(d.ranking.length, resortsCfg.resorts.length);
    const scores = d.ranking.map((e) => e.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  }
});

test('Messstation: Werte auslesen, unbekannte Station → null', () => {
  const features = [{ geometry: { coordinates: [11.9, 47.3, 1834] }, properties: { name: 'A', HS: 59.4, HSD24: 12.2, date: 'x' } }];
  assert.deepEqual(stationReading(features, 'A'), { name: 'A', elevation: 1834, snowDepthCm: 59, change24hCm: 12, measuredAt: 'x' });
  assert.equal(stationReading(features, 'B'), null);
  assert.equal(stationReading(null, 'A'), null);
});

test('gemessene Schneehöhe hat Vorrang vor Modellwert', () => {
  const lowModel = { ...perfect, snowDepthCm: 10 };
  const withStation = scoreDay(resort, lowModel, lowModel, cfg, { summit: { snowDepthCm: 200 } });
  const without = scoreDay(resort, lowModel, lowModel, cfg);
  assert.equal(withStation.parts.snowDepth, 1);
  assert.equal(without.parts.snowDepth, 0);
});

test('Konfiguration: Arlberg ohne Snowcard, alle Stationsnamen gesetzt oder null', () => {
  const arl = resortsCfg.resorts.find((r) => r.id === 'arlberg');
  assert.equal(arl.snowcardTirol, false);
  for (const r of resortsCfg.resorts) {
    assert.ok(r.valley.elevation < r.summit.elevation, r.id);
    assert.ok('snowStations' in r, r.id);
  }
});

test('Lawinenstufe: Region inkl. Unterregion, Höhenaufteilung', () => {
  const b = [{ regions: [{ regionID: 'AT-07-17' }], validTime: { endTime: 'x' },
    dangerRatings: [{ mainValue: 'moderate', elevation: { upperBound: 'treeline' } }, { mainValue: 'considerable', elevation: { lowerBound: 'treeline' } }] }];
  const d = dangerFor(b, 'AT-07-17-01');
  assert.equal(d.level, 3);
  assert.equal(d.below, 2);
  assert.equal(d.above, 3);
  assert.equal(d.bound, 'Waldgrenze');
  assert.equal(dangerFor(b, 'AT-07-18'), null);
  assert.equal(dangerFor(b, null), null);
});

test('Punkte ergeben zusammen den Score (ohne Abzug)', () => {
  const r = scoreDay(resort, perfect, perfect, cfg);
  const sum = Object.values(r.points).reduce((s, p) => s + p.got, 0);
  assert.ok(Math.abs(sum - r.score) <= 1, `${sum} vs ${r.score}`);
  assert.equal(pointsFor({ weather: 1 }, cfg).weather.max, 30);
});

test('explainLead nennt die größten Vorsprünge', () => {
  const a = { points: { weather: { got: 25 }, freshSnow: { got: 20 }, travel: { got: 10 } }, penalty: 0 };
  const b = { points: { weather: { got: 10 }, freshSnow: { got: 18 }, travel: { got: 15 } }, penalty: 0 };
  assert.deepEqual(explainLead(a, b).map((x) => [x.label, x.diff]), [['Wetter', 15], ['Neuschnee', 2]]);
});

test('Vorwoche finden und vergleichen, Nachricht formatieren', async () => {
  const now = new Date('2026-12-11T16:00:00Z');
  const res = await buildRecommendation({ resortsCfg, weightsCfg: cfg, fetchFn: demoFetch(now, resortsCfg), now });
  const slim = slimResult(res);
  assert.equal(slim.saturday, '2026-12-12');
  const prev = structuredClone(slim);
  prev.saturday = '2026-12-05';
  prev.days.forEach((d) => d.ranking.forEach((e) => { e.score -= 5; }));
  const index = { entries: [
    { file: 'a.json', saturday: '2026-11-28', generatedAt: '2026-11-27T16:00:00Z' },
    { file: 'b.json', saturday: '2026-12-05', generatedAt: '2026-12-04T16:00:00Z' },
  ] };
  assert.equal(findPreviousEntry(index, '2026-12-12').file, 'b.json');
  assert.equal(findPreviousEntry(index, '2026-12-19'), null);
  const trend = compareWithPrevious(res, prev);
  const first = res.days[0].ranking[0];
  assert.equal(trend[res.days[0].key].byResort[first.resortId].delta, 5);
  const msg = formatNotification(res, trend, 'https://x');
  assert.match(msg.message, /^Sa, 12\.12\.: /);
  assert.match(msg.message, /Vorwoche: /);
  assert.match(msg.message, /Details: https:\/\/x$/);
});
