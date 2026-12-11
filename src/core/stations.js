// Gemessene Schneehöhen der automatischen Wetterstationen des
// Lawinenwarndiensts Tirol ("Wetterstationsdaten Tirol", Land Tirol,
// Lizenz CC BY 4.0, data.gv.at). Format: GeoJSON, ein Feature pro Station.
// Wichtige Felder: name, HS (Schneehöhe cm), HSD24 (Änderung 24 h, cm), date.

export const STATION_ATTRIBUTION = 'Land Tirol – Lawinenwarndienst (CC BY 4.0)';

/** Probiert die Quellen der Reihe nach, liefert die Features der ersten, die klappt. */
export async function fetchStations(urls, fetchFn = fetch) {
  let lastErr;
  for (const url of urls) {
    try {
      const res = await fetchFn(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!Array.isArray(json.features)) throw new Error('kein GeoJSON');
      return json.features;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Messstationen nicht erreichbar (${lastErr?.message})`);
}

/** Sucht eine Station per Name und gibt die relevanten Werte zurück (oder null). */
export function stationReading(features, name) {
  if (!name || !features) return null;
  const f = features.find((x) => x.properties?.name === name);
  if (!f) return null;
  const p = f.properties;
  if (p.HS === undefined || p.HS === null) return null;
  return {
    name: p.name,
    elevation: Math.round(f.geometry?.coordinates?.[2] ?? 0) || null,
    snowDepthCm: Math.round(p.HS),
    change24hCm: p.HSD24 === undefined || p.HSD24 === null ? null : Math.round(p.HSD24),
    measuredAt: p.date ?? null,
  };
}
