import { dailyAverages, weeklyRate, type WeighInLike } from '../../domain/bodyweight';
import { daysBetween } from '../../lib/dates';
import { formatDate, formatNumber, formatSigned, formatThousands } from '../../lib/format';
import type { CoachConfig } from '../config';
import type { Recommendation } from '../types';

/**
 * SPEC 5g: flag a sudden, unexplained jump between the latest weigh-in and
 * the one before it (within 3 days), so the data can be checked.
 */
export function weightJumpRule(weighIns: readonly WeighInLike[], now: Date, config: CoachConfig): Recommendation | null {
  const days = dailyAverages([...weighIns]);
  const last = days.at(-1);
  const prev = days.at(-2);
  if (!last || !prev) return null;
  if (daysBetween(last.date, now) > 2 || daysBetween(prev.date, last.date) > 3) return null;
  const diff = last.kg - prev.kg;
  if (Math.abs(diff) < config.body.suddenJumpKg) return null;
  const gap = daysBetween(prev.date, last.date);
  return {
    id: 'weight-jump',
    category: 'body',
    priority: 1,
    confidence: 'medium',
    title: 'Check this weigh-in',
    message: `${formatNumber(prev.kg, 1)} → ${formatNumber(last.kg, 1)} kg ${gap === 1 ? 'overnight' : `in ${gap} days`} (${formatSigned(diff, 1, ' kg')}). Check it was a morning weigh-in on the same scale. Salty food, a big late meal or a hard leg day can explain it, and one reading barely moves the trend.`,
    because: [
      `${formatDate(prev.date)}: ${formatNumber(prev.kg, 1)} kg`,
      `${formatDate(last.date)}: ${formatNumber(last.kg, 1)} kg`,
      `Changes over ${config.body.suddenJumpKg} kg are flagged`,
    ],
    action: { kind: 'check-weigh-ins' },
  };
}

/** SPEC 5g: never plan for loss above 1 %/week; flag it if the trend is already falling that fast. */
export function rapidLossRule(weighIns: readonly WeighInLike[], now: Date, config: CoachConfig): Recommendation | null {
  const rate = weeklyRate([...weighIns], config.body.trendWindowDays, now);
  if (!rate || rate.pctPerWeek > -config.guardrails.maxLossPctPerWeek) return null;
  return {
    id: 'rapid-loss',
    category: 'body',
    priority: 1,
    confidence: rate.weighInsUsed >= config.body.minWeighInsForRate ? 'high' : 'medium',
    title: 'Losing weight fast',
    message: `Trend weight is falling ${formatNumber(Math.abs(rate.kgPerWeek), 2)} kg a week (${formatNumber(Math.abs(rate.pctPerWeek), 2)} %), faster than ${config.guardrails.maxLossPctPerWeek} % a week. For a lean bulk, eat more, and if you feel unwell or can't explain it, speak to a GP.`,
    because: [
      `Trend ${formatNumber(rate.comparedTrend, 2)} → ${formatNumber(rate.latestTrend, 2)} kg over 7 days`,
      `Loss above ${config.guardrails.maxLossPctPerWeek} % bodyweight a week is flagged`,
    ],
  };
}

/** Steps vs the daily target, from the last 7 days of check-ins. */
export function stepsRule(
  checkIns: readonly { day: string; steps?: number }[],
  target: number,
  config: CoachConfig,
): Recommendation | null {
  const logged = checkIns.filter((c) => c.steps !== undefined && c.steps > 0);
  if (logged.length < config.recovery.minStepDays || target <= 0) return null;
  const avg = logged.reduce((s, c) => s + c.steps!, 0) / logged.length;
  if (avg >= target * 0.9) return null;
  return {
    id: 'steps',
    category: 'recovery',
    priority: 4,
    confidence: logged.length >= 5 ? 'high' : 'medium',
    title: 'Steps under target',
    message: `Steps are averaging ${formatThousands(avg)} a day vs your ${formatThousands(target)} target. A 20-minute walk adds about 2,000. Your calorie target assumes you hit it.`,
    because: [`${logged.length} days logged in the last week, average ${formatThousands(avg)}`, `Target ${formatThousands(target)} a day`],
  };
}
