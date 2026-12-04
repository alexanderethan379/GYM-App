import { trendSeries, type WeighInLike } from '../../domain/bodyweight';
import { daysBetween } from '../../lib/dates';
import { formatDate, formatNumber, formatSigned } from '../../lib/format';
import type { CoachConfig } from '../config';
import type { Recommendation } from '../types';

export interface MeasurementLike {
  at: string;
  waistCm?: number;
}

/** Trend weight on (or just before) a date, falling back to the nearest weigh-in after it. */
function trendAt(weighIns: readonly WeighInLike[], date: Date, windowDays: number): number | undefined {
  const series = trendSeries([...weighIns], windowDays);
  const t = date.getTime();
  const before = [...series].reverse().find((p) => p.date.getTime() <= t);
  return (before ?? series[0])?.trend;
}

/**
 * SPEC 4: "waist rising faster than weight = too much fat gain". Compares the
 * latest waist measurement with the most recent one at least
 * `minDaysBetween` days older, as a percentage change against the trend
 * weight over the same dates.
 */
export function waistRule(
  measurements: readonly MeasurementLike[],
  weighIns: readonly WeighInLike[],
  config: CoachConfig,
): Recommendation | null {
  const m = config.measurements;
  const withWaist = measurements.filter((x) => x.waistCm !== undefined && x.waistCm > 0).sort((a, b) => a.at.localeCompare(b.at));
  const latest = withWaist.at(-1);
  if (!latest) return null;
  const latestDate = new Date(latest.at);
  const earlier = [...withWaist].reverse().find((x) => daysBetween(new Date(x.at), latestDate) >= m.minDaysBetween);
  if (!earlier) return null;
  const earlierDate = new Date(earlier.at);
  const w0 = trendAt(weighIns, earlierDate, config.body.trendWindowDays);
  const w1 = trendAt(weighIns, latestDate, config.body.trendWindowDays);
  if (w0 === undefined || w1 === undefined) return null;

  const waistDelta = latest.waistCm! - earlier.waistCm!;
  if (waistDelta < m.minWaistChangeCm) return null;
  const waistPct = (waistDelta / earlier.waistCm!) * 100;
  const weightDelta = w1 - w0;
  const weightPct = (weightDelta / w0) * 100;
  if (waistPct <= weightPct) return null;

  const days = daysBetween(earlierDate, latestDate);
  const measurementsUsed = withWaist.filter((x) => new Date(x.at) >= earlierDate).length;
  return {
    id: 'waist-vs-weight',
    category: 'body',
    priority: 2,
    confidence: measurementsUsed >= 3 ? 'medium' : 'low',
    title: 'Waist rising faster than weight',
    message: `Waist ${formatSigned(waistDelta, 1, ' cm')} (${formatSigned(waistPct, 1, '%')}) vs weight ${formatSigned(weightDelta, 2, ' kg')} (${formatSigned(weightPct, 1, '%')}) since ${formatDate(earlierDate)}. That points to more fat than muscle. Check the tape position first, then consider a smaller surplus (about 100–150 kcal less).`,
    because: [
      `Waist ${formatNumber(earlier.waistCm!, 1)} cm on ${formatDate(earlierDate)} → ${formatNumber(latest.waistCm!, 1)} cm on ${formatDate(latestDate)} (${days} days)`,
      `Trend weight ${formatNumber(w0, 2)} → ${formatNumber(w1, 2)} kg over the same dates`,
      `Waist changes under ${m.minWaistChangeCm} cm are treated as tape noise`,
      ...(measurementsUsed < 3 ? ['Only two waist measurements, so this is a first signal'] : []),
    ],
  };
}
