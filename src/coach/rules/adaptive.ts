import { trendSeries, type WeighInLike } from '../../domain/bodyweight';
import { addDays, daysBetween, startOfDay } from '../../lib/dates';
import { dayKey, formatDate, formatNumber, formatSigned, formatThousands } from '../../lib/format';
import type { CoachConfig } from '../config';
import type { Recommendation } from '../types';

export interface AdaptiveInput {
  now: Date;
  /** Food entries covering at least the last `minDays` days. */
  entries: readonly { at: string; kcal: number }[];
  weighIns: readonly WeighInLike[];
  /** Current base daily calorie target (before training/rest day carb shifts). */
  currentKcal: number;
  weightKg: number;
  /** When the target was last changed, if ever. */
  lastChangeAt?: string;
}

export interface TdeeEstimate {
  days: number;
  loggedDays: number;
  avgIntake: number;
  trendStart: number;
  trendEnd: number;
  deltaKg: number;
  tdee: number;
  weighIns: number;
}

/**
 * Real TDEE from the last `days` complete days: average intake minus the
 * energy stored (or released) by the trend-weight change (~7,700 kcal/kg).
 */
export function estimateTdee(input: AdaptiveInput, config: CoachConfig): TdeeEstimate | undefined {
  const a = config.adaptive;
  const end = startOfDay(input.now); // today is incomplete, so stop at yesterday
  const start = addDays(end, -a.minDays);
  const byDay = new Map<string, number>();
  for (const e of input.entries) {
    const d = new Date(e.at);
    if (d < start || d >= end) continue;
    const k = dayKey(d);
    byDay.set(k, (byDay.get(k) ?? 0) + e.kcal);
  }
  const logged = [...byDay.values()].filter((k) => k >= a.minLoggedDayKcal);
  const series = trendSeries([...input.weighIns], config.body.trendWindowDays, addDays(end, -1));
  const last = series.at(-1);
  const startKey = dayKey(addDays(start, -1));
  const first = series.find((p) => p.day === startKey);
  if (!last || !first || logged.length === 0) return undefined;
  const days = daysBetween(first.date, last.date);
  if (days <= 0) return undefined;
  const avgIntake = logged.reduce((s, k) => s + k, 0) / logged.length;
  const deltaKg = last.trend - first.trend;
  return {
    days,
    loggedDays: logged.length,
    avgIntake,
    trendStart: first.trend,
    trendEnd: last.trend,
    deltaKg,
    tdee: avgIntake - (deltaKg * a.kcalPerKg) / days,
    weighIns: input.weighIns.filter((w) => new Date(w.at) >= start && new Date(w.at) < end).length,
  };
}

function weeksText(days: number): string {
  const w = days / 7;
  return Number.isInteger(w) ? `${w} week${w === 1 ? '' : 's'}` : `${days} days`;
}

/**
 * SPEC 5d: after 14+ days of data, compare the trend-weight change with the
 * target rate (default +0.25 %/week) and nudge the daily target ±100–150 kcal
 * when it is outside the band. Example: "Trend +0.6 kg in 2 weeks (target
 * +0.36 kg). Daily target lowered from 3,100 to 3,000 kcal."
 */
export function adaptiveCaloriesRule(input: AdaptiveInput, config: CoachConfig): Recommendation | null {
  const a = config.adaptive;
  const est = estimateTdee(input, config);
  const base = { id: 'adaptive-calories', category: 'nutrition' as const };

  if (!est || est.loggedDays < a.minLoggedDays) {
    return {
      ...base,
      priority: 6,
      confidence: 'low',
      title: 'Calorie target: still learning',
      message: `The coach needs ${a.minDays} days of food and weight data to check your calorie target. ${est ? `${est.loggedDays} of ${a.minDays} days logged so far.` : 'Keep logging food and weighing in each morning.'}`,
      because: [`At least ${a.minLoggedDays} logged days and daily weigh-ins over ${a.minDays} days`],
    };
  }

  if (input.lastChangeAt) {
    const since = daysBetween(new Date(input.lastChangeAt), input.now);
    if (since < a.cooldownDays) return null;
  }

  const w = input.weightKg;
  const targetPct = config.body.targetGainPctPerWeek;
  const targetDelta = (w * targetPct * est.days) / 7 / 100;
  const ratePct = ((est.deltaKg / est.days) * 7 * 100) / w;
  const diff = ratePct - targetPct;
  const confidence = est.loggedDays >= a.minDays - 1 && est.weighIns >= a.minDays - 4 ? 'high' : 'medium';
  const trendText = `Trend ${formatSigned(est.deltaKg, 2, ' kg')} in ${weeksText(est.days)} (target ${formatSigned(targetDelta, 2, ' kg')})`;
  const because = [
    `Trend weight ${formatNumber(est.trendStart, 2)} → ${formatNumber(est.trendEnd, 2)} kg over ${est.days} days (${formatSigned(ratePct, 2)} %/week)`,
    `Target ${formatSigned(targetPct, 2)} %/week, no change within ±${a.tolerancePctPerWeek} %`,
    `Average intake ${formatThousands(est.avgIntake)} kcal over ${est.loggedDays} logged days`,
    `Estimated TDEE ≈ ${formatThousands(est.tdee)} kcal (intake − ${formatThousands(a.kcalPerKg)} kcal per kg gained ÷ days)`,
  ];
  const current = formatThousands(input.currentKcal);

  if (Math.abs(diff) <= a.tolerancePctPerWeek) {
    return {
      ...base,
      priority: 5,
      confidence,
      title: 'Calories on target',
      message: `${trendText}. Keep the daily target at ${current} kcal.`,
      because,
    };
  }

  const direction = diff > 0 ? -1 : 1;
  const intakeGap = est.avgIntake - input.currentKcal;
  if ((direction > 0 && intakeGap < -a.adherenceKcal) || (direction < 0 && intakeGap > a.adherenceKcal)) {
    return {
      ...base,
      priority: 3,
      confidence,
      title: direction > 0 ? 'Eat to your target first' : 'Stick to your target first',
      message: `${trendText}, but intake averaged ${formatThousands(est.avgIntake)} vs your ${current} kcal target. Hit the target for a week before ${direction > 0 ? 'raising' : 'lowering'} it.`,
      because,
    };
  }

  const step = Math.abs(diff) > 2 * a.tolerancePctPerWeek ? a.largeStepKcal : a.smallStepKcal;
  const next = input.currentKcal + direction * step;
  return {
    ...base,
    priority: 2,
    confidence,
    title: `${direction > 0 ? 'Raise' : 'Lower'} calories to ${formatThousands(next)} kcal`,
    message: `${trendText}. ${direction > 0 ? 'Raise' : 'Lower'} the daily target from ${current} to ${formatThousands(next)} kcal.`,
    because: [
      ...because,
      `${direction > 0 ? 'Below' : 'Above'} the target band, so ${direction > 0 ? '+' : '−'}${step} kcal (bigger step when more than ${2 * a.tolerancePctPerWeek} %/week off)`,
      `Next check after ${formatDate(addDays(input.now, a.cooldownDays))}`,
    ],
    action: { kind: 'set-calorie-target', fromKcal: input.currentKcal, kcal: next, maintenanceKcal: Math.round(est.tdee) },
  };
}
