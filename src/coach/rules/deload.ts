import { bestE1RM, volumeLoad, type ExerciseSession } from '../../domain/strength';
import { addDays, daysBetween, parseDayKey, startOfDay } from '../../lib/dates';
import { formatDate, formatNumber } from '../../lib/format';
import type { CoachConfig } from '../config';
import type { Confidence, Recommendation } from '../types';

export type LiftStatus = 'up' | 'flat' | 'down';

export interface LiftTrend {
  id: string;
  name: string;
  status: LiftStatus;
  /** % change in best e1RM, recent window vs baseline. */
  e1rmChangePct: number;
  /** % change in best session volume, recent window vs baseline. */
  volumeChangePct: number;
}

export interface DeloadPeriodLike {
  start: string; // yyyy-mm-dd
  end: string; // yyyy-mm-dd, inclusive
}

export interface DeloadInput {
  now: Date;
  lifts: readonly { id: string; name: string; history: readonly ExerciseSession[] }[];
  bodyweightKg?: number;
  /** Recent check-ins (any order) for supporting fatigue signs. */
  checkIns: readonly { day: string; sleepHours?: number; energy?: number }[];
  deloads: readonly DeloadPeriodLike[];
}

const pct = (a: number, b: number): number => (b > 0 ? ((a - b) / b) * 100 : 0);

/**
 * Each lift's best session in the last `recentDays` against its best in the
 * `baselineDays` before. Up when e1RM or session volume beats the baseline by
 * more than `progressPct`; down when e1RM fell by more than `dropPct` and
 * volume did not rise; otherwise flat. Lifts missing from either window are
 * left out.
 */
export function liftTrends(input: Pick<DeloadInput, 'now' | 'lifts' | 'bodyweightKg'>, config: CoachConfig): LiftTrend[] {
  const d = config.deload;
  const end = input.now.getTime();
  const recentFrom = addDays(startOfDay(input.now), -(d.recentDays - 1)).getTime();
  const baseFrom = addDays(new Date(recentFrom), -d.baselineDays).getTime();
  const out: LiftTrend[] = [];
  for (const lift of input.lifts) {
    const recent: ExerciseSession[] = [];
    const base: ExerciseSession[] = [];
    for (const h of lift.history) {
      const t = new Date(h.at).getTime();
      if (t >= recentFrom && t <= end) recent.push(h);
      else if (t >= baseFrom && t < recentFrom) base.push(h);
    }
    const best = (xs: ExerciseSession[], f: (s: ExerciseSession) => number): number => Math.max(0, ...xs.map(f));
    const e1 = (s: ExerciseSession): number => bestE1RM(s.sets, input.bodyweightKg);
    const vol = (s: ExerciseSession): number => volumeLoad(s.sets, input.bodyweightKg);
    const baseE = best(base, e1);
    const recentE = best(recent, e1);
    if (baseE <= 0 || recentE <= 0) continue;
    const e1rmChangePct = pct(recentE, baseE);
    const volumeChangePct = pct(best(recent, vol), best(base, vol));
    const status: LiftStatus =
      e1rmChangePct > d.progressPct || volumeChangePct > d.progressPct ? 'up' : e1rmChangePct < -d.dropPct ? 'down' : 'flat';
    out.push({ id: lift.id, name: lift.name, status, e1rmChangePct, volumeChangePct });
  }
  return out;
}

/** The deload covering `now`, if any. */
export function activeDeload(deloads: readonly DeloadPeriodLike[], now: Date): DeloadPeriodLike | undefined {
  const today = startOfDay(now).getTime();
  return deloads.find((p) => {
    const s = parseDayKey(p.start);
    const e = parseDayKey(p.end);
    return !!s && !!e && s.getTime() <= today && today <= e.getTime();
  });
}

/** The most recent deload that has started by `now`. */
export function lastDeload(deloads: readonly DeloadPeriodLike[], now: Date): DeloadPeriodLike | undefined {
  return [...deloads]
    .filter((p) => (parseDayKey(p.start)?.getTime() ?? Infinity) <= now.getTime())
    .sort((a, b) => a.start.localeCompare(b.start))
    .at(-1);
}

