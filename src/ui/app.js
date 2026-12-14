// Steuerung der Oberfläche: lädt Daten, merkt sich den Zustand und
// zeichnet je nach Bildschirm das iPhone-Layout (Sheet) oder das
// Mac-Layout (Seitenleiste + Detailspalte).

import { buildRecommendation } from '../core/recommend.js';
import { findPreviousEntry, compareWithPrevious } from '../core/trend.js';
import { demoFetch } from '../dev/demo-data.js';
import { heroCard, rankRow, detail, explain, sources, esc } from './views.js';
import { createSheet } from './sheet.js';
import { createSpringValue } from './spring.js';
import { pullToRefresh, daySwipe } from './gestures.js';

const $ = (id) => document.getElementById(id);
const SHOW_FIRST = 8;
const desktopQuery = matchMedia('(min-width: 900px)');
const isDesktop = () => desktopQuery.matches;

const state = {
  resortsCfg: null, weightsCfg: null, result: null, trend: null,
  activeDay: null, showAll: false, demo: false, staleError: null,
  selected: null, // Mac: { type: 'resort', id, day } | { type: 'explain' } | { type: 'sources' }
};

// ---------- Daten ----------------------------------------------------

// Letztes Ergebnis im Browser merken: spart Abfragen (1 h) und zeigt
// bei einem Fehler wenigstens den letzten Stand.
const CACHE_KEY = 'skifinder:v3';
const CACHE_MAX_AGE_MS = 60 * 60 * 1000;
const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; } };
const writeCache = (r) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(r)); } catch { /* egal */ } };

