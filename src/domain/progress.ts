import { addDays, startOfWeek } from '../lib/dates';
import { dayKey, formatDate } from '../lib/format';
import { trendSeries, type WeighInLike } from './bodyweight';

export type Region = 'upper' | 'lower' | 'core';

export interface WeekBucket {
  weekStart: string; // yyyy-mm-dd (Monday)
  /** "dd/MM", for chart axes. */
  label: string;
  loggedDays: number;
  avgKcal?: number;
  avgProtein?: number;
  hardSets: number;
  upperSets: number;
  lowerSets: number;
  coreSets: number;
  cardioMinutes: number;
  /** 7-day trend weight at the end of the week (or today). */
  trendKg?: number;
}

/**
 * Week-by-week totals for the progress charts, oldest first, ending with the
 * current week. Food days count when above `minLoggedDayKcal`.
 */
export function weeklyBuckets(params: {
  now: Date;
  weeks: number;
  foodEntries: readonly { at: string; kcal: number; protein: number }[];
  sets: readonly { at: string; exerciseId: string; rir?: number; isWarmup?: boolean }[];
  regionOf: (exerciseId: string) => Region | undefined;
  cardio: readonly { at: string; minutes: number }[];
  weighIns: readonly WeighInLike[];
  minLoggedDayKcal: number;
  hardSetMaxRir: number;
  trendWindowDays?: number;
}): WeekBucket[] {
  const thisWeek = startOfWeek(params.now);
  const first = addDays(thisWeek, -7 * (params.weeks - 1));
  const index = (iso: string): number => {
    const d = new Date(iso);
    if (d < first) return -1;
    return Math.floor((startOfWeek(d).getTime() - first.getTime()) / (7 * 86_400_000) + 0.01);
  };
  const buckets: WeekBucket[] = Array.from({ length: params.weeks }, (_, i) => {
    const ws = addDays(first, 7 * i);
    return { weekStart: dayKey(ws), label: formatDate(ws).slice(0, 5), loggedDays: 0, hardSets: 0, upperSets: 0, lowerSets: 0, coreSets: 0, cardioMinutes: 0 };
  });

  const days = new Map<string, { i: number; kcal: number; protein: number }>();
  for (const e of params.foodEntries) {
    const i = index(e.at);
    if (i < 0 || i >= params.weeks) continue;
    const k = dayKey(e.at);
    const cur = days.get(k) ?? { i, kcal: 0, protein: 0 };
    days.set(k, { i, kcal: cur.kcal + e.kcal, protein: cur.protein + e.protein });
  }
  const sums = buckets.map(() => ({ kcal: 0, protein: 0, n: 0 }));
  for (const d of days.values()) {
    if (d.kcal < params.minLoggedDayKcal) continue;
    sums[d.i]!.kcal += d.kcal;
    sums[d.i]!.protein += d.protein;
    sums[d.i]!.n += 1;
  }
  sums.forEach((s, i) => {
    const b = buckets[i]!;
    b.loggedDays = s.n;
    if (s.n) {
      b.avgKcal = Math.round(s.kcal / s.n);
      b.avgProtein = Math.round(s.protein / s.n);
    }
  });

  for (const s of params.sets) {
    if (s.isWarmup || (s.rir !== undefined && s.rir > params.hardSetMaxRir)) continue;
    const i = index(s.at);
    if (i < 0 || i >= params.weeks) continue;
    const b = buckets[i]!;
    b.hardSets += 1;
    const r = params.regionOf(s.exerciseId);
    if (r === 'upper') b.upperSets += 1;
    else if (r === 'lower') b.lowerSets += 1;
    else if (r === 'core') b.coreSets += 1;
  }
  for (const c of params.cardio) {
    const i = index(c.at);
    if (i >= 0 && i < params.weeks) buckets[i]!.cardioMinutes += c.minutes;
  }

  const series = trendSeries([...params.weighIns], params.trendWindowDays ?? 7, params.now);
  buckets.forEach((b, i) => {
    const end = i === buckets.length - 1 ? params.now : addDays(first, 7 * i + 6);
    const p = [...series].reverse().find((x) => x.date <= end && x.date >= addDays(first, 7 * i));
    if (p) b.trendKg = Math.round(p.trend * 100) / 100;
  });
  return buckets;
}
