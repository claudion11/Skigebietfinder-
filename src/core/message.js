// Text der Freitags-Benachrichtigung (ntfy).

import { dayLabel } from './dates.js';

/**
 * @returns {{ title: string, message: string }}
 */
export function formatNotification(result, trend = null, siteUrl = '') {
  const lines = [];
  for (const d of result.days) {
    const best = d.ranking[0];
    if (!best) continue;
    const short = dayLabel(d.date).replace(/^(\w\w)\w*/, '$1'); // "Sa, 12.12."
    lines.push(`${short}: ${best.name} (${best.score})`);
    lines.push(`  ${best.reasons.join(' · ')}`);
    const runnerUp = d.ranking[1];
    if (runnerUp) lines.push(`  2. ${runnerUp.name} (${runnerUp.score})`);
    const prev = trend?.[d.key]?.winner;
    if (prev) lines.push(`  Vorwoche: ${prev.name} (${prev.score})`);
  }
  if (siteUrl) lines.push('', 'Details: ' + siteUrl);
  const top = result.days.map((d) => d.ranking[0]?.score ?? 0);
  const title = Math.max(...top) >= 70 ? 'Ski-Tipp: gutes Wochenende!' : 'Ski-Tipp fürs Wochenende';
  return { title, message: lines.join('\n') };
}
