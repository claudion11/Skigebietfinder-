// HTML-Bausteine der Oberfläche (reine Funktionen: Daten rein → HTML raus).
// Werden vom Handy-Layout (Sheet) und vom Mac-Layout (Detailspalte) genutzt.

import { fmtDuration, passValid, effectiveSnowDepth, PART_LABELS } from '../core/scoring.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, unit = '') => (v === null || v === undefined ? '–' : `${String(v).replace('.', ',')}${unit}`);
const time = (iso) => new Date(iso).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

// Gezeichnete Berge für Gebiete ohne Foto
const MOUNTAINS = '<svg viewBox="0 0 100 62" preserveAspectRatio="xMidYMax slice"><polygon points="38,62 66,22 100,62" fill="rgba(255,255,255,.45)"/><polygon points="0,62 34,14 70,62" fill="rgba(255,255,255,.92)"/><circle cx="80" cy="16" r="6" fill="rgba(255,214,92,.9)"/></svg>';

/** Foto eines Gebiets (oder eine ruhige Fläche mit Initiale, falls keins da ist). */
export function photo(resort, { thumb = false, cls = '' } = {}) {
  const p = resort.photo;
  if (!p) return `<div class="ph ph-empty ${cls}" aria-hidden="true">${MOUNTAINS}</div>`;
  return `<img class="ph ${cls}" src="${esc(thumb ? p.thumb : p.file)}" alt="" loading="lazy" decoding="async">`;
}

export function credit(resort) {
  const p = resort.photo;
  if (!p) return '';
  return `<a class="credit" href="${esc(p.source)}" target="_blank" rel="noopener">Foto: ${esc(p.artist)} · ${esc(p.license)}</a>`;
}

function trendBadge(trend) {
  if (!trend) return '';
  const cls = trend.delta > 0 ? 'up' : trend.delta < 0 ? 'down' : '';
  const sym = trend.delta > 0 ? '▲' : trend.delta < 0 ? '▼' : '=';
  return `<span class="trend ${cls}" title="Vorwoche: ${trend.prev}">${sym}${trend.delta ? Math.abs(trend.delta) : ''}</span>`;
}

/** Große Empfehlungskarte mit Foto (oben auf der Startseite). */
export function heroCard(day, prevWinner, selected = false) {
  const best = day.ranking[0];
  if (!best) return `<div class="hero-card empty"><div class="hero-body"><div class="eyebrow">${esc(day.label)}</div><p>Keine Daten</p></div></div>`;
  const second = day.ranking[1];
  const lead = day.lead?.length && second
    ? `<p class="lead">${second.score === best.score ? 'Gleichauf mit' : 'Vor'} ${esc(second.name)} (${second.score}), stärker bei ${day.lead.map((l) => `${l.label} +${l.diff}`).join(', ')}</p>`
    : '';
  const chips = [
    best.resort.info?.dayPassEur && `Tageskarte ca. ${best.resort.info.dayPassEur} €`,
    !passValid(best.resort) && 'ohne Snowcard',
    best.avalanche && `Lawine ${best.avalanche.level}`,
    prevWinner && `Vorwoche: ${prevWinner.name} (${prevWinner.score})`,
  ].filter(Boolean).map((c) => `<span class="chip">${esc(c)}</span>`).join('');
  return `<button class="hero-card${selected ? ' selected' : ''}" data-day="${day.key}" data-resort="${esc(best.resortId)}">
    <div class="hero-photo">
      ${photo(best.resort)}
      <div class="hero-shade"></div>
      <div class="eyebrow">${esc(day.label)}</div>
      <div class="hero-title"><span>${esc(best.name)}</span><span class="score-badge">${best.score}</span></div>
    </div>
    <div class="hero-body">
      <p class="why">${best.reasons.map(esc).join(' · ')}</p>
      ${lead}
      ${chips ? `<div class="chips">${chips}</div>` : ''}
    </div>
  </button>`;
}

