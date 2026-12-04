import { cardioTotals, type CardioLike } from '../../domain/cardio';
import { startOfDay } from '../../lib/dates';
import { dayKey, formatWeekday } from '../../lib/format';
import type { CoachConfig } from '../config';
import type { DayFocus, PlannedDay, Recommendation } from '../types';

export interface CardioPlanInput {
  now: Date;
  /** This week's logged cardio (Monday onwards). */
  logged: readonly CardioLike[];
  /** Monday to Sunday of this week with each day's training focus. */
  week: readonly PlannedDay[];
}

export interface PlannedCardio {
  date: Date;
  minutes: number;
  type: string;
  slot: string;
}

const UPPER: readonly DayFocus[] = ['push', 'pull', 'upper'];
const LOWER: readonly DayFocus[] = ['legs', 'lower'];

/** Lower is better: rest days first, then after upper sessions; leg days last. */
function dayScore(focus: DayFocus): number {
  if (focus === 'rest') return 0;
  if (UPPER.includes(focus)) return 1;
  if (LOWER.includes(focus)) return 3;
  return 2;
}

function slotText(focus: DayFocus): string {
  if (focus === 'rest') return 'on your rest day';
  if (UPPER.includes(focus)) return 'after upper';
  if (LOWER.includes(focus)) return 'after legs';
  return 'after training';
}

const ceil5 = (n: number): number => Math.ceil(n / 5) * 5;

/**
 * Plans the rest of the week against the weekly target (SPEC 5e): at most one
 * session a day, rest days and post-upper days first, and only easy walking
 * the day before legs (never hard cardio before leg day).
 */
export function planCardio(input: CardioPlanInput, config: CoachConfig): { plan: PlannedCardio[]; remainingMinutes: number; remainingSessions: number } {
  const c = config.cardio;
  const totals = cardioTotals(input.logged);
  const remainingMinutes = Math.max(0, c.weeklyMinutes - totals.minutes);
  const remainingSessions = Math.max(0, c.weeklySessions - totals.sessions);
  if (remainingMinutes === 0 && remainingSessions === 0) return { plan: [], remainingMinutes, remainingSessions };

  const today = startOfDay(input.now).getTime();
  const perDay = new Map<string, number>();
  for (const s of input.logged) perDay.set(dayKey(new Date(s.at)), (perDay.get(dayKey(new Date(s.at))) ?? 0) + 1);
  const candidates = input.week
    .map((d, i) => ({ ...d, next: input.week[i + 1]?.focus }))
    .filter((d) => startOfDay(d.date).getTime() >= today && (perDay.get(dayKey(d.date)) ?? 0) < c.maxPerDay);

  let needed = Math.max(remainingSessions, Math.ceil(remainingMinutes / c.sessionMinutes.max), remainingMinutes > 0 ? 1 : 0);
  needed = Math.min(needed, candidates.length);
  if (needed === 0) return { plan: [], remainingMinutes, remainingSessions };
  const minutes = Math.min(c.sessionMinutes.max, Math.max(c.sessionMinutes.min, ceil5(remainingMinutes / needed)));

  const chosen = [...candidates]
    .map((d, order) => ({ d, order }))
    .sort((a, b) => dayScore(a.d.focus) - dayScore(b.d.focus) || a.order - b.order)
    .slice(0, needed)
    .sort((a, b) => a.order - b.order)
    .map((x) => x.d);

  let walks = 0;
  const plan = chosen.map((d) => {
    const beforeLegs = d.next !== undefined && LOWER.includes(d.next);
    let type: string;
    if (beforeLegs || d.focus === 'rest') type = walks++ % 2 === 0 ? 'incline walk' : 'walk';
    else if (LOWER.includes(d.focus)) type = 'walk';
    else type = 'Zone 2 bike';
    return { date: d.date, minutes, type, slot: slotText(d.focus) };
  });
  return { plan, remainingMinutes, remainingSessions };
}

function joinOr(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

/**
 * SPEC 5e. Example: "No cardio Monday or Tuesday. Plan: Wed 40 min incline
 * walk after upper, Fri 40 min Zone 2 bike, Sat 40 min walk. That still hits
 * 120 min."
 */
export function cardioRule(input: CardioPlanInput, config: CoachConfig): Recommendation | null {
  const c = config.cardio;
  const totals = cardioTotals(input.logged);
  const { plan, remainingMinutes, remainingSessions } = planCardio(input, config);
  const target = `${c.weeklySessions} sessions / ${c.weeklyMinutes} min`;
  const doneText = `This week: ${totals.sessions} session${totals.sessions === 1 ? '' : 's'}, ${totals.minutes} min (target ${target})`;
  const base = { id: 'cardio-plan', category: 'cardio' as const, because: [doneText] };

  if (remainingMinutes === 0 && remainingSessions === 0) {
    return { ...base, priority: 6, confidence: 'high', title: 'Cardio target hit', message: `${totals.sessions} sessions, ${totals.minutes} min this week. Nice work.` };
  }

  const today = startOfDay(input.now).getTime();
  const loggedDays = new Set(input.logged.map((s) => dayKey(new Date(s.at))));
  const missed = input.week.filter((d) => startOfDay(d.date).getTime() < today && !loggedDays.has(dayKey(d.date))).map((d) => formatWeekday(d.date));
  const opener =
    totals.sessions === 0 && missed.length > 0
      ? `No cardio ${joinOr(missed)}.`
      : totals.sessions > 0
        ? `Done so far: ${totals.sessions} session${totals.sessions === 1 ? '' : 's'}, ${totals.minutes} min.`
        : '';

  if (plan.length === 0) {
    return {
      ...base,
      priority: 5,
      confidence: 'high',
      title: 'Cardio target missed this week',
      message: `${opener} No days left this week, so you'll finish ${remainingMinutes} min short. Start fresh on Monday.`.trim(),
    };
  }

  const plannedMinutes = plan.reduce((s, p) => s + p.minutes, 0);
  const hits = totals.minutes + plannedMinutes >= c.weeklyMinutes;
  const items = plan.map((p) => `${formatWeekday(p.date, true)} ${p.minutes} min ${p.type} ${p.slot}`);
  const todays = plan.find((p) => startOfDay(p.date).getTime() === today);
  const closing = hits
    ? `That ${missed.length > 0 ? 'still ' : ''}hits ${c.weeklyMinutes} min.`
    : `That gets you to ${totals.minutes + plannedMinutes} of ${c.weeklyMinutes} min.`;

  return {
    ...base,
    priority: todays ? 2 : 4,
    confidence: 'high',
    title: todays ? `Cardio today: ${todays.minutes} min ${todays.type}` : `Cardio: ${remainingMinutes} min to go`,
    message: `${opener} Plan: ${items.join(', ')}. ${closing}`.trim(),
    ...(todays && { nextAction: `Cardio: ${todays.minutes} min ${todays.type}` }),
    because: [
      doneText,
      `${remainingMinutes} min and ${remainingSessions} session${remainingSessions === 1 ? '' : 's'} left, max ${c.maxPerDay} a day`,
      'Rest days and days after upper sessions first; only easy walking the day before legs',
    ],
    action: { kind: 'log-cardio' },
  };
}
