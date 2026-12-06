import { summariseHistory, type ExerciseSession } from './strength';

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

export type ProjectionConfidence = 'low' | 'medium' | 'high';

export interface ProjectionSettings {
  liftWindowWeeks: number;
  horizonWeeks: number;
  minLiftSessions: number;
  minLiftSpanDays: number;
  flatKgPerWeek: number;
  rateUncertainty: number;
  newPrDays: number;
  prCompareDays: number;
}

/* ---------- Bodyweight goal ---------- */

export type GoalProjection =
  | { status: 'reached'; remainingKg: number }
  | { status: 'flat'; remainingKg: number }
  | { status: 'away'; remainingKg: number; kgPerWeek: number }
  | { status: 'on-track'; remainingKg: number; kgPerWeek: number; weeks: number; date: Date; earliest: Date; latest: Date };

/**
 * When the trend weight reaches the goal at the current weekly rate. Works for
 * gaining or losing. The range assumes the rate could be ± `rateUncertainty`.
 */
export function projectGoal(
  params: { currentKg: number; goalKg: number; kgPerWeek: number; now: Date },
  settings: Pick<ProjectionSettings, 'flatKgPerWeek' | 'rateUncertainty'>,
): GoalProjection {
  const remainingKg = params.goalKg - params.currentKg;
  if (Math.abs(remainingKg) < 0.05) return { status: 'reached', remainingKg: 0 };
  const rate = params.kgPerWeek;
  if (Math.abs(rate) < settings.flatKgPerWeek) return { status: 'flat', remainingKg };
  if (Math.sign(rate) !== Math.sign(remainingKg)) return { status: 'away', remainingKg, kgPerWeek: rate };
  const weeks = remainingKg / rate;
  const u = Math.min(0.9, Math.max(0, settings.rateUncertainty));
  const at = (w: number): Date => new Date(params.now.getTime() + w * WEEK_MS);
  return { status: 'on-track', remainingKg, kgPerWeek: rate, weeks, date: at(weeks), earliest: at(weeks / (1 + u)), latest: at(weeks / (1 - u)) };
}

/* ---------- Lift trends ---------- */

export interface LiftPoint {
  at: Date;
  e1rm: number;
}

export interface LiftTrend {
  /** Latest session's estimated 1RM. */
  current: number;
  kgPerWeek: number;
  /** Fitted e1RM `horizonWeeks` from now. */
  projected: number;
  horizonWeeks: number;
  sessions: number;
  confidence: ProjectionConfidence;
  /** Next round number above current, if the trend reaches it within the horizon. */
  milestone?: { kg: number; date: Date };
}

/** Least-squares slope (per ms) and intercept. */
function fit(points: readonly LiftPoint[]): { slope: number; at: (t: number) => number } {
  const n = points.length;
  const xs = points.map((p) => p.at.getTime());
  const ys = points.map((p) => p.e1rm);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  return { slope, at: (t) => my + slope * (t - mx) };
}

function milestoneStep(kg: number): number {
  return kg >= 40 ? 5 : 2.5;
}

/**
 * Straight-line trend of estimated 1RM over the last `liftWindowWeeks`,
 * projected `horizonWeeks` ahead. Undefined when there is too little data.
 */
export function liftTrend(points: readonly LiftPoint[], now: Date, settings: ProjectionSettings): LiftTrend | undefined {
  const from = now.getTime() - settings.liftWindowWeeks * WEEK_MS;
  const recent = points.filter((p) => p.e1rm > 0 && p.at.getTime() >= from && p.at.getTime() <= now.getTime()).sort((a, b) => a.at.getTime() - b.at.getTime());
  if (recent.length < settings.minLiftSessions) return undefined;
  const spanDays = (recent.at(-1)!.at.getTime() - recent[0]!.at.getTime()) / DAY_MS;
  if (spanDays < settings.minLiftSpanDays) return undefined;

  const line = fit(recent);
  const kgPerWeek = line.slope * WEEK_MS;
  const current = recent.at(-1)!.e1rm;
  const horizonMs = settings.horizonWeeks * WEEK_MS;
  const projected = line.at(now.getTime() + horizonMs);
  const confidence: ProjectionConfidence = recent.length >= 8 && spanDays >= 42 ? 'high' : recent.length >= 5 ? 'medium' : 'low';

  let milestone: LiftTrend['milestone'];
  if (kgPerWeek > 0) {
    const base = Math.max(current, line.at(now.getTime()));
    const step = milestoneStep(base);
    let kg = Math.floor(base / step) * step + step;
    // A milestone due within the week is as good as reached: look one step further.
    while ((kg - line.at(now.getTime())) / line.slope < WEEK_MS) kg += step;
    const ms = (kg - line.at(now.getTime())) / line.slope;
    if (ms <= horizonMs) milestone = { kg, date: new Date(now.getTime() + ms) };
  }

  return { current, kgPerWeek, projected, horizonWeeks: settings.horizonWeeks, sessions: recent.length, confidence, ...(milestone && { milestone }) };
}

/** One point per session: the session's best estimated 1RM. */
export function liftPoints(history: ExerciseSession[], bodyweightKg?: number): LiftPoint[] {
  return summariseHistory(history, bodyweightKg)
    .filter((s) => s.e1rm > 0)
    .map((s) => ({ at: new Date(s.at), e1rm: s.e1rm }));
}

/* ---------- PR table ---------- */

export interface PrRow {
  exerciseId: string;
  /** All-time best estimated 1RM and when it was set. */
  bestE1rm: number;
  bestAt: Date;
  /** Change in all-time best over the last `prCompareDays`. 0 when unchanged. */
  change: number;
  isNew: boolean;
}

/** All-time best e1RM per exercise, newest PRs first. */
export function prTable(histories: ReadonlyMap<string, LiftPoint[]>, now: Date, settings: Pick<ProjectionSettings, 'newPrDays' | 'prCompareDays'>): PrRow[] {
  const compareAt = now.getTime() - settings.prCompareDays * DAY_MS;
  const newFrom = now.getTime() - settings.newPrDays * DAY_MS;
  const rows: PrRow[] = [];
  for (const [exerciseId, points] of histories) {
    const sorted = points.filter((p) => p.e1rm > 0 && p.at.getTime() <= now.getTime()).sort((a, b) => a.at.getTime() - b.at.getTime());
    if (sorted.length === 0) continue;
    let best = sorted[0]!;
    let bestBefore = 0;
    for (const p of sorted) {
      if (p.e1rm > best.e1rm) best = p;
      if (p.at.getTime() <= compareAt) bestBefore = Math.max(bestBefore, p.e1rm);
    }
    const isNew = best.at.getTime() >= newFrom && sorted.length > 1 && sorted.some((p) => p.at.getTime() < best.at.getTime());
    rows.push({ exerciseId, bestE1rm: best.e1rm, bestAt: best.at, change: bestBefore > 0 ? best.e1rm - bestBefore : 0, isNew });
  }
  return rows.sort((a, b) => b.bestAt.getTime() - a.bestAt.getTime());
}