/** Eine Zeile im Ranking. Ganze Zeile ist antippbar (keine Pfeile). */
export function rankRow(e, i, trend, selected = false) {
  const s = e.summit;
  const depth = effectiveSnowDepth(s, e.measured);
  const facts = [
    s.freshSnowCm ? `${s.freshSnowCm} cm neu` : null,
    `${fmt(depth.cm, ' cm')} Schnee`,
    `${fmt(s.sunHours, ' h')} Sonne`,
    fmtDuration(e.resort.travelMinutes),
  ].filter(Boolean).join(' · ');
  return `<li><button class="row${selected ? ' selected' : ''}" data-resort="${esc(e.resortId)}">
    <span class="rank">${i + 1}</span>
    ${photo(e.resort, { thumb: true, cls: 'thumb' })}
    <span class="row-text">
      <span class="row-title">${esc(e.name)}${passValid(e.resort) ? '' : '<span class="tag">ohne Snowcard</span>'}</span>
      <span class="row-sub">${facts}</span>
    </span>
    <span class="row-score">${trendBadge(trend)}<b>${e.score}</b></span>
  </button></li>`;
}

const cell = (label, value) => `<div class="cell"><span>${label}</span><span>${value}</span></div>`;

/** Detailansicht eines Gebiets für einen Tag (Sheet am Handy, rechte Spalte am Mac). */
export function detail(e, day, trend) {
  const s = e.summit;
  const v = e.valley;
  const r = e.resort;
  const info = r.info ?? {};
  const points = Object.entries(e.points).map(([k, p]) => {
    const pct = p.max ? Math.round((p.got / p.max) * 100) : 0;
    return `<div class="pt"><span>${PART_LABELS[k] ?? k}</span><span class="pbar"><i style="width:${pct}%"></i></span><span class="pv">${Math.round(p.got)}/${Math.round(p.max)}</span></div>`;
  }).join('');
  const penalty = e.penalty ? `<div class="pt"><span>Abzug ohne Snowcard</span><span></span><span class="pv">−${e.penalty}</span></div>` : '';

  return `<article class="detail">
    <header class="detail-hero">
      ${photo(r)}
      <div class="hero-shade"></div>
      <div class="detail-title">
        <div class="eyebrow">${esc(day.label)}</div>
        <h2>${esc(e.name)}</h2>
      </div>
      <div class="score-ring" aria-label="Score ${e.score}"><b>${e.score}</b><small>Score</small></div>
    </header>
    ${credit(r)}

    <p class="detail-why">${e.reasons.map(esc).join(' · ')}</p>

    <h3>Punkte</h3>
    <div class="group points">${points}${penalty}
      <div class="pt total"><span>Score</span><span></span><span class="pv">${e.score}${trend ? ` <small>(Vorwoche ${trend.prev})</small>` : ''}</span></div>
    </div>

    <h3>Wetter &amp; Schnee</h3>
    <div class="group grid3">
      <div class="cell head"><span></span><span>Berg ${r.summit.elevation} m</span><span>Tal ${r.valley.elevation} m</span></div>
      <div class="cell"><span>Temperatur Ø</span><span>${fmt(s.tempAvg, ' °C')}</span><span>${fmt(v.tempAvg, ' °C')}</span></div>
      <div class="cell"><span>Neuschnee 24 h</span><span>${fmt(s.freshSnowCm, ' cm')}</span><span>${fmt(v.freshSnowCm, ' cm')}</span></div>
      <div class="cell"><span>Schnee gemessen</span><span>${stationCell(e.measured?.summit)}</span><span>${stationCell(e.measured?.valley)}</span></div>
      <div class="cell"><span>Schnee Modell</span><span>${fmt(s.snowDepthCm, ' cm')}</span><span>${fmt(v.snowDepthCm, ' cm')}</span></div>
      <div class="cell"><span>Sonne ${'9–16'} Uhr</span><span>${fmt(s.sunHours, ' h')}</span><span>${fmt(v.sunHours, ' h')}</span></div>
      <div class="cell"><span>Wind / Böen</span><span>${fmt(s.windMax)}/${fmt(s.gustMax, ' km/h')}</span><span>${fmt(v.windMax)}/${fmt(v.gustMax, ' km/h')}</span></div>
      <div class="cell"><span>Bewölkung Ø</span><span>${fmt(s.cloudAvg, ' %')}</span><span>${fmt(v.cloudAvg, ' %')}</span></div>
    </div>
    ${stationNote(e.measured)}

    ${avalanche(e.avalanche, r)}

    <h3>Gebiet</h3>
    <div class="group">
      ${cell('Höhenlage', `${r.valley.elevation} – ${r.summit.elevation} m`)}
      ${cell('Pisten', fmt(info.pisteKm, ' km'))}
      ${cell('Lifte', fmt(info.lifts))}
      ${cell('Tageskarte', info.dayPassEur ? `ca. ${info.dayPassEur} €` : '–')}
      ${cell('Anfahrt ab München', `ca. ${fmtDuration(r.travelMinutes)}`)}
      ${cell('Snowcard Tirol', passValid(r) ? 'gilt' : 'gilt nicht')}
    </div>
    <p class="foot-note">Pisten, Lifte und Preise sind Richtwerte ohne Gewähr.</p>

    <div class="group links">
      ${r.liftStatusUrl ? `<a class="cell link" href="${esc(r.liftStatusUrl)}" target="_blank" rel="noopener"><span>Lifte &amp; Pisten live</span><span>offizielle Seite</span></a>` : ''}
      ${r.bergfexUrl ? `<a class="cell link" href="${esc(r.bergfexUrl)}" target="_blank" rel="noopener"><span>Bergfex</span><span>bergfex.at</span></a>` : ''}
    </div>
  </article>`;
}

