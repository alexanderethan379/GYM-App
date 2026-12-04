/** All user-facing formatting goes through here: UK dates, 24-hour time, kg. */

const pad = (n: number): string => String(n).padStart(2, '0');

/** dd/MM/yyyy */
export function formatDate(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** HH:mm, 24-hour */
export function formatTime(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** "Wed 04/12" */
export function formatShortDay(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  return `${DAY_NAMES[date.getDay()]} ${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
}

export function formatKg(kg: number, digits = 2): string {
  const factor = 10 ** digits;
  return `${Math.round(kg * factor) / factor} kg`;
}

export function formatNumber(n: number, digits = 1): string {
  const factor = 10 ** digits;
  return String(Math.round(n * factor) / factor);
}

export function formatSigned(n: number, digits = 2, unit = ''): string {
  const factor = 10 ** digits;
  const v = Math.round(n * factor) / factor;
  return `${v > 0 ? '+' : ''}${v}${unit}`;
}

/** Local calendar day key, yyyy-mm-dd (not UTC). */
export function dayKey(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInputValue(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  return `${dayKey(date)}T${formatTime(date)}`;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
