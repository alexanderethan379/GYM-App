import { addDays, DAY_MS, startOfDay } from '../lib/dates';
import { dayKey } from '../lib/format';

export interface WeighInLike {
  at: string; // ISO
  kg: number;
}

export interface TrendPoint {
  day: string; // yyyy-mm-dd (local)
  date: Date;
  /** Average of the day's weigh-ins, if any. */
  raw?: number;
  /** Moving average of weigh-ins in the trailing window. */
  trend: number;
}

/** One averaged reading per calendar day, oldest first. */
export function dailyAverages(weighIns: WeighInLike[]): { day: string; date: Date; kg: number }[] {
  const byDay = new Map<string, { date: Date; total: number; n: number }>();
  for (const w of weighIns) {
    const date = startOfDay(new Date(w.at));
    const key = dayKey(date);
    const cur = byDay.get(key) ?? { date, total: 0, n: 0 };
    cur.total += w.kg;
    cur.n += 1;
    byDay.set(key, cur);
  }
  return [...byDay.entries()]
    .map(([day, v]) => ({ day, date: v.date, kg: v.total / v.n }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

/**
 * Trailing moving average for every calendar day from the first weigh-in to
 * `until`. Missing days simply average fewer readings.
 */
export function trendSeries(weighIns: WeighInLike[], windowDays = 7, until?: Date): TrendPoint[] {
  const days = dailyAverages(weighIns);
  if (days.length === 0) return [];
  const first = days[0]!.date;
  const last = startOfDay(until ?? days[days.length - 1]!.date);
  const out: TrendPoint[] = [];
  for (let d = first; d.getTime() <= last.getTime(); d = addDays(d, 1)) {
    const from = d.getTime() - (windowDays - 1) * DAY_MS;
    const window = days.filter((x) => x.date.getTime() >= from - 1 && x.date.getTime() <= d.getTime());
    if (window.length === 0) continue;
    const key = dayKey(d);
    const today = days.find((x) => x.day === key);
    out.push({
      day: key,
      date: d,
      ...(today && { raw: today.kg }),
      trend: window.reduce((s, x) => s + x.kg, 0) / window.length,
    });
  }
  return out;
}

export interface WeeklyRate {
  kgPerWeek: number;
  pctPerWeek: number;
  latestTrend: number;
  comparedTrend: number;
  weighInsUsed: number;
}

/** Change in trend weight over the last 7 days. */
export function weeklyRate(weighIns: WeighInLike[], windowDays = 7, now?: Date): WeeklyRate | undefined {
  const series = trendSeries(weighIns, windowDays, now);
  if (series.length < 8) return undefined;
  const latest = series[series.length - 1]!;
  const weekAgoTime = latest.date.getTime() - 7 * DAY_MS;
  const compared = [...series].reverse().find((p) => p.date.getTime() <= weekAgoTime + 1);
  if (!compared) return undefined;
  const days = (latest.date.getTime() - compared.date.getTime()) / DAY_MS;
  const kgPerWeek = ((latest.trend - compared.trend) / days) * 7;
  const recent = weighIns.filter((w) => new Date(w.at).getTime() > latest.date.getTime() - 14 * DAY_MS);
  return {
    kgPerWeek,
    pctPerWeek: (kgPerWeek / compared.trend) * 100,
    latestTrend: latest.trend,
    comparedTrend: compared.trend,
    weighInsUsed: recent.length,
  };
}

/**
 * Trend weight on a given day (for labelling photos), or undefined when no
 * weigh-in falls within `maxGapDays` of it. Uses the trend so one salty
 * dinner does not skew the label.
 */
export function trendWeightOn(weighIns: WeighInLike[], date: Date, windowDays = 7, maxGapDays = 3): number | undefined {
  const day = startOfDay(date).getTime();
  const near = weighIns.some((w) => Math.abs(startOfDay(new Date(w.at)).getTime() - day) <= maxGapDays * DAY_MS);
  if (!near) return undefined;
  const series = trendSeries(weighIns, windowDays, addDays(startOfDay(date), maxGapDays));
  const exact = series.find((p) => p.date.getTime() === day);
  if (exact) return exact.trend;
  // Photo taken before the first weigh-in: use the closest point after it.
  return series.find((p) => p.date.getTime() > day)?.trend;
}