function stationCell(m) {
  if (!m) return '–';
  const change = m.change24hCm ? ` <small>${m.change24hCm > 0 ? '+' : ''}${m.change24hCm}</small>` : '';
  return `${m.snowDepthCm} cm${change}`;
}

function stationNote(measured) {
  const list = [measured?.summit, measured?.valley].filter(Boolean);
  if (!list.length) return '<p class="foot-note">Keine passende Messstation – Schneehöhe aus dem Wettermodell.</p>';
  return `<p class="foot-note">Gemessen an: ${list.map((m) => `${esc(m.name)} (${m.elevation} m)`).join(', ')} · Stand ${time(list[0].measuredAt)}. Kleine Zahl: Änderung in 24 h.</p>`;
}

function avalanche(a, resort) {
  if (!a) {
    return resort.avalancheRegion === null
      ? `<h3>Lawinenwarnstufe</h3><div class="group">${cell('Region', 'nicht in lawinen.report (Bayern)')}</div>`
      : '';
  }
  const split = a.below !== null && a.above !== null && a.below !== a.above
    ? `${cell(`Unter ${esc(a.bound)}`, `Stufe ${a.below}`)}${cell(`Über ${esc(a.bound)}`, `Stufe ${a.above}`)}` : '';
  return `<h3>Lawinenwarnstufe</h3>
    <div class="group">
      <div class="cell"><span><span class="aval l${a.level}">${a.level}</span> ${esc(a.name)}</span><span>${a.validUntil ? `bis ${time(a.validUntil)}` : ''}</span></div>
      ${split}
      <a class="cell link" href="https://lawinen.report" target="_blank" rel="noopener"><span>Ganzer Lagebericht</span><span>lawinen.report</span></a>
    </div>
    <p class="foot-note">Aktueller Bericht, nicht für das Wochenende. Auf der Piste meist unkritisch, wichtig abseits davon.</p>`;
}

