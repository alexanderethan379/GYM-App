import { groupIntoMeals, type Macros, type MealGroup, type TimedEntry } from '../../domain/nutrition';
import { addMinutes, atClock, ceilToMinutes, MINUTE_MS } from '../../lib/dates';
import { formatNumber, formatTime, formatTimeRange } from '../../lib/format';
import type { CoachConfig, Range } from '../config';
import type { Recommendation, WeeklyWindow } from '../types';

export type MealSize = 'large' | 'moderate' | 'small';

/** SPEC 5a: large (≥60 g carbs, ≥700 kcal or high fat), moderate (30–60 g carbs), small carb snack. */
export function classifyMeal(m: Macros, config: CoachConfig): MealSize {
  const t = config.mealTiming;
  if (m.carbs >= t.largeMealCarbsG || m.kcal >= t.largeMealKcal || m.fat >= t.largeMealFatG) return 'large';
  if (m.carbs >= t.moderateMealCarbsG) return 'moderate';
  // Under 30 g carbs but fatty or fibrous still digests slowly, so treat it as moderate.
  if (m.fat > t.smallSnackMaxFatG || (m.fibre ?? 0) > t.smallSnackMaxFibreG) return 'moderate';
  return 'small';
}

function windowFor(size: MealSize, config: CoachConfig): Range {
  const t = config.mealTiming;
  return size === 'large' ? t.largeWindowMin : size === 'moderate' ? t.moderateWindowMin : t.smallWindowMin;
}

const SIZE_TEXT: Record<MealSize, string> = { large: 'a large meal', moderate: 'a moderate meal', small: 'a small carb snack' };

export interface TrainingWindowInput {
  now: Date;
  /** Recent food entries (today and late yesterday is plenty). */
  entries: readonly TimedEntry[];
  unavailable: readonly WeeklyWindow[];
  bedTime: string;
  /** True when today is a planned training day and nothing has been logged or started yet. */
  needsSession: boolean;
  dayName?: string;
}

interface Busy {
  start: Date;
  end: Date;
  label: string;
}

/** Today's unavailable slots as real times. */
export function busySlots(day: Date, unavailable: readonly WeeklyWindow[]): Busy[] {
  return unavailable
    .filter((u) => u.day === day.getDay())
    .map((u) => ({ start: atClock(day, u.start, false), end: atClock(day, u.end, false), label: `${u.start}–${u.end}` }));
}

/**
 * Start times between `from` and `to` (5-minute steps) for a session of
 * `minutes` that avoid every busy slot and finish by `latestFinish`.
 * Returns the first contiguous run, or undefined if none fits.
 */
export function freeStarts(
  from: Date,
  to: Date,
  minutes: number,
  busy: readonly Busy[],
  latestFinish: Date,
): { first: Date; last: Date } | undefined {
  let first: Date | undefined;
  let last: Date | undefined;
  for (let t = from.getTime(); t <= to.getTime(); t += 5 * MINUTE_MS) {
    const end = t + minutes * MINUTE_MS;
    const ok = end <= latestFinish.getTime() && busy.every((b) => end <= b.start.getTime() || t >= b.end.getTime());
    if (ok) {
      if (!first) first = new Date(t);
      last = new Date(t);
    } else if (first) {
      break;
    }
  }
  return first && last ? { first, last } : undefined;
}

const FAST_CARBS = 'e.g. a banana, or 2 rice cakes with honey';

/**
 * SPEC 5a: the best time to train based on the last meal, respecting
 * unavailable times. Example: "You had 85 g carbs at 12:00, so your best
 * training window is 14:00–15:00."
 */
