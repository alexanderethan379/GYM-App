export const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, days: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

/** Monday 00:00 of the week containing d (UK weeks start on Monday). */
export function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  const offset = (x.getDay() + 6) % 7;
  return addDays(x, -offset);
}

/** Parses a yyyy-mm-dd key as local midnight; undefined if malformed. */
export function parseDayKey(key: string | null | undefined): Date | undefined {
  const m = key?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/**
 * Default time for a new entry on a given day: now if it's today, otherwise
 * that day at the current clock time (so back-filling yesterday's lunch
 * starts somewhere sensible and is always editable).
 */
export function defaultEntryTime(day: Date, now: Date): Date {
  if (startOfDay(day).getTime() === startOfDay(now).getTime()) return new Date(now);
  const d = startOfDay(day);
  d.setHours(now.getHours(), now.getMinutes(), 0, 0);
  return d;
}

export const MINUTE_MS = 60_000;

export function addMinutes(d: Date, minutes: number): Date {
  return new Date(d.getTime() + minutes * MINUTE_MS);
}

/** The given day at a "HH:mm" clock time (local). Times before 05:00 roll into the next day, so a 00:30 bedtime is after 23:00. */
export function atClock(day: Date, hhmm: string, rollEarlyHours = true): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = startOfDay(day);
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  if (rollEarlyHours && (h ?? 0) < 5) d.setDate(d.getDate() + 1);
  return d;
}

/** Rounds up to the next multiple of `step` minutes (e.g. 14:07 → 14:15). */
export function ceilToMinutes(d: Date, step: number): Date {
  const ms = step * MINUTE_MS;
  return new Date(Math.ceil(d.getTime() / ms) * ms);
}

/** Whole days between two dates' local calendar days (b − a). */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY_MS);
}