/** Erklärung des Scores – Werte live aus config/weights.json. */
export function explain(cfg) {
  const w = cfg.weights;
  const t = cfg.thresholds;
  const total = Object.values(w).reduce((s, v) => s + v, 0) || 1;
  const pts = (k) => `${Math.round((100 * w[k]) / total)} Punkte`;
  return `<article class="detail text">
    <h2 class="plain">So entsteht der Score</h2>
    <p>Jedes Gebiet bekommt pro Tag bis zu 100 Punkte. Die Verteilung stellst du in <code>config/weights.json</code> ein.</p>
    <div class="group">
      ${cell('Wetter', pts('weather'))}
      ${cell('Neuschnee', pts('freshSnow'))}
      ${cell('Schneehöhe', pts('snowDepth'))}
      ${cell('Anfahrt', pts('travel'))}
      ${cell('Snowcard gültig', pts('pass'))}
    </div>
    <h3>Wetter</h3>
    <p>Sonnenstunden am Berg zwischen ${t.skiHours.from} und ${t.skiHours.to} Uhr zählen 60 % (volle Punkte ab ${t.sunHoursFull} h),
      wenig Wind 40 % (voll bis ${t.windCalmKmh} km/h, null ab ${t.windBadKmh} km/h oder Böen ab ${t.gustBadKmh} km/h).
      Unter ${t.coldBadC + 8} °C gibt es bis zu 20 % Abzug.</p>
    <h3>Neuschnee</h3>
    <p>Schneefall der 24 Stunden vor Liftbeginn am Berg. Volle Punkte ab ${t.freshSnowFullCm} cm.</p>
    <h3>Schneehöhe</h3>
    <p>Gemessener Wert der Station am Berg, sonst Modellwert. Null Punkte bis ${t.snowDepthMinCm} cm, volle ab ${t.snowDepthFullCm} cm.</p>
    <h3>Anfahrt</h3>
    <p>Volle Punkte bis ${fmtDuration(t.travelBestMin)}, null ab ${fmtDuration(t.travelWorstMin)}.</p>
    <h3>Snowcard</h3>
    <p>Gilt sie nicht, fehlen diese Punkte und es werden zusätzlich ${cfg.passInvalidPenalty} abgezogen.</p>
    <p class="foot-note">Lawinenwarnstufe, Preise und Pistenkilometer fließen nicht in den Score ein – sie stehen nur zur Info da.</p>
  </article>`;
}

/** Datenquellen und Bildnachweise. */
export function sources(resorts) {
  const photos = resorts.filter((r) => r.photo).map((r) =>
    `<li><a href="${esc(r.photo.source)}" target="_blank" rel="noopener">${esc(r.name)}</a>: ${esc(r.photo.artist)}, ${r.photo.licenseUrl ? `<a href="${esc(r.photo.licenseUrl)}" target="_blank" rel="noopener">${esc(r.photo.license)}</a>` : esc(r.photo.license)}</li>`,
  ).join('');
  return `<article class="detail text">
    <h2 class="plain">Datenquellen</h2>
    <div class="group">
      <a class="cell link" href="https://open-meteo.com/" target="_blank" rel="noopener"><span>Wetter, Schnee-Modell</span><span>Open-Meteo · CC BY 4.0</span></a>
      <a class="cell link" href="https://lawinen.report/weather/stations" target="_blank" rel="noopener"><span>Schneehöhe gemessen</span><span>Land Tirol · CC BY 4.0</span></a>
      <a class="cell link" href="https://lawinen.report" target="_blank" rel="noopener"><span>Lawinenwarnstufe</span><span>lawinen.report · CC BY 4.0</span></a>
    </div>
    <h3>Fotos (Wikimedia Commons)</h3>
    <ul class="credits">${photos || '<li>–</li>'}</ul>
    <p class="foot-note"><a href="?demo">Demo-Modus mit erfundenen Daten</a></p>
  </article>`;
}
