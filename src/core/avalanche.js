// Lawinenwarnstufe aus dem Lawinenlagebericht der Euregio
// (lawinen.report, Format CAAML v6, Lizenz CC BY 4.0).
// Nur zur Information – fließt nicht in den Score ein.

export const AVALANCHE_ATTRIBUTION = 'Lawinenwarndienste Tirol · Südtirol · Trentino (lawinen.report, CC BY 4.0)';

const LEVELS = { low: 1, moderate: 2, considerable: 3, high: 4, very_high: 5 };
export const LEVEL_NAMES = ['', 'gering', 'mäßig', 'erheblich', 'groß', 'sehr groß'];

export async function fetchBulletins(url, fetchFn = fetch) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`Lawinenbericht: HTTP ${res.status}`);
  const json = await res.json();
  if (!Array.isArray(json.bulletins)) throw new Error('Lawinenbericht: unbekanntes Format');
  return json.bulletins;
}

/** Passt eine Region (z. B. "AT-07-17-01") zu den Regionen eines Berichts? */
function regionMatches(bulletin, regionId) {
  return (bulletin.regions ?? []).some((r) => {
    const id = r.regionID;
    return id === regionId || id.startsWith(regionId + '-') || regionId.startsWith(id + '-');
  });
}

/**
 * Warnstufe für eine Region: höchste Stufe sowie getrennt unter/über der
 * angegebenen Höhengrenze. Rückgabe null, wenn die Region nicht abgedeckt ist.
 */
export function dangerFor(bulletins, regionId) {
  if (!bulletins || !regionId) return null;
  const b = bulletins.find((x) => regionMatches(x, regionId));
  if (!b) return null;
  let max = 0;
  let below = null;
  let above = null;
  let bound = null;
  for (const d of b.dangerRatings ?? []) {
    const lvl = LEVELS[d.mainValue] ?? 0;
    max = Math.max(max, lvl);
    if (d.elevation?.upperBound) { below = Math.max(below ?? 0, lvl); bound = d.elevation.upperBound; }
    else if (d.elevation?.lowerBound) { above = Math.max(above ?? 0, lvl); bound = d.elevation.lowerBound; }
  }
  if (!max) return null;
  return {
    level: max,
    name: LEVEL_NAMES[max],
    below,
    above,
    bound: bound === 'treeline' ? 'Waldgrenze' : bound ? `${bound} m` : null,
    validUntil: b.validTime?.endTime ?? null,
  };
}
