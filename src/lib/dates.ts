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
