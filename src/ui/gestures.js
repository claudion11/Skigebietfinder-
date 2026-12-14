// Gesten der Startseite:
//  - Ziehen zum Aktualisieren (oben herunterziehen, wie in iOS-Listen)
//  - Wischen links/rechts über das Ranking, um zwischen Sa und So zu wechseln

import { createSpringValue, project, rubberband, velocityTracker } from './spring.js';

/** Herunterziehen zum Aktualisieren. onRefresh muss ein Promise liefern. */
export function pullToRefresh({ content, indicator, onRefresh, enabled = () => true }) {
  const THRESHOLD = 70;
  const HOLD = 52;
  let startY = 0;
  let active = false;
  let armed = false;
  let busy = false;

  const offset = createSpringValue(0, (v) => {
    content.style.transform = v ? `translate3d(0, ${v}px, 0)` : '';
    const p = Math.min(1, v / THRESHOLD);
    indicator.style.opacity = String(p);
    indicator.style.transform = `translate3d(-50%, ${v - 40}px, 0) rotate(${p * 270}deg)`;
  });

  window.addEventListener('touchstart', (e) => {
    if (busy || !enabled() || window.scrollY > 0) return;
    startY = e.touches[0].clientY;
    active = true;
    armed = false;
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (!active) return;
    const dy = e.touches[0].clientY - startY;
    if (dy <= 0 || window.scrollY > 0) { if (offset.value) offset.set(0); return; }
    e.preventDefault();
    const v = rubberband(dy, window.innerHeight, 0.55);
    offset.set(v);
    const nowArmed = v >= THRESHOLD;
    if (nowArmed !== armed) {
      armed = nowArmed;
      indicator.classList.toggle('armed', armed);
    }
  }, { passive: false });

  const end = async () => {
    if (!active) return;
    active = false;
    if (!armed) { offset.to(0); return; }
    busy = true;
    indicator.classList.add('spinning');
    offset.to(HOLD, { response: 0.3 });
    try { await onRefresh(); } finally {
      busy = false;
      armed = false;
      indicator.classList.remove('spinning', 'armed');
      offset.to(0, { response: 0.35 });
    }
  };
  window.addEventListener('touchend', end);
  window.addEventListener('touchcancel', end);
}

/**
 * Horizontal wischen, um den Tag zu wechseln.
 * canGo(dir) → gibt es links (-1) / rechts (+1) einen Tag?  go(dir) → wechseln
 */
export function daySwipe({ el, canGo, go }) {
  const tracker = velocityTracker();
  let start = null;
  let mode = null; // null = noch unentschieden, 'x' = wischen, 'none' = Scrollen
  let suppressClickUntil = 0;
  let width = 1;

  const x = createSpringValue(0, (v) => {
    el.style.transform = v ? `translate3d(${v}px, 0, 0)` : '';
    el.style.opacity = String(1 - Math.min(0.5, Math.abs(v) / width));
  });

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return; // am Mac klickt man auf den Umschalter
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    mode = null;
    width = el.getBoundingClientRect().width || 1;
    x.stop();
    tracker.reset();
    tracker.add(e.clientX);
  });

  el.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!mode) {
      // erst nach ~10 px entscheiden, ob gewischt oder gescrollt wird
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) { mode = 'x'; el.setPointerCapture(e.pointerId); }
      else if (Math.abs(dy) > 10) { mode = 'none'; }
      else return;
    }
    if (mode !== 'x') return;
    tracker.add(e.clientX);
    const dir = dx < 0 ? 1 : -1; // nach links wischen → nächster Tag
    x.set(canGo(dir) ? dx : rubberband(dx, width));
  });

  const end = () => {
    if (!start) return;
    const wasSwipe = mode === 'x';
    start = null;
    if (!wasSwipe) return;
    suppressClickUntil = performance.now() + 350;
    const v = tracker.velocity();
    const projected = x.value + project(v, 0.99);
    const dir = projected < 0 ? 1 : -1;
    if (Math.abs(projected) > width * 0.35 && canGo(dir)) {
      // raus in Wischrichtung, Inhalt tauschen, von der anderen Seite rein
      x.to(-dir * width, {
        response: 0.25, velocity: v,
        onDone: () => { go(dir); x.set(dir * width * 0.6); x.to(0, { response: 0.35 }); },
      });
    } else {
      x.to(0, { damping: 0.85, response: 0.35, velocity: v });
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);

  return { get justSwiped() { return performance.now() < suppressClickUntil; } };
}
