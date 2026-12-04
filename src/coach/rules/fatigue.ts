import { externalKg, workingSets, type SetLike } from '../../domain/strength';
import { formatNumber } from '../../lib/format';
import type { CoachConfig } from '../config';
import type { Recommendation } from '../types';

export interface ExerciseComparison {
  name: string;
  /** Working sets from the latest session. */
  sets: SetLike[];
  /** Working sets from the session before it. */
  previous: SetLike[];
}

export interface FatigueInput {
  /** The most recent finished session, exercise by exercise. */
  exercises: readonly ExerciseComparison[];
  dayName: string;
  /** Last night's sleep, if logged. */
  sleepHours?: number;
}

/**
 * Reps dropped when the top weight went down, or stayed the same with fewer
 * total reps across the sets both sessions share.
 */
export function repsDropped(current: SetLike[], previous: SetLike[]): boolean {
  const cur = workingSets(current);
  const prev = workingSets(previous);
  if (cur.length === 0 || prev.length === 0) return false;
  const curTop = Math.max(...cur.map((s) => externalKg(s.load)));
  const prevTop = Math.max(...prev.map((s) => externalKg(s.load)));
  if (curTop > prevTop) return false;
  if (curTop < prevTop) return true;
  const a = cur.filter((s) => externalKg(s.load) === curTop);
  const b = prev.filter((s) => externalKg(s.load) === prevTop);
  const n = Math.min(a.length, b.length);
  const sum = (xs: SetLike[]): number => xs.slice(0, n).reduce((t, s) => t + s.reps, 0);
  return sum(a) < sum(b);
}

/**
 * SPEC 5f: reps dropping on 2+ exercises vs last time, plus poor sleep if
 * logged, suggests a lighter session.
 */
export function fatigueRule(input: FatigueInput, config: CoachConfig): Recommendation | null {
  const r = config.recovery;
  const dropped = input.exercises.filter((e) => repsDropped(e.sets, e.previous)).map((e) => e.name);
  if (dropped.length < r.repDropExercises) return null;
  const poorSleep = input.sleepHours !== undefined && input.sleepHours < r.poorSleepHours;
  const sleepText =
    input.sleepHours === undefined
      ? 'Sleep not logged last night'
      : `Slept ${formatNumber(input.sleepHours, 1)} h last night${poorSleep ? ` (under ${r.poorSleepHours} h)` : ''}`;
  const because = [`Reps dropped vs the previous session on: ${dropped.join(', ')} (${input.dayName})`, sleepText];
  const lighter = 'Take a lighter session today: same weights, one set fewer per exercise, and stop 2–3 reps short of failure.';

  if (poorSleep) {
    return {
      id: 'fatigue',
      category: 'recovery',
      priority: 1,
      confidence: 'high',
      title: 'Signs of fatigue',
      message: `Reps dropped on ${dropped.length} exercises last session and you slept ${formatNumber(input.sleepHours!, 1)} h. ${lighter}`,
      nextAction: 'Lighter session today',
      because,
    };
  }
  return {
    id: 'fatigue',
    category: 'recovery',
    priority: input.sleepHours === undefined ? 2 : 3,
    confidence: 'medium',
    title: 'Reps dropped last session',
    message:
      input.sleepHours === undefined
        ? `Reps dropped on ${dropped.length} exercises last session. If you slept badly or feel flat, ${lighter.charAt(0).toLowerCase()}${lighter.slice(1)} Log sleep to sharpen this.`
        : `Reps dropped on ${dropped.length} exercises last session, though sleep was fine. Check food and stress; if it happens again, take a lighter session.`,
    because,
  };
}
