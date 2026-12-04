import { externalKg, workingSets, type ExerciseSession } from '../../domain/strength';
import { formatNumber } from '../../lib/format';
import type { Recommendation } from '../types';

export interface ProgressionInput {
  exerciseId: string;
  exerciseName: string;
  repMin: number;
  repMax: number;
  plannedSets: number;
  /** Load jump when the top of the rep range is hit (e.g. 2.5 barbell, 2 dumbbell). */
  incrementKg: number;
  /** The most recent session for this exercise. */
  last: ExerciseSession | undefined;
}

const kg = (n: number): string => `${formatNumber(n, 2)} kg`;

function repsText(reps: number[]): string {
  return reps.every((r) => r === reps[0]) ? `${reps.length}×${reps[0]}` : reps.join(', ');
}

/**
 * Double progression: add reps within the range at a fixed weight; once every
 * planned set reaches the top of the range, add weight and drop back to the
 * bottom of the range.
 */
export function progressionRule(input: ProgressionInput): Recommendation | null {
  const { exerciseId, exerciseName, repMin, repMax, plannedSets, incrementKg, last } = input;
  if (!last) return null;
  const sets = workingSets(last.sets);
  if (sets.length === 0) return null;

  const topWeight = Math.max(...sets.map((s) => externalKg(s.load)));
  const atTop = sets.filter((s) => externalKg(s.load) === topWeight);
  const reps = atTop.map((s) => s.reps);
  const summary = `${repsText(reps)} @ ${kg(topWeight)}`;
  const base = { id: `progression:${exerciseId}`, category: 'training' as const, confidence: 'high' as const };

  if (atTop.length >= plannedSets && reps.every((r) => r >= repMax)) {
    const next = topWeight + incrementKg;
    return {
      ...base,
      priority: 2,
      title: `${exerciseName}: add weight`,
      message: `${exerciseName}: ${summary}, all reps hit. Try ${kg(next)} next session, aim ${plannedSets}×${repMin}+.`,
      because: [
        `Last session: ${summary}`,
        `Every set reached the top of the ${repMin}–${repMax} rep range`,
        `Increment for this exercise: +${kg(incrementKg)}`,
      ],
    };
  }

  if (reps.some((r) => r < repMin)) {
    const lower = Math.max(0, topWeight - incrementKg);
    return {
      ...base,
      priority: 3,
      title: `${exerciseName}: hold the weight`,
      message: `${exerciseName}: ${summary} fell below ${repMin} reps. Stay at ${kg(topWeight)} and aim for ${repMin}+ on every set. If it happens again, drop to ${kg(lower)}.`,
      because: [`Last session: ${summary}`, `Target range is ${repMin}–${repMax} reps`],
    };
  }

  const toGo = reps.map((r) => Math.min(r + 1, repMax));
  return {
    ...base,
    priority: 4,
    title: `${exerciseName}: add reps`,
    message: `${exerciseName}: stay at ${kg(topWeight)} and beat ${reps.join(', ')} (aim ${toGo.join(', ')}). Add weight once every set hits ${repMax}.`,
    because: [`Last session: ${summary}`, `Not every set has reached ${repMax} reps yet`],
  };
}
