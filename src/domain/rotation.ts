/** Index of the next programme day after the last one completed (wraps around). */
export function nextDayIndex(dayIds: readonly string[], lastCompletedDayId: string | undefined): number {
  if (dayIds.length === 0) return -1;
  if (!lastCompletedDayId) return 0;
  const i = dayIds.indexOf(lastCompletedDayId);
  return i === -1 ? 0 : (i + 1) % dayIds.length;
}

export type Focus = 'push' | 'pull' | 'legs' | 'upper' | 'lower' | 'full' | 'other';

export interface RotationDay {
  id: string;
  name: string;
  focus: Focus;
}

export interface WeekPlanDay {
  date: Date;
  focus: Focus | 'rest';
  name: string;
  /** Programme day id, when this is a training day. */
  dayId?: string;
  /** A session was logged on this day. */
  logged: boolean;
}

/**
 * Monday–Sunday of the week containing `today`: logged sessions on past days
 * and today, then the rotation carried forward, skipping planned rest days.
 */
export function planWeek(params: {
  weekStart: Date;
  today: Date;
  days: readonly RotationDay[];
  /** Index of the next day in the rotation (see nextDayIndex). */
  nextIndex: number;
  restDays: readonly number[];
  /** This week's sessions with their programme day id. */
  sessions: readonly { at: string; dayId?: string; dayName: string }[];
}): WeekPlanDay[] {
  const { weekStart, today, days, restDays, sessions } = params;
  const todayKey = new Date(today).setHours(0, 0, 0, 0);
  let idx = params.nextIndex;
  const out: WeekPlanDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(weekStart);
    date.setDate(date.getDate() + i);
    const key = new Date(date).setHours(0, 0, 0, 0);
    const logged = sessions.find((s) => new Date(s.at).setHours(0, 0, 0, 0) === key);
    if (logged) {
      const day = days.find((d) => d.id === logged.dayId);
      out.push({ date, focus: day?.focus ?? 'other', name: logged.dayName, ...(day && { dayId: day.id }), logged: true });
      continue;
    }
    if (key < todayKey || restDays.includes(date.getDay()) || days.length === 0 || idx < 0) {
      out.push({ date, focus: 'rest', name: 'Rest', logged: false });
      continue;
    }
    const day = days[idx % days.length]!;
    idx = (idx + 1) % days.length;
    out.push({ date, focus: day.focus, name: day.name, dayId: day.id, logged: false });
  }
  return out;
}
