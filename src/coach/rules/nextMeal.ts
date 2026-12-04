import { groupIntoMeals, sumMacros, type TimedEntry } from '../../domain/nutrition';
import { addMinutes, atClock, ceilToMinutes } from '../../lib/dates';
import { formatNumber, formatThousands, formatTime, formatTimeRange, roundTo } from '../../lib/format';
import type { CoachConfig } from '../config';
import type { Recommendation } from '../types';

export interface NextMealInput {
  now: Date;
  /** Today's food entries. */
  entries: readonly TimedEntry[];
  /** Today's sessions. */
  sessions: readonly { at: string; finishedAt?: string }[];
  weightKg: number;
  bedTime: string;
  proteinTargetG: number;
  kcalTarget: number;
}

/** Everyday protein top-ups, in the order the coach suggests them. */
export const PROTEIN_TOP_UPS: readonly { label: string; protein: number }[] = [
  { label: '250 g Greek yoghurt', protein: 25 },
  { label: 'a whey shake', protein: 24 },
  { label: '200 g cottage cheese', protein: 22 },
  { label: '3 eggs', protein: 19 },
];

/** The first single, pair or trio of top-ups (in list order) that covers the shortfall. */
export function proteinTopUp(shortG: number): string {
  const items = PROTEIN_TOP_UPS;
  const single = [...items].sort((a, b) => a.protein - b.protein).find((i) => i.protein >= shortG);
  if (single) return single.label;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (items[i]!.protein + items[j]!.protein >= shortG) return `${items[i]!.label} + ${items[j]!.label}`;
    }
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      for (let k = j + 1; k < items.length; k++) {
        if (items[i]!.protein + items[j]!.protein + items[k]!.protein >= shortG) {
          return `${items[i]!.label}, ${items[j]!.label} + ${items[k]!.label}`;
        }
      }
    }
  }
  return 'a whey shake and a high-protein meal';
}

/** ~0.4 g/kg per feed, rounded to 5 g. */
export function proteinPerFeed(weightKg: number, config: CoachConfig): number {
  return roundTo(weightKg * config.meals.proteinPerFeedGPerKg, 5);
}

/**
 * SPEC 5b: post-workout meal, the next protein feed (3–5 h apart, ~0.4 g/kg)
 * and the end-of-day protein check.
 */
