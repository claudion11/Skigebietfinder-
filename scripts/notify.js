#!/usr/bin/env node
// Freitags-Job (Phase 2): Empfehlung berechnen, per ntfy aufs Handy
// schicken und für den Vorwochen-Vergleich unter history/ speichern.
//
//   node scripts/notify.js            → senden + speichern
//   node scripts/notify.js --dry-run  → nur anzeigen, nichts senden/speichern
//   node scripts/notify.js --dry-run --demo → dasselbe mit erfundenen Daten
//
// Umgebungsvariablen:
//   NTFY_TOPIC   geheimer Topic-Name (Pflicht, außer bei --dry-run)
//   NTFY_SERVER  Standard: https://ntfy.sh
//   SITE_URL     Link in der Nachricht (Standard: GitHub-Pages-Adresse)

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { buildRecommendation } from '../src/core/recommend.js';
import { slimResult, findPreviousEntry, compareWithPrevious } from '../src/core/trend.js';
import { formatNotification } from '../src/core/message.js';
import { berlinDateString } from '../src/core/dates.js';
import { demoFetch } from '../src/dev/demo-data.js';

const root = new URL('../', import.meta.url);
const readJson = async (rel) => JSON.parse(await readFile(new URL(rel, root), 'utf8'));
const dryRun = process.argv.includes('--dry-run');
const siteUrl = process.env.SITE_URL || 'https://claudion11.github.io/Skigebietfinder-/';

const [resortsCfg, weightsCfg] = await Promise.all([readJson('config/resorts.json'), readJson('config/weights.json')]);
const demo = process.argv.includes('--demo');
if (demo && !dryRun) throw new Error('--demo nur zusammen mit --dry-run');

// Bis zu 3 Versuche – APIs haken gelegentlich.
async function withRetry(fn, tries = 3) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (err) {
      if (i >= tries) throw err;
      console.warn(`Versuch ${i} fehlgeschlagen (${err.message}), neuer Versuch in ${i * 20} s …`);
      await new Promise((r) => setTimeout(r, i * 20000));
    }
  }
}
const result = await withRetry(() => buildRecommendation({
  resortsCfg, weightsCfg, fetchFn: demo ? demoFetch(new Date(), resortsCfg) : fetch,
}));
const slim = slimResult(result);

// Vorwoche laden (falls vorhanden)
let index = { entries: [] };
try { index = await readJson('history/index.json'); } catch { /* erste Woche */ }
const prevEntry = findPreviousEntry(index, slim.saturday);
const prev = prevEntry ? await readJson(`history/${prevEntry.file}`) : null;
const trend = compareWithPrevious(result, prev);

const { title, message } = formatNotification(result, trend, siteUrl);
console.log(`${title}\n\n${message}\n`);

if (dryRun) process.exit(0);

// 1) Nachricht senden (JSON-Variante von ntfy: Umlaute ohne Probleme)
const topic = process.env.NTFY_TOPIC;
if (!topic) {
  console.error('NTFY_TOPIC fehlt (GitHub: Settings → Secrets and variables → Actions).');
  process.exit(1);
}
const server = (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/$/, '');
const res = await fetch(server, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ topic, title, message, tags: ['skier'], click: siteUrl, priority: 3 }),
});
if (!res.ok) {
  console.error(`ntfy antwortet mit ${res.status}: ${await res.text()}`);
  process.exit(1);
}
console.log('Benachrichtigung gesendet.');

// 2) Für den Vorwochen-Vergleich speichern
const file = `${berlinDateString(new Date(result.generatedAt))}.json`;
await mkdir(new URL('history/', root), { recursive: true });
await writeFile(new URL(`history/${file}`, root), JSON.stringify(slim, null, 1) + '\n');
index.entries = index.entries.filter((e) => e.file !== file);
index.entries.push({ file, saturday: slim.saturday, generatedAt: slim.generatedAt });
index.entries.sort((a, b) => a.generatedAt.localeCompare(b.generatedAt));
await writeFile(new URL('history/index.json', root), JSON.stringify(index, null, 1) + '\n');
console.log(`Gespeichert: history/${file}`);
