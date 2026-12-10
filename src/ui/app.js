// Oberfläche: lädt Konfiguration, holt die Empfehlung und zeichnet sie.
// Die eigentliche Logik steckt in src/core/ – hier nur Darstellung.

import { buildRecommendation } from '../core/recommend.js';
import { fmtDuration, passValid } from '../core/scoring.js';
import { demoFetch } from '../dev/demo-data.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, unit) => (v === null || v === undefined ? '–' : `${v}${unit}`);

const PART_LABELS = {
  weather: 'Wetter',
  freshSnow: 'Neuschnee',
  snowDepth: 'Schneehöhe',
  travel: 'Anfahrt',
  pass: 'Snowcard',
};

let state = { result: null, activeDay: null, demo: false };

async function loadJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path} konnte nicht geladen werden`);
  return res.json();
}

async function run(demo) {
  state.demo = demo;
  $('meta').textContent = 'ab München · lädt …';
  $('banner').hidden = true;
  try {
    const [resortsCfg, weightsCfg] = await Promise.all([
      loadJson('config/resorts.json'),
      loadJson('config/weights.json'),
    ]);
    const result = await buildRecommendation({
      resortsCfg,
      weightsCfg,
      fetchFn: demo ? demoFetch() : fetch.bind(window),
    });
    state.result = result;
    state.activeDay = state.activeDay ?? result.days[0]?.key;
    render();
    const time = new Date(result.generatedAt).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    $('meta').textContent = `ab ${resortsCfg.origin.name} · Stand ${time}`;
    if (demo) showBanner('Demo-Modus: erfundene Wetterdaten. <a href="./">Echte Daten laden</a>');
  } catch (err) {
    console.error(err);
    $('meta').textContent = 'ab München';
    showBanner(`Daten konnten nicht geladen werden (${esc(err.message)}).<br><button id="retry">Nochmal versuchen</button> <button id="demoBtn">Demo-Daten zeigen</button>`);
    $('retry').onclick = () => run(false);
    $('demoBtn').onclick = () => run(true);
  }
}

function showBanner(html) {
  $('banner').innerHTML = html;
  $('banner').hidden = false;
}

function render() {
  const { days } = state.result;

  // Oben: Empfehlung pro Tag
  $('hero').innerHTML = days.map((d) => {
    const best = d.ranking[0];
    if (!best) return `<article class="pick empty"><div class="day">${esc(d.label)}</div><div class="name">Keine Daten</div></article>`;
    return `<article class="pick">
      <div class="day">${esc(d.label)}</div>
      <div class="name">${esc(best.name)}</div>
      <div class="why">${best.reasons.map(esc).join(' · ')}</div>
      <div class="score" aria-label="Score ${best.score}">${best.score}</div>
    </article>`;
  }).join('');

  // Tabs Sa/So
  $('dayTabs').innerHTML = days.map((d) =>
    `<button role="tab" data-day="${d.key}" aria-selected="${d.key === state.activeDay}">${d.label.slice(0, 2)}</button>`
  ).join('');
  $('dayTabs').querySelectorAll('button').forEach((b) => {
    b.onclick = () => { state.activeDay = b.dataset.day; render(); };
  });

  // Ranking
  const day = days.find((d) => d.key === state.activeDay) ?? days[0];
  $('list').innerHTML = day.ranking.map((e, i) => rowHtml(e, i)).join('');
}

function rowHtml(e, i) {
  const s = e.summit;
  const v = e.valley;
  const facts = [
    `Neuschnee ${fmt(s.freshSnowCm, ' cm')}`,
    `Sonne ${fmt(s.sunHours, ' h')}`,
    `Wind ${fmt(s.windMax, ' km/h')}`,
    `${fmtDuration(e.resort.travelMinutes)}`,
  ].join(' · ');

  const parts = Object.entries(PART_LABELS).map(([k, label]) => {
    const pct = Math.round((e.parts[k] ?? 0) * 100);
    return `<span>${label}</span><span class="pbar"><i style="width:${pct}%"></i></span><span class="pv">${pct}</span>`;
  }).join('');

  return `<li><details>
    <summary>
      <span class="rname">${i + 1}. ${esc(e.name)}</span>
      <span class="rscore">${e.score}</span>
      <span class="bar"><i style="width:${e.score}%"></i></span>
      <span class="facts">${facts}</span>
    </summary>
    <div class="detail">
      <p class="why">${e.reasons.map(esc).join(' · ')}</p>
      <table>
        <tr><th></th><th style="text-align:right">Berg (${e.resort.summit.elevation} m)</th><th style="text-align:right">Tal (${e.resort.valley.elevation} m)</th></tr>
        <tr><th>Temperatur Ø</th><td>${fmt(s.tempAvg, ' °C')}</td><td>${fmt(v.tempAvg, ' °C')}</td></tr>
        <tr><th>Schneehöhe</th><td>${fmt(s.snowDepthCm, ' cm')}</td><td>${fmt(v.snowDepthCm, ' cm')}</td></tr>
        <tr><th>Neuschnee 24 h</th><td>${fmt(s.freshSnowCm, ' cm')}</td><td>${fmt(v.freshSnowCm, ' cm')}</td></tr>
        <tr><th>Sonne (Skizeit)</th><td>${fmt(s.sunHours, ' h')}</td><td>${fmt(v.sunHours, ' h')}</td></tr>
        <tr><th>Wind / Böen</th><td>${fmt(s.windMax, '')} / ${fmt(s.gustMax, ' km/h')}</td><td>${fmt(v.windMax, '')} / ${fmt(v.gustMax, ' km/h')}</td></tr>
        <tr><th>Bewölkung Ø</th><td>${fmt(s.cloudAvg, ' %')}</td><td>${fmt(v.cloudAvg, ' %')}</td></tr>
      </table>
      <div class="parts">${parts}</div>
      <p>Anfahrt ca. ${fmtDuration(e.resort.travelMinutes)} · Snowcard Tirol: ${passValid(e.resort) ? 'gilt' : 'gilt nicht'}</p>
      ${e.resort.liftStatusUrl ? `<p><a href="${esc(e.resort.liftStatusUrl)}" target="_blank" rel="noopener">Lifte &amp; Pisten (offizielle Seite) →</a></p>` : ''}
    </div>
  </details></li>`;
}

const demo = new URLSearchParams(location.search).has('demo');
run(demo);