const listChanges = (xs: LiftTrend[]): string =>
  xs
    .slice(0, 4)
    .map((x) => `${x.name} ${x.e1rmChangePct >= 0 ? '+' : '−'}${formatNumber(Math.abs(x.e1rmChangePct), 1)}%`)
    .join(', ') + (xs.length > 4 ? ` and ${xs.length - 4} more` : '');

/**
 * Deload detection: most lifts flat or down for two weeks (against the four
 * weeks before) suggests accumulated fatigue, so suggest a lighter week.
 * Poor sleep or low energy, if logged, add weight to the call. While a deload
 * is running, says so instead.
 */
export function deloadRule(input: DeloadInput, config: CoachConfig): Recommendation | null {
  const d = config.deload;
  const active = activeDeload(input.deloads, input.now);
  if (active) {
    const end = parseDayKey(active.end)!;
    const left = daysBetween(input.now, end) + 1;
    return {
      id: 'deload:active',
      category: 'recovery',
      priority: 3,
      confidence: 'high',
      title: 'Deload week',
      message: `Deload until ${formatDate(end)} (${left} day${left === 1 ? '' : 's'} left). Session targets are about ${d.loadPct}% of your usual weights with ${d.setReduction} set${d.setReduction === 1 ? '' : 's'} fewer. Stop 3 reps short of failure.`,
      because: [`Deload started ${formatDate(parseDayKey(active.start)!)}`, `Deload settings: ${d.loadPct}% load, −${d.setReduction} set, ${d.lengthDays} days`],
    };
  }

  const last = lastDeload(input.deloads, input.now);
  if (last) {
    const weeksSince = daysBetween(parseDayKey(last.end)!, input.now) / 7;
    if (weeksSince < d.cooldownWeeks) return null;
  }

  const trends = liftTrends(input, config);
  if (trends.length < d.minLifts) return null;
  const down = trends.filter((t) => t.status === 'down');
  const flat = trends.filter((t) => t.status === 'flat');
  const stalled = down.length + flat.length;
  if (stalled / trends.length < d.stalledShare) return null;

  const today = startOfDay(input.now);
  const week = input.checkIns.filter((c) => {
    const day = parseDayKey(c.day);
    return !!day && daysBetween(day, today) >= 0 && daysBetween(day, today) < 7;
  });
  const avg = (xs: number[]): number | undefined => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);
  const sleep = avg(week.flatMap((c) => (c.sleepHours !== undefined ? [c.sleepHours] : [])));
  const energy = avg(week.flatMap((c) => (c.energy !== undefined ? [c.energy] : [])));
  const poorSleep = sleep !== undefined && sleep < config.recovery.poorSleepHours;
  const lowEnergy = energy !== undefined && energy <= 2.5;

  const confidence: Confidence =
    trends.length < d.minLifts + 2 ? 'low' : down.length >= 2 || poorSleep || lowEnergy ? 'high' : 'medium';
  const weeks = Math.round(d.recentDays / 7);
  const because = [
    `${stalled} of ${trends.length} lifts flat or down: best of the last ${d.recentDays} days vs the ${d.baselineDays} days before`,
    ...(down.length ? [`Down: ${listChanges(down)}`] : []),
    ...(flat.length ? [`Flat: ${listChanges(flat)}`] : []),
    ...(sleep !== undefined ? [`Average sleep ${formatNumber(sleep, 1)} h over the last 7 days${poorSleep ? ` (under ${config.recovery.poorSleepHours} h)` : ''}`] : []),
    ...(energy !== undefined ? [`Average energy ${formatNumber(energy, 1)}/5${lowEnergy ? ' (low)' : ''}`] : []),
    last ? `Last deload ended ${formatDate(parseDayKey(last.end)!)}` : 'No deload logged yet',
  ];
  return {
    id: 'deload:suggest',
    category: 'recovery',
    priority: 2,
    confidence,
    title: 'Time for a deload week',
    message: `${stalled} of ${trends.length} lifts have stalled or dropped for ${weeks} weeks. Take a ${d.lengthDays}-day deload: about ${d.loadPct}% of your working weights, ${d.setReduction} set${d.setReduction === 1 ? '' : 's'} fewer per exercise, then build back up.`,
    because,
    action: { kind: 'start-deload', days: d.lengthDays },
  };
}
