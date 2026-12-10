// Ermittelt die Daten des kommenden Wochenendes (Zeitzone Europe/Berlin).
// Ist heute Samstag, zählt heute als Samstag. Ist heute Sonntag, wird nur
// noch der heutige Sonntag und der nächste Samstag gezeigt.

const TZ = 'Europe/Berlin';

/** Liefert "YYYY-MM-DD" für ein Datum in Berliner Zeit. */
export function berlinDateString(date) {
  // en-CA formatiert als YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(date);
}

/** Addiert Tage zu einem "YYYY-MM-DD"-String. */
export function addDays(isoDate, days) {
  const d = new Date(isoDate + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Wochentag 0=So … 6=Sa für einen "YYYY-MM-DD"-String. */
export function weekday(isoDate) {
  return new Date(isoDate + 'T12:00:00Z').getUTCDay();
}

/** Gibt [{key:'sa'|'so', date:'YYYY-MM-DD'}] sortiert nach Datum zurück. */
export function weekendDates(now = new Date()) {
  const today = berlinDateString(now);
  const wd = weekday(today);
  let sat;
  let sun;
  if (wd === 0) {
    sun = today;
    sat = addDays(today, 6);
  } else {
    sat = addDays(today, 6 - wd);
    sun = addDays(sat, 1);
  }
  return [
    { key: 'sa', date: sat },
    { key: 'so', date: sun },
  ].sort((a, b) => a.date.localeCompare(b.date));
}

const DAY_NAMES = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

/** "Samstag, 12.12." */
export function dayLabel(isoDate) {
  const [, m, d] = isoDate.split('-');
  return `${DAY_NAMES[weekday(isoDate)]}, ${Number(d)}.${Number(m)}.`;
}
