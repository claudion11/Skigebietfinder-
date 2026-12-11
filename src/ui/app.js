// Oberfläche: lädt Konfiguration, holt die Empfehlung und zeichnet sie.
// Die eigentliche Logik steckt in src/core/ – hier nur Darstellung.

import { buildRecommendation } from '../core/recommend.js';
import { fmtDuration, passValid, effectiveSnowDepth, PART_LABELS } from '../core/scoring.js';
import { findPreviousEntry, compareWithPrevious } from '../core/trend.js';
import { demoFetch } from '../dev/demo-data.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, unit) => (v === null || v === undefined ? '–' : `${v}${unit}`);
const num = (v) => String(v).replace('.', ',');
const SHOW_FIRST = 8;

let state = { result: null, weightsCfg: null, trend: null, activeDay: null, demo: false, showAll: false, staleError: null };

// Letztes erfolgreiches Ergebnis im Browser merken: spart Abfragen (1 h)
// und zeigt bei einem Fehler wenigstens den letzten Stand.
const CACHE_KEY = 'skifinder:v2';
const CACHE_MAX_AGE_MS = 60 * 60 * 1000;
function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; }
}
function writeCache(result) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(result)); } catch { /* egal */ }
}

async function loadJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path} konnte nicht geladen werden`);
  return res.json();
}

async function run(demo, force = false) {
  state.demo = demo;
  state.staleError = null;
  $('meta').textContent = 'ab München · lädt …';
  $('banner').hidden = true;
  try {
    const [resortsCfg, weightsCfg] = await Promise.all([
      loadJson('config/resorts.json'),
      loadJson('config/weights.json'),
    ]);
    state.weightsCfg = weightsCfg;

    const cached = readCache();
    const fresh = cached && Date.now() - new Date(cached.generatedAt) < CACHE_MAX_AGE_MS;
    let result;
    if (!demo && fresh && !force) {
      result = cached;
    } else {
      try {
        result = await buildRecommendation({
          resortsCfg,
          weightsCfg,
          fetchFn: demo ? demoFetch(new Date(), resortsCfg) : fetch.bind(window),
        });
        if (!demo) writeCache(result);
      } catch (err) {
        if (demo || !cached) throw err;
        result = cached;
        state.staleError = err.message;
      }
    }
    state.result = result;
    state.activeDay = state.activeDay ?? result.days[0]?.key;
    state.trend = demo ? null : await loadTrend(result);
    render();

    const time = new Date(result.generatedAt).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    $('meta').textContent = `ab ${resortsCfg.origin.name} · ${result.days[0]?.ranking.length ?? 0} Gebiete · Stand ${time}`;
    if (demo) showBanner('Demo-Modus: erfundene Daten. <a href="./">Echte Daten laden</a>');
    else if (state.staleError) showBanner(`Aktuelle Daten nicht abrufbar (${esc(state.staleError)}) – du siehst den letzten gespeicherten Stand.`);
    else if (!result.stationsAvailable) showBanner('Messstationen gerade nicht erreichbar – Schneehöhen sind Modellwerte.');
  } catch (err) {
    console.error(err);
    $('meta').textContent = 'ab München';
    showBanner(`Daten konnten nicht geladen werden (${esc(err.message)}).<br><button id="retry">Nochmal versuchen</button> <button id="demoBtn">Demo-Daten zeigen</button>`);
    $('retry').onclick = () => run(false, true);
    $('demoBtn').onclick = () => run(true);
  }
}

/** Ergebnis der Vorwoche aus history/ (vom Freitags-Job gespeichert). */
async function loadTrend(result) {
  try {
    const sat = result.days.find((d) => d.key === 'sa')?.date;
    const index = await loadJson('history/index.json');
    const entry = findPreviousEntry(index, sat);
    if (!entry) return null;
    return compareWithPrevious(result, await loadJson(`history/${entry.file}`));
  } catch {
    return null; // noch keine Historie – kein Problem
  }
}

function showBanner(html) {
  $('banner').innerHTML = html;
  $('banner').hidden = false;
}

function render() {
  const { days } = state.result;

  // Oben: Empfehlung pro Tag
  $('hero').innerHTML = days.map(heroHtml).join('');

  // Tabs Sa/So
  $('dayTabs').innerHTML = days.map((d) =>
    `<button role="tab" data-day="${d.key}" aria-selected="${d.key === state.activeDay}">${d.label.slice(0, 2)}</button>`
  ).join('');
  $('dayTabs').querySelectorAll('button').forEach((b) => {
    b.onclick = () => { state.activeDay = b.dataset.day; render(); };
  });

  // Ranking (erst die besten, Rest per Knopf)
  const day = days.find((d) => d.key === state.activeDay) ?? days[0];
  const list = state.showAll ? day.ranking : day.ranking.slice(0, SHOW_FIRST);
  $('list').innerHTML = list.map((e, i) => rowHtml(e, i, state.trend?.[day.key]?.byResort?.[e.resortId])).join('');
  const more = $('more');
  more.hidden = day.ranking.length <= SHOW_FIRST;
  more.textContent = state.showAll ? 'Weniger anzeigen' : `Alle ${day.ranking.length} Gebiete anzeigen`;
  more.onclick = () => { state.showAll = !state.showAll; render(); };

  $('explain').innerHTML = explainHtml(state.weightsCfg);
}

function heroHtml(d) {
  const best = d.ranking[0];
  if (!best) return `<article class="pick empty"><div class="day">${esc(d.label)}</div><div class="name">Keine Daten</div></article>`;
  const second = d.ranking[1];
  const lead = d.lead?.length && second
    ? `<div class="lead">${second.score === best.score ? 'Gleichauf mit' : 'Vor'} ${esc(second.name)} (${second.score}), stärker bei ${d.lead.map((l) => `${l.label} +${l.diff}`).join(', ')}</div>`
    : '';
  const prev = state.trend?.[d.key]?.winner;
  const chips = [
    best.resort.info?.dayPassEur && `Tageskarte ca. ${best.resort.info.dayPassEur} €`,
    !passValid(best.resort) && 'ohne Snowcard',
    best.avalanche && `Lawine ${best.avalanche.level} – ${best.avalanche.name}`,
    prev && `Vorwoche: ${prev.name} (${prev.score})`,
  ].filter(Boolean).map((c) => `<span class="chip">${esc(c)}</span>`).join('');
  return `<article class="pick">
    <div class="day">${esc(d.label)}</div>
    <div class="name">${esc(best.name)}</div>
    <div class="why">${best.reasons.map(esc).join(' · ')}</div>
    ${lead}
    ${chips ? `<div class="chips">${chips}</div>` : ''}
    <div class="score" aria-label="Score ${best.score}">${best.score}</div>
  </article>`;
}

function rowHtml(e, i, trend) {
  const s = e.summit;
  const v = e.valley;
  const info = e.resort.info ?? {};
  const depth = effectiveSnowDepth(s, e.measured);
  const facts = [
    `Neuschnee ${fmt(s.freshSnowCm, ' cm')}`,
    `Schnee ${fmt(depth.cm, ' cm')}`,
    `Sonne ${fmt(s.sunHours, ' h').replace('.', ',')}`,
    `Wind ${fmt(s.windMax, ' km/h')}`,
    fmtDuration(e.resort.travelMinutes),
  ].join(' · ');
  const meta = [
    info.pisteKm && `${info.pisteKm} km Piste`,
    info.lifts && `${info.lifts} Lifte`,
    info.dayPassEur && `ca. ${info.dayPassEur} €`,
    passValid(e.resort) ? 'Snowcard ✓' : 'keine Snowcard',
    e.avalanche && `Lawine ${e.avalanche.level}`,
  ].filter(Boolean).join(' · ');
  const trendHtml = trend
    ? `<span class="trend ${trend.delta > 0 ? 'up' : trend.delta < 0 ? 'down' : ''}" title="Vorwoche: ${trend.prev}">${trend.delta > 0 ? '▲' : trend.delta < 0 ? '▼' : '='}${trend.delta ? Math.abs(trend.delta) : ''}</span>`
    : '';

  const points = Object.entries(e.points).map(([k, p]) => {
    const pct = p.max ? Math.round((p.got / p.max) * 100) : 0;
    return `<span>${PART_LABELS[k] ?? k}</span><span class="pbar"><i style="width:${pct}%"></i></span><span class="pv">${num(Math.round(p.got))} / ${num(Math.round(p.max))}</span>`;
  }).join('');
  const penalty = e.penalty ? `<span>Abzug ohne Snowcard</span><span></span><span class="pv">−${e.penalty}</span>` : '';

  return `<li><details>
    <summary>
      <span class="rname">${i + 1}. ${esc(e.name)}</span>
      <span class="rscore">${trendHtml}${e.score}</span>
      <span class="bar"><i style="width:${e.score}%"></i></span>
      <span class="facts">${facts}</span>
      <span class="facts meta">${esc(meta)}</span>
    </summary>
    <div class="detail">
      <p class="why">${e.reasons.map(esc).join(' · ')}</p>
      <h3>Punkte (Summe = Score)</h3>
      <div class="parts">${points}${penalty}</div>
      <h3>Wetter &amp; Schnee</h3>
      <table>
        <tr><th></th><th class="col">Berg<br><small>${e.resort.summit.elevation} m</small></th><th class="col">Tal<br><small>${e.resort.valley.elevation} m</small></th></tr>
        <tr><th>Temperatur Ø</th><td>${fmt(s.tempAvg, ' °C')}</td><td>${fmt(v.tempAvg, ' °C')}</td></tr>
        <tr><th>Schneehöhe gemessen</th><td>${stationCell(e.measured?.summit)}</td><td>${stationCell(e.measured?.valley)}</td></tr>
        <tr><th>Schneehöhe Modell</th><td>${fmt(s.snowDepthCm, ' cm')}</td><td>${fmt(v.snowDepthCm, ' cm')}</td></tr>
        <tr><th>Neuschnee 24 h</th><td>${fmt(s.freshSnowCm, ' cm')}</td><td>${fmt(v.freshSnowCm, ' cm')}</td></tr>
        <tr><th>Sonne (Skizeit)</th><td>${fmt(s.sunHours, ' h')}</td><td>${fmt(v.sunHours, ' h')}</td></tr>
        <tr><th>Wind/Böen km/h</th><td>${fmt(s.windMax, '')}/${fmt(s.gustMax, '')}</td><td>${fmt(v.windMax, '')}/${fmt(v.gustMax, '')}</td></tr>
        <tr><th>Bewölkung Ø</th><td>${fmt(s.cloudAvg, ' %')}</td><td>${fmt(v.cloudAvg, ' %')}</td></tr>
      </table>
      ${avalancheHtml(e.avalanche, e.resort)}
      <h3>Gebiet</h3>
      <table>
        <tr><th>Höhenlage</th><td>${e.resort.valley.elevation} – ${e.resort.summit.elevation} m</td></tr>
        <tr><th>Pisten / Lifte</th><td>${fmt(info.pisteKm, ' km')} / ${fmt(info.lifts, '')}</td></tr>
        <tr><th>Tageskarte*</th><td>${info.dayPassEur ? `ca. ${info.dayPassEur} €` : '–'}</td></tr>
        <tr><th>Anfahrt</th><td>ca. ${fmtDuration(e.resort.travelMinutes)}</td></tr>
        <tr><th>Snowcard Tirol</th><td>${passValid(e.resort) ? 'gilt' : 'gilt nicht'}</td></tr>
        ${trend ? `<tr><th>Score Vorwoche</th><td>${trend.prev}</td></tr>` : ''}
      </table>
      <p>${[
        e.resort.liftStatusUrl && `<a href="${esc(e.resort.liftStatusUrl)}" target="_blank" rel="noopener">Lifte &amp; Pisten (offizielle Seite) →</a>`,
        e.resort.bergfexUrl && `<a href="${esc(e.resort.bergfexUrl)}" target="_blank" rel="noopener">Bergfex →</a>`,
      ].filter(Boolean).join(' · ')}</p>
      ${stationNote(e.measured)}
      <p class="note">* Pisten, Lifte und Preise sind Richtwerte ohne Gewähr.</p>
    </div>
  </details></li>`;
}

function avalancheHtml(a, resort) {
  if (!a) {
    return resort.avalancheRegion === null
      ? '<p class="note">Lawinenwarnstufe: nicht von lawinen.report abgedeckt (siehe Lawinenwarndienst Bayern).</p>'
      : '';
  }
  const split = a.below !== null && a.above !== null && a.below !== a.above
    ? ` (unter ${esc(a.bound)}: ${a.below}, darüber: ${a.above})` : '';
  const until = a.validUntil
    ? ` · gültig bis ${new Date(a.validUntil).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
  return `<h3>Lawinenwarnstufe</h3>
    <p><span class="aval">${a.level}</span> ${esc(a.name)}${split}${until}<br>
    <small>Aktueller Lagebericht, nicht für das Wochenende. Für Pisten meist unkritisch, wichtig abseits.
    <a href="https://lawinen.report" target="_blank" rel="noopener">lawinen.report →</a></small></p>`;
}