async function loadJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path} konnte nicht geladen werden`);
  return res.json();
}

async function run(demo, force = false) {
  state.demo = demo;
  state.staleError = null;
  $('meta').textContent = 'ab München · lädt …';
  try {
    if (!state.resortsCfg || force) {
      [state.resortsCfg, state.weightsCfg] = await Promise.all([loadJson('config/resorts.json'), loadJson('config/weights.json')]);
    }
    const { resortsCfg, weightsCfg } = state;
    const cached = readCache();
    const fresh = cached && Date.now() - new Date(cached.generatedAt) < CACHE_MAX_AGE_MS;
    let result;
    if (!demo && fresh && !force) {
      result = cached;
    } else {
      try {
        result = await buildRecommendation({
          resortsCfg, weightsCfg,
          fetchFn: demo ? demoFetch(new Date(), resortsCfg) : fetch.bind(window),
        });
        if (!demo) writeCache(result);
      } catch (err) {
        if (demo || !cached) throw err;
        result = cached;
        state.staleError = err.message;
      }
    }
    // Fotos/Infos immer aus der aktuellen Konfiguration (auch bei Cache-Treffern)
    const byId = Object.fromEntries(resortsCfg.resorts.map((r) => [r.id, r]));
    result.days.forEach((d) => d.ranking.forEach((e) => { e.resort = byId[e.resortId] ?? e.resort; }));

    state.result = result;
    state.activeDay = state.activeDay ?? result.days[0]?.key;
    state.trend = demo ? null : await loadTrend(result);
    if (!state.selected) {
      const d = result.days.find((x) => x.key === state.activeDay);
      if (d?.ranking[0]) state.selected = { type: 'resort', id: d.ranking[0].resortId, day: d.key };
    }
    render();

    const when = new Date(result.generatedAt).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    $('meta').textContent = `ab ${resortsCfg.origin.name.replace('München, ', '')} · ${result.days[0]?.ranking.length ?? 0} Gebiete · Stand ${when}`;
    if (demo) banner('Demo-Modus: erfundene Daten. <a href="./">Echte Daten laden</a>');
    else if (state.staleError) banner(`Aktuelle Daten nicht abrufbar (${esc(state.staleError)}). Du siehst den letzten Stand.`);
    else if (!result.stationsAvailable) banner('Messstationen gerade nicht erreichbar – Schneehöhen sind Modellwerte.');
    else banner(null);
  } catch (err) {
    console.error(err);
    $('meta').textContent = 'ab München';
    banner(`Daten konnten nicht geladen werden (${esc(err.message)}).<div class="banner-actions"><button id="retry">Nochmal versuchen</button><button id="demoBtn">Demo-Daten</button></div>`);
    $('retry').onclick = () => run(false, true);
    $('demoBtn').onclick = () => run(true);
  }
}

async function loadTrend(result) {
  try {
    const sat = result.days.find((d) => d.key === 'sa')?.date;
    const entry = findPreviousEntry(await loadJson('history/index.json'), sat);
    return entry ? compareWithPrevious(result, await loadJson(`history/${entry.file}`)) : null;
  } catch {
    return null; // noch keine Historie
  }
}

function banner(html) {
  $('banner').hidden = !html;
  if (html) $('banner').innerHTML = html;
}

// ---------- Zeichnen -------------------------------------------------

const dayByKey = (k) => state.result.days.find((d) => d.key === k) ?? state.result.days[0];

function render() {
  const { days } = state.result;
  const sel = state.selected;

  $('hero').innerHTML = days.map((d) =>
    heroCard(d, state.trend?.[d.key]?.winner, isDesktop() && sel?.type === 'resort' && sel.day === d.key && sel.id === d.ranking[0]?.resortId),
  ).join('');

  renderTabs();
  renderList();
  document.querySelectorAll('[data-page]').forEach((b) => b.classList.toggle('selected', isDesktop() && sel?.type === b.dataset.page));
  if (isDesktop()) renderPane();
}

function renderTabs() {
  const tabs = $('dayTabs');
  tabs.querySelectorAll('button').forEach((b) => b.remove());
  for (const d of state.result.days) {
    const b = document.createElement('button');
    b.setAttribute('role', 'tab');
    b.dataset.day = d.key;
    b.textContent = d.label.split(',')[0];
    b.setAttribute('aria-selected', String(d.key === state.activeDay));
    b.onclick = () => setDay(d.key);
    tabs.append(b);
  }
  moveSegThumb(false);
}

// Markierung des Umschalters gleitet mit einer Feder zum aktiven Tag
const segX = createSpringValue(0, (v) => { $('segThumb').style.transform = `translateX(${v}px)`; });
function moveSegThumb(animate = true) {
  const active = $('dayTabs').querySelector('[aria-selected="true"]');
  if (!active) return;
  $('segThumb').style.width = `${active.offsetWidth}px`;
  const x = active.offsetLeft - 3;
  if (animate) segX.to(x, { response: 0.3 }); else segX.set(x);
}

function renderList() {
  const day = dayByKey(state.activeDay);
  const list = state.showAll ? day.ranking : day.ranking.slice(0, SHOW_FIRST);
  const sel = state.selected;
  $('list').innerHTML = list.map((e, i) =>
    rankRow(e, i, state.trend?.[day.key]?.byResort?.[e.resortId], isDesktop() && sel?.type === 'resort' && sel.id === e.resortId && sel.day === day.key),
  ).join('');
  const more = $('more');
  more.hidden = day.ranking.length <= SHOW_FIRST;
  more.textContent = state.showAll ? 'Weniger anzeigen' : `Alle ${day.ranking.length} Gebiete anzeigen`;
}

function contentFor(sel) {
  if (sel?.type === 'explain') return explain(state.weightsCfg);
  if (sel?.type === 'sources') return sources(state.resortsCfg.resorts);
  if (sel?.type === 'resort') {
    const day = dayByKey(sel.day);
    const e = day.ranking.find((x) => x.resortId === sel.id);
    if (e) return detail(e, day, state.trend?.[day.key]?.byResort?.[e.resortId]);
  }
  return '<div class="pane-empty">Gebiet links auswählen</div>';
}

function renderPane() {
  const pane = $('pane');
  pane.innerHTML = contentFor(state.selected);
  pane.scrollTop = 0;
}

// ---------- Aktionen -------------------------------------------------

function setDay(key) {
  if (key === state.activeDay) return;
  state.activeDay = key;
  $('dayTabs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.day === key)));
  moveSegThumb(true);
  renderList();
  if (isDesktop() && state.selected?.type === 'resort') {
    state.selected = { ...state.selected, day: key };
    renderPane();
  }
}

function open(sel) {
  if (isDesktop()) {
    state.selected = sel;
    render();
  } else {
    sheet.open(contentFor(sel));
  }
}

const sheet = createSheet({
  sheet: $('sheet'), body: $('sheetBody'), head: $('sheetHead'),
  scrim: $('scrim'), app: $('app'), closeBtn: $('sheetClose'),
});

const swipe = daySwipe({
  el: $('list'),
  canGo: (dir) => {
    if (isDesktop() || !state.result) return false;
    const i = state.result.days.findIndex((d) => d.key === state.activeDay);
    return Boolean(state.result.days[i + dir]);
  },
  go: (dir) => {
    const i = state.result.days.findIndex((d) => d.key === state.activeDay);
    setDay(state.result.days[i + dir].key);
  },
});

// Ein Klick-Handler für alles (Zeilen, Karten, Menü)
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-resort], [data-page], #more');
  if (!t || swipe.justSwiped) return;
  if (t.id === 'more') { state.showAll = !state.showAll; renderList(); return; }
  if (t.dataset.page) { open({ type: t.dataset.page }); return; }
  const day = t.dataset.day ?? state.activeDay;
  if (t.dataset.day && t.dataset.day !== state.activeDay && isDesktop()) setDay(t.dataset.day);
  open({ type: 'resort', id: t.dataset.resort, day });
});

// Zeilen reagieren schon beim Berühren (iOS braucht dafür einen touchstart-Listener)
document.addEventListener('touchstart', () => {}, { passive: true });

pullToRefresh({
  content: $('content'),
  indicator: $('ptr'),
  enabled: () => !isDesktop() && !sheet.isOpen,
  onRefresh: () => run(state.demo, true),
});

// Großer Titel → kleine Titelleiste beim Scrollen (iPhone)
new IntersectionObserver(([entry]) => {
  document.body.classList.toggle('scrolled', !entry.isIntersecting);
}, { rootMargin: '-44px 0px 0px 0px' }).observe($('title'));

// Wechsel zwischen iPhone- und Mac-Layout (Fenstergröße)
desktopQuery.addEventListener('change', () => {
  if (isDesktop() && sheet.isOpen) sheet.close();
  if (state.result) render();
});
window.addEventListener('resize', () => moveSegThumb(false));

// Hinweis "Als App installieren": nur auf iPhone/iPad, nur im Browser
// (nicht, wenn die App schon vom Home-Bildschirm läuft), wegklickbar.
(function installHint() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPad mit Desktop-Modus
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const dismissed = localStorage.getItem('skifinder:installHintClosed') === '1';
  if (!ios || standalone || dismissed) return;
  $('install').hidden = false;
  $('installClose').onclick = () => {
    $('install').hidden = true;
    try { localStorage.setItem('skifinder:installHintClosed', '1'); } catch { /* egal */ }
  };
})();

// Offline-Fähigkeit
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

run(new URLSearchParams(location.search).has('demo'));