export function nextMealRules(input: NextMealInput, config: CoachConfig): Recommendation[] {
  const { now } = input;
  const m = config.meals;
  const bed = atClock(now, input.bedTime);
  if (now >= bed) return [];
  const past = input.entries.filter((e) => new Date(e.at) <= now);
  const meals = groupIntoMeals(past, config.nutrition.mealGapMinutes);
  const feeds = meals.filter((g) => g.totals.protein >= m.minFeedProteinG);
  const perFeed = proteinPerFeed(input.weightKg, config);
  const perFeedBecause = `${m.proteinPerFeedGPerKg} g/kg × ${formatNumber(input.weightKg, 1)} kg ≈ ${perFeed} g protein per feed`;
  const totals = sumMacros(past);
  const out: Recommendation[] = [];

  // End of day: protein short with only a few hours left.
  const hoursLeft = (bed.getTime() - now.getTime()) / 3_600_000;
  const proteinShort = Math.round(input.proteinTargetG - totals.protein);
  if (hoursLeft <= m.endOfDayHours) {
    if (proteinShort >= m.proteinShortfallMinG) {
      const kcalShort = Math.round(input.kcalTarget - totals.kcal);
      const extra = kcalShort >= m.kcalShortfallMin ? ` You're also ${formatThousands(kcalShort)} kcal under target, so add carbs too (e.g. granola or toast).` : '';
      out.push({
        id: 'end-of-day',
        category: 'nutrition',
        priority: 1,
        confidence: past.length > 0 ? 'high' : 'low',
        title: `${proteinShort} g protein to go`,
        message: `${proteinShort} g protein short with ${formatNumber(hoursLeft, 0)} h until bed, e.g. ${proteinTopUp(proteinShort)}.${extra}`,
        nextAction: `Eat ${proteinShort} g protein before bed`,
        because: [
          `Protein so far ${formatNumber(totals.protein, 0)} g of ${input.proteinTargetG} g`,
          `Bedtime ${input.bedTime}`,
          ...(past.length === 0 ? ['Nothing logged today: if you ate but did not log it, ignore this'] : []),
        ],
        action: { kind: 'log-food' },
      });
    }
    return out;
  }

  // Post-workout: eat within ~90 min of finishing.
  const finished = input.sessions
    .filter((s) => s.finishedAt && new Date(s.finishedAt) <= now)
    .sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))[0];
  if (finished) {
    const end = new Date(finished.finishedAt!);
    const fedSince = feeds.some((f) => new Date(f.end) >= end);
    const eatBy = addMinutes(end, m.postWorkoutEatWithinMin);
    const stillRelevant = now.getTime() - end.getTime() <= 3 * 3_600_000;
    if (!fedSince && stillRelevant) {
      const carbs = roundTo(input.weightKg * m.postWorkoutCarbsGPerKg, 5);
      const late = now > eatBy;
      out.push({
        id: 'post-workout',
        category: 'nutrition',
        priority: 1,
        confidence: 'high',
        title: late ? 'Eat now' : `Eat by ${formatTime(eatBy)}`,
        message: `Gym finished ${formatTime(end)}. ${late ? 'Eat now' : `Eat by ${formatTime(eatBy)}`}: aim for ${perFeed} g protein, ${carbs} g carbs.`,
        nextAction: late ? `Eat now: ${perFeed} g protein, ${carbs} g carbs` : `Eat by ${formatTime(eatBy)}`,
        because: [
          `Session finished ${formatTime(end)}, no protein feed logged since`,
          `Post-workout meal within ~${m.postWorkoutEatWithinMin} min`,
          perFeedBecause,
          `Carbs ${m.postWorkoutCarbsGPerKg} g/kg to refuel`,
        ],
        action: { kind: 'log-food' },
      });
      return out;
    }
  }

  // Next protein feed, 3–5 h after the last one.
  const lastFeed = feeds.at(-1);
  const feedsText = `${feeds.length} protein feed${feeds.length === 1 ? '' : 's'} so far (target ${m.feedsPerDay.min}–${m.feedsPerDay.max} a day)`;
  if (!lastFeed) {
    out.push({
      id: 'next-meal',
      category: 'nutrition',
      priority: 2,
      confidence: past.length > 0 ? 'medium' : 'low',
      title: 'First protein feed',
      message: `No protein feed logged yet today. Aim for ${perFeed} g protein at your next meal.`,
      nextAction: `Eat: ${perFeed} g protein`,
      because: [feedsText, perFeedBecause],
      action: { kind: 'log-food' },
    });
    return out;
  }

  const lastEnd = new Date(lastFeed.end);
  const from = ceilToMinutes(addMinutes(lastEnd, m.feedGapHours.min * 60), 5);
  const to = ceilToMinutes(addMinutes(lastEnd, m.feedGapHours.max * 60), 5);
  // Too close to bed for another full feed: the end-of-day check takes over later.
  if (from > addMinutes(bed, -60)) return out;
  const cappedTo = to > addMinutes(bed, -30) ? addMinutes(bed, -30) : to;
  const because = [
    `Last protein feed ${formatTime(lastEnd)} (${formatNumber(lastFeed.totals.protein, 0)} g)`,
    `Feeds ${m.feedGapHours.min}–${m.feedGapHours.max} h apart`,
    feedsText,
    perFeedBecause,
  ];

  if (now > cappedTo) {
    out.push({
      id: 'next-meal',
      category: 'nutrition',
      priority: 2,
      confidence: 'high',
      title: 'Time to eat',
      message: `It's been ${formatNumber((now.getTime() - lastEnd.getTime()) / 3_600_000, 1)} h since your last protein feed. Eat now: aim for ${perFeed} g protein.`,
      nextAction: `Eat now: ${perFeed} g protein`,
      because,
      action: { kind: 'log-food' },
    });
  } else if (now >= from) {
    out.push({
      id: 'next-meal',
      category: 'nutrition',
      priority: 2,
      confidence: 'high',
      title: `Eat by ${formatTime(cappedTo)}`,
      message: `Good time for your next meal. Eat by ${formatTime(cappedTo)}: aim for ${perFeed} g protein.`,
      nextAction: `Eat by ${formatTime(cappedTo)}`,
      because,
      action: { kind: 'log-food' },
    });
  } else {
    out.push({
      id: 'next-meal',
      category: 'nutrition',
      priority: 4,
      confidence: 'high',
      title: `Next meal ${formatTimeRange(from, cappedTo)}`,
      message: `Next meal ${formatTimeRange(from, cappedTo)}: aim for ${perFeed} g protein.`,
      nextAction: `Eat ${formatTimeRange(from, cappedTo)}`,
      because,
    });
  }
  return out;
}
