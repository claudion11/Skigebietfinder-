// Kleine Feder-Animation nach Apples Modell (WWDC 2018 "Designing Fluid
// Interfaces"): statt Dauer gibt man Dämpfung und Reaktionszeit an.
//
//   damping  1.0 = kein Nachfedern (Standard), 0.8 = leichtes Federn
//   response Sekunden, bis das Ziel ungefähr erreicht ist (kleiner = flotter)
//
// Wichtig: Eine Feder startet immer beim aktuellen Wert mit der aktuellen
// Geschwindigkeit. Dadurch kann man sie jederzeit unterbrechen und
// umlenken, ohne dass etwas springt.

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Ein animierbarer Zahlenwert.
 * @param {number} initial
 * @param {(v:number)=>void} onUpdate  wird bei jedem Frame aufgerufen
 */
export function createSpringValue(initial, onUpdate) {
  let value = initial;
  let velocity = 0; // Einheiten pro Sekunde
  let target = initial;
  let frame = 0;
  let cfg = { damping: 1, response: 0.4 };
  let done = null;

  function step(now, last) {
    const dt = Math.min(0.064, (now - last) / 1000);
    // Feder: k = (2π/response)², c = 4π·damping/response (Masse 1)
    const k = (2 * Math.PI / cfg.response) ** 2;
    const c = (4 * Math.PI * cfg.damping) / cfg.response;
    // in kleinen Teilschritten rechnen, damit es stabil bleibt
    const n = Math.max(1, Math.ceil(dt / 0.004));
    for (let i = 0; i < n; i++) {
      const h = dt / n;
      const a = -k * (value - target) - c * velocity;
      velocity += a * h;
      value += velocity * h;
    }
    const settled = Math.abs(value - target) < 0.3 && Math.abs(velocity) < 5;
    if (settled) {
      value = target;
      velocity = 0;
      onUpdate(value);
      frame = 0;
      const cb = done; done = null; cb?.();
      return;
    }
    onUpdate(value);
    frame = requestAnimationFrame((t) => step(t, now));
  }

  return {
    get value() { return value; },
    get velocity() { return velocity; },
    /** Sofort setzen (z. B. während der Finger zieht: 1:1 folgen). */
    set(v, vel = 0) {
      cancelAnimationFrame(frame); frame = 0;
      value = v; velocity = vel; target = v;
      onUpdate(value);
    },
    /** Zur Zielposition federn. velocity optional: Fingertempo beim Loslassen. */
    to(t, opts = {}) {
      cancelAnimationFrame(frame);
      target = t;
      cfg = { damping: opts.damping ?? 1, response: opts.response ?? 0.4 };
      if (opts.velocity !== undefined) velocity = opts.velocity;
      if (reducedMotion()) { // "Bewegung reduzieren": ohne Federweg ans Ziel
        value = t; velocity = 0; onUpdate(value); frame = 0; opts.onDone?.(); return;
      }
      done = opts.onDone ?? null;
      const now = performance.now();
      frame = requestAnimationFrame((t2) => step(t2, now));
    },
    stop() { cancelAnimationFrame(frame); frame = 0; },
  };
}

/**
 * Wohin würde ein Wurf mit dieser Geschwindigkeit ausrollen?
 * Apples Formel (exponentielles Abbremsen wie beim Scrollen).
 */
export function project(velocity, decelerationRate = 0.998) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** Gummiband-Widerstand: je weiter über den Rand, desto weniger folgt es. */
export function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

/** Merkt sich die letzten Positionen, um die Geschwindigkeit beim Loslassen zu berechnen. */
export function velocityTracker() {
  let samples = [];
  return {
    reset() { samples = []; },
    add(pos, t = performance.now()) {
      samples.push({ pos, t });
      if (samples.length > 6) samples.shift();
    },
    /** px pro Sekunde, gemittelt über die letzten ~100 ms */
    velocity() {
      const now = performance.now();
      const recent = samples.filter((s) => now - s.t < 100);
      if (recent.length < 2) return 0;
      const a = recent[0];
      const b = recent.at(-1);
      return b.t === a.t ? 0 : ((b.pos - a.pos) / (b.t - a.t)) * 1000;
    },
  };
}