export function trainingWindowRule(input: TrainingWindowInput, config: CoachConfig): Recommendation | null {
  const { now } = input;
  if (!input.needsSession) return null;
  const t = config.mealTiming;
  const bed = atClock(now, input.bedTime);
  const latestFinish = addMinutes(bed, -t.finishBeforeBedMin);
  const busy = busySlots(now, input.unavailable);
  const earliest = ceilToMinutes(now, 5);
  const session = t.sessionMinutes;
  const base = { id: 'training-window', category: 'training' as const, priority: 1 };

  const past = input.entries.filter((e) => new Date(e.at).getTime() <= now.getTime());
  const meals: MealGroup[] = groupIntoMeals(past, config.nutrition.mealGapMinutes);
  const last = meals.at(-1);
  const lastEnd = last ? new Date(last.end) : undefined;
  const hoursSince = lastEnd ? (now.getTime() - lastEnd.getTime()) / 3_600_000 : Infinity;
  const carbs = `${t.preWorkoutCarbsG.min}–${t.preWorkoutCarbsG.max} g fast carbs`;

  // Nothing in the last 4 h: fuel first, then train 30–60 min later.
  if (!last || hoursSince >= t.fastedHours) {
    const slot = freeStarts(addMinutes(earliest, t.preWorkoutLeadMin.min), bed, session, busy, latestFinish);
    if (!slot) return noWindowLeft(input, config);
    const eatFrom = addMinutes(slot.first, -t.preWorkoutLeadMin.max);
    const eatAt = eatFrom < earliest ? earliest : eatFrom;
    const trainTo = addMinutes(eatAt, t.preWorkoutLeadMin.max);
    const trainFrom = slot.first;
    const trainEnd = trainTo > slot.last ? slot.last : trainTo < trainFrom ? trainFrom : trainTo;
    const since = lastEnd ? `Nothing eaten since ${formatTime(lastEnd)}` : `Nothing eaten in the last ${t.fastedHours} h`;
    return {
      ...base,
      confidence: 'medium',
      title: `Fuel up, then train`,
      message: `${since}. Have ${carbs} (${FAST_CARBS}) ${eatAt.getTime() === earliest.getTime() ? 'now' : `at ${formatTime(eatAt)}`}, then train ${formatTimeRange(trainFrom, trainEnd)}.`,
      nextAction: `Eat ${carbs}, train ${formatTime(trainFrom)}`,
      because: [
        lastEnd ? `Last meal ${formatTime(lastEnd)}, ${formatNumber(hoursSince, 1)} h ago` : 'No food logged recently',
        `Over ${t.fastedHours} h without food: a ${carbs} snack ${t.preWorkoutLeadMin.min}–${t.preWorkoutLeadMin.max} min before training helps performance`,
        ...busyNotes(busy),
      ],
    };
  }

  const size = classifyMeal(last.totals, config);
  const w = windowFor(size, config);
  const idealFrom = addMinutes(lastEnd!, w.min);
  const idealTo = addMinutes(lastEnd!, w.max);
  const mealText = `${formatNumber(last.totals.carbs, 0)} g carbs at ${formatTime(lastEnd!)}`;
  const because = [
    `Last meal ${formatTime(lastEnd!)}: ${formatNumber(last.totals.kcal, 0)} kcal, ${formatNumber(last.totals.carbs, 0)} g carbs, ${formatNumber(last.totals.fat, 0)} g fat`,
    `That counts as ${SIZE_TEXT[size]}: train ${formatMinutesRange(w)} later`,
    ...busyNotes(busy),
  ];

  // Window already passed but still under 4 h: train now, top up if starting late.
  if (now > idealTo) {
    const slot = freeStarts(earliest, addMinutes(lastEnd!, t.fastedHours * 60), session, busy, latestFinish);
    if (slot) {
      return {
        ...base,
        confidence: 'medium',
        title: 'Good time to train now',
        message: `You had ${mealText}, so it has had time to digest. Train ${formatTimeRange(slot.first, slot.last)}. If you start later, have ${carbs} first.`,
        nextAction: `Train now`,
        because,
      };
    }
    return fuelLater(input, config, because, mealText, earliest);
  }

  const from = idealFrom < earliest ? earliest : idealFrom;
  const slot = freeStarts(from, idealTo, session, busy, latestFinish);
  if (slot) {
    const nowish = slot.first.getTime() <= earliest.getTime();
    return {
      ...base,
      confidence: 'high',
      title: nowish ? 'Good time to train now' : `Train ${formatTimeRange(slot.first, slot.last)}`,
      message: `You had ${mealText}, so your best training window is ${formatTimeRange(slot.first, slot.last)}.`,
      nextAction: nowish ? `Train now, until ${formatTime(slot.last)}` : `Train ${formatTimeRange(slot.first, slot.last)}`,
      because,
    };
  }
  return fuelLater(input, config, because, mealText, from);
}

/** The meal's window is blocked: find the next free slot and plan a carb top-up before it. */
function fuelLater(
  input: TrainingWindowInput,
  config: CoachConfig,
  because: string[],
  mealText: string,
  from: Date,
): Recommendation | null {
  const t = config.mealTiming;
  const { now } = input;
  const bed = atClock(now, input.bedTime);
  const busy = busySlots(now, input.unavailable);
  const slot = freeStarts(from, bed, t.sessionMinutes, busy, addMinutes(bed, -t.finishBeforeBedMin));
  if (!slot) return noWindowLeft(input, config);
  const eatFrom = addMinutes(slot.first, -t.preWorkoutLeadMin.max);
  const eatTo = addMinutes(slot.first, -t.preWorkoutLeadMin.min);
  const blocker = busy.find((b) => b.end.getTime() <= slot.first.getTime() + 1);
  return {
    id: 'training-window',
    category: 'training',
    priority: 1,
    confidence: 'medium',
    title: `Train from ${formatTime(slot.first)}`,
    message: `You had ${mealText}, but ${blocker ? `you're unavailable ${blocker.label}` : 'that window has passed'}. Train from ${formatTime(slot.first)} and have ${t.preWorkoutCarbsG.min}–${t.preWorkoutCarbsG.max} g fast carbs at ${formatTimeRange(eatFrom, eatTo)} to top up.`,
    nextAction: `Train from ${formatTime(slot.first)}`,
    because,
  };
}

function noWindowLeft(input: TrainingWindowInput, config: CoachConfig): Recommendation {
  return {
    id: 'training-window',
    category: 'training',
    priority: 3,
    confidence: 'medium',
    title: 'No training window left today',
    message: `There's no ${config.mealTiming.sessionMinutes}-minute slot left that finishes ${formatHours(config.mealTiming.finishBeforeBedMin)} before bed (${input.bedTime}). Move ${input.dayName ?? 'the session'} to tomorrow.`,
    because: [`Bedtime ${input.bedTime}`, ...busyNotes(busySlots(input.now, input.unavailable))],
  };
}

function busyNotes(busy: readonly Busy[]): string[] {
  return busy.map((b) => `Unavailable today ${b.label}`);
}

/** 120–180 → "2–3 h", 30–60 → "30–60 min". */
export function formatMinutesRange(r: Range): string {
  if (r.min % 60 === 0 && r.max % 60 === 0) return `${r.min / 60}–${r.max / 60} h`;
  return `${r.min}–${r.max} min`;
}

function formatHours(min: number): string {
  return min % 60 === 0 ? `${min / 60} h` : min < 60 ? `${min} min` : `${formatNumber(min / 60, 1)} h`;
}
