// Bottom Sheet wie in iOS: fährt von unten hoch, folgt dem Finger 1:1,
// lässt sich mit Schwung wegwischen, jederzeit wieder greifen und
// federt am oberen Rand nach. Der Hintergrund wird dabei abgedunkelt und
// leicht nach hinten geschoben (wie bei iOS-Karten).

import { createSpringValue, project, rubberband, velocityTracker } from './spring.js';

const OPEN = { damping: 1, response: 0.35 };
const OPEN_FLICK = { damping: 0.8, response: 0.3 }; // Federn nur nach Schwung
const CLOSE = { damping: 1, response: 0.3 };

export function createSheet({ sheet, body, head, scrim, app, closeBtn }) {
  let height = 0;
  let isOpen = false;
  let lastFocus = null;
  let onClosed = null;

  const y = createSpringValue(0, (v) => {
    const p = height ? Math.max(0, Math.min(1, 1 - v / height)) : 0;
    sheet.style.transform = `translate3d(0, ${v}px, 0)`;
    scrim.style.opacity = String(p * 0.35);
    // Hintergrund nach hinten: kleiner, abgerundet
    app.style.transform = `scale(${1 - 0.06 * p}) translateY(${p * 8}px)`;
    app.style.borderRadius = `${p * 12}px`;
  });

  function measure() {
    height = sheet.getBoundingClientRect().height || window.innerHeight;
  }

  function open(html, { onClose } = {}) {
    lastFocus = document.activeElement;
    onClosed = onClose ?? null;
    body.innerHTML = html;
    body.scrollTop = 0;
    sheet.hidden = false;
    scrim.hidden = false;
    document.body.classList.add('sheet-open');
    measure();
    if (!isOpen) y.set(height); // von unten starten (außer es ist schon offen)
    isOpen = true;
    y.to(0, OPEN);
    closeBtn.focus({ preventScroll: true });
  }

  function close(velocity = 0) {
    if (!isOpen) return;
    isOpen = false;
    y.to(height, {
      ...CLOSE,
      velocity,
      onDone: () => {
        sheet.hidden = true;
        scrim.hidden = true;
        document.body.classList.remove('sheet-open');
        app.style.transform = '';
        app.style.borderRadius = '';
        lastFocus?.focus?.({ preventScroll: true });
        onClosed?.();
      },
    });
  }

  // ---- Ziehen -------------------------------------------------------
  const tracker = velocityTracker();
  let dragging = false;
  let startPointer = 0;
  let startY = 0;

  function dragStart(clientY) {
    dragging = true;
    y.stop(); // laufende Animation anhalten und vom aktuellen Wert weitermachen
    measure();
    startPointer = clientY;
    startY = y.value;
    tracker.reset();
    tracker.add(clientY);
  }
  function dragMove(clientY) {
    tracker.add(clientY);
    let next = startY + (clientY - startPointer);
    if (next < 0) next = rubberband(next, height); // über den oberen Rand: Gummiband
    y.set(next);
  }
  function dragEnd() {
    dragging = false;
    const v = tracker.velocity();
    const projected = y.value + project(v);
    if (projected > height * 0.4) close(v);
    else { isOpen = true; y.to(0, { ...(Math.abs(v) > 300 ? OPEN_FLICK : OPEN), velocity: v }); }
  }

  // Kopfbereich: immer ziehbar (Pointer Events, auch Maus)
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    head.setPointerCapture(e.pointerId);
    dragStart(e.clientY);
  });
  head.addEventListener('pointermove', (e) => { if (dragging) dragMove(e.clientY); });
  head.addEventListener('pointerup', () => { if (dragging) dragEnd(); });
  head.addEventListener('pointercancel', () => { if (dragging) dragEnd(); });

  // Inhalt: nach unten ziehen, wenn ganz oben gescrollt (Touch, wie iOS)
  let touchStartY = 0;
  let bodyDrag = false;
  body.addEventListener('touchstart', (e) => {
    touchStartY = e.touches[0].clientY;
    bodyDrag = false;
  }, { passive: true });
  body.addEventListener('touchmove', (e) => {
    const cy = e.touches[0].clientY;
    if (!bodyDrag) {
      if (body.scrollTop <= 0 && cy - touchStartY > 8) { bodyDrag = true; dragStart(cy); }
      else return;
    }
    e.preventDefault();
    dragMove(cy);
  }, { passive: false });
  body.addEventListener('touchend', () => { if (bodyDrag) { bodyDrag = false; dragEnd(); } });
  body.addEventListener('touchcancel', () => { if (bodyDrag) { bodyDrag = false; dragEnd(); } });

  scrim.addEventListener('click', () => close());
  closeBtn.addEventListener('click', () => close());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen) close(); });
  window.addEventListener('resize', () => { if (isOpen) { measure(); y.set(0); } });

  return { open, close, get isOpen() { return isOpen; }, body };
}
