/**
 * Reminders for an installed PWA without a push server (agreed v1 plan):
 * in-app nudges while the app is open, plus an optional .ics calendar file
 * whose repeating events alert from the phone's own calendar app.
 */
import { addDays, startOfDay } from '../lib/dates';

export type ReminderKind = 'weigh-in' | 'check-in' | 'meals' | 'creatine' | 'review';

export const REMINDER_LABELS: Record<ReminderKind, string> = {
  'weigh-in': 'Morning weigh-in',
  'check-in': 'Daily check-in',
  meals: 'Protein feeds',
  creatine: 'Creatine',
  review: 'Weekly review (Sunday)',
};

export interface ReminderEvent {
  uid: string;
  title: string;
  description: string;
  /** HH:mm local time. */
  time: string;
  /** 'daily', or weekdays (0 = Sunday) for a weekly repeat. */
  repeat: 'daily' | number[];
  durationMin: number;
}

const toMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const toClock = (min: number): string => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/**
 * Evenly spaced protein feeds from 30 min after waking to 60 min before bed,
 * as many as fit (up to `feeds.max`) with at least `gapHours.min` between
 * them, rounded to 15 minutes.
 */
export function feedTimes(wakeTime: string, bedTime: string, feeds: { min: number; max: number }, gapHours: { min: number; max: number }): string[] {
  const first = toMin(wakeTime) + 30;
  let bed = toMin(bedTime);
  if (bed <= toMin(wakeTime)) bed += 1440; // bedtime after midnight
  const last = bed - 60;
  const span = last - first;
  let n = feeds.max;
  while (n > feeds.min && span / (n - 1) < gapHours.min * 60) n--;
  if (n < 2 || span <= 0) return [toClock(first)];
  return Array.from({ length: n }, (_, i) => toClock(Math.round((first + (span * i) / (n - 1)) / 15) * 15));
}

/** The repeating calendar events for the chosen reminders. */
export function reminderPlan(
  profile: { wakeTime: string; bedTime: string },
  meals: { feedsPerDay: { min: number; max: number }; feedGapHours: { min: number; max: number } },
  kinds: readonly ReminderKind[],
): ReminderEvent[] {
  const wake = toMin(profile.wakeTime);
  const out: ReminderEvent[] = [];
  if (kinds.includes('weigh-in')) {
    out.push({
      uid: 'lean80-weigh-in',
      title: 'Lean 80: weigh in',
      description: 'Morning weigh-in: after the toilet, before food or drink. Log it in Lean 80 → Body.',
      time: toClock(wake + 5),
      repeat: 'daily',
      durationMin: 5,
    });
  }
  if (kinds.includes('check-in')) {
    out.push({
      uid: 'lean80-check-in',
      title: 'Lean 80: check-in',
      description: "Log last night's sleep and how you feel (energy 1–5) on the Today screen.",
      time: toClock(wake + 15),
      repeat: 'daily',
      durationMin: 5,
    });
  }
  if (kinds.includes('creatine')) {
    out.push({ uid: 'lean80-creatine', title: 'Lean 80: creatine', description: 'Take 3–5 g creatine and tick it in the check-in.', time: toClock(wake + 30), repeat: 'daily', durationMin: 5 });
  }
  if (kinds.includes('meals')) {
    feedTimes(profile.wakeTime, profile.bedTime, meals.feedsPerDay, meals.feedGapHours).forEach((t, i) =>
      out.push({
        uid: `lean80-meal-${i + 1}`,
        title: `Lean 80: protein feed ${i + 1}`,
        description: 'Aim for about 0.4 g/kg protein. Open Lean 80 for the exact amount and the best training window.',
        time: t,
        repeat: 'daily',
        durationMin: 15,
      }),
    );
  }
  if (kinds.includes('review')) {
    out.push({
      uid: 'lean80-weekly-review',
      title: 'Lean 80: weekly review',
      description: "Your weekly review is ready: sessions, PRs, trend weight and next week's calories.",
      time: '19:00',
      repeat: [0],
      durationMin: 15,
    });
  }
  return out;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const icsDate = (d: Date): string => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const icsUtc = (d: Date): string => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const escapeText = (s: string): string => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

/** Folds a content line to 75 octets (RFC 5545 §3.1), never splitting a character. */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + b > limit) {
      parts.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/** First occurrence on or after `now`. */
export function firstOccurrence(event: ReminderEvent, now: Date): Date {
  const [h, m] = event.time.split(':').map(Number);
  for (let i = 0; i < 8; i++) {
    const d = addDays(startOfDay(now), i);
    d.setHours(h ?? 0, m ?? 0, 0, 0);
    const dayOk = event.repeat === 'daily' || event.repeat.includes(d.getDay());
    if (dayOk && d >= now) return d;
  }
  return addDays(startOfDay(now), 1);
}

/**
 * An iCalendar file of repeating events with an alert at the start time.
 * Times are "floating" (local wall-clock), so 07:35 stays 07:35 through
 * clock changes.
 */
export function buildIcs(events: readonly ReminderEvent[], now: Date): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lean 80//Reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Lean 80'];
  for (const e of events) {
    const rrule = e.repeat === 'daily' ? 'FREQ=DAILY' : `FREQ=WEEKLY;BYDAY=${e.repeat.map((d) => BYDAY[d]).join(',')}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@lean80.app`,
      `DTSTAMP:${icsUtc(now)}`,
      `DTSTART:${icsDate(firstOccurrence(e, now))}`,
      `DURATION:PT${e.durationMin}M`,
      `RRULE:${rrule}`,
      `SUMMARY:${escapeText(e.title)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(e.title)}`,
      'TRIGGER:PT0M',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}