function stationCell(m) {
  if (!m) return '–';
  const change = m.change24hCm ? ` <small>(${m.change24hCm > 0 ? '+' : ''}${m.change24hCm})</small>` : '';
  return `${m.snowDepthCm} cm${change}`;
}

function stationNote(measured) {
  const list = [measured?.summit, measured?.valley].filter(Boolean);
  if (!list.length) return '';
  const when = new Date(list[0].measuredAt).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return `<p class="note">Messstation: ${list.map((m) => `${esc(m.name)} (${m.elevation} m)`).join(', ')} · Stand ${when}. In Klammern: Änderung 24 h.</p>`;
}

/** Erklärung des Scores – liest die Werte live aus config/weights.json. */
function explainHtml(cfg) {
  if (!cfg) return '';
  const w = cfg.weights;
  const t = cfg.thresholds;
  const total = Object.values(w).reduce((s, v) => s + v, 0) || 1;
  const pts = (k) => Math.round((100 * w[k]) / total);
  return `<details class="explain-box">
    <summary>So entsteht der Score</summary>
    <div class="detail">
      <p>Jedes Gebiet bekommt pro Tag bis zu 100 Punkte. Die Punkte verteilen sich so
      (anpassbar in <code>config/weights.json</code>):</p>
      <table>
        <tr><th>Wetter</th><td>${pts('weather')} P.</td></tr>
        <tr><th>Neuschnee</th><td>${pts('freshSnow')} P.</td></tr>
        <tr><th>Schneehöhe</th><td>${pts('snowDepth')} P.</td></tr>
        <tr><th>Anfahrt</th><td>${pts('travel')} P.</td></tr>
        <tr><th>Snowcard gültig</th><td>${pts('pass')} P.</td></tr>
      </table>
      <ul>
        <li><b>Wetter:</b> Sonnenstunden am Berg zwischen ${t.skiHours.from} und ${t.skiHours.to} Uhr
          (volle Punkte ab ${t.sunHoursFull} h) zählen 60 %, wenig Wind 40 %
          (voll bis ${t.windCalmKmh} km/h, null ab ${t.windBadKmh} km/h oder Böen ab ${t.gustBadKmh} km/h).
          Unter ${t.coldBadC + 8} °C gibt es bis zu 20 % Abzug.</li>
        <li><b>Neuschnee:</b> Schneefall der 24 h vor Liftbeginn am Berg, volle Punkte ab ${t.freshSnowFullCm} cm.</li>
        <li><b>Schneehöhe:</b> gemessener Wert der Messstation am Berg (sonst Modellwert),
          null Punkte bis ${t.snowDepthMinCm} cm, voll ab ${t.snowDepthFullCm} cm.</li>
        <li><b>Anfahrt:</b> voll bis ${fmtDuration(t.travelBestMin)}, null ab ${fmtDuration(t.travelWorstMin)}.</li>
        <li><b>Snowcard:</b> gilt sie nicht, fehlen diese Punkte und es gibt zusätzlich −${cfg.passInvalidPenalty}.</li>
      </ul>
      <p>Lawinenwarnstufe, Preise und Pistenkilometer fließen <b>nicht</b> in den Score ein – sie stehen nur zur Info da.</p>
    </div>
  </details>`;
}

const demo = new URLSearchParams(location.search).has('demo');
run(demo);
