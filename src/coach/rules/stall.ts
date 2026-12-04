import { summariseHistory, type ExerciseSession } from '../../domain/strength';
import { formatNumber } from '../../lib/format';
import type { CoachConfig } from '../config';
import type { Recommendation } from '../types';

export interface StallInput {
  exerciseId: string;
  exerciseName: string;
  repMin: number;
  repMax: number;
  history: ExerciseSession[];
  bodyweightKg?: number;
}

/**
 * Flags an exercise when the last N sessions (default 3) all failed to beat
 * both the best estimated 1RM and the best volume from before them, and
 * suggests the most fitting fix.
 */
export function stallRule(input: StallInput, config: CoachConfig): Recommendation | null {
  const n = config.training.stallSessions;
  const summaries = summariseHistory(input.history, input.bodyweightKg).filter((s) => s.workingSetCount > 0);
  if (summaries.length < n + 1) return null;

  const recent = summaries.slice(-n);
  const before = summaries.slice(0, -n);
  const bestBefore = Math.max(...before.map((s) => s.e1rm));
  const bestRecent = Math.max(...recent.map((s) => s.e1rm));
  if (bestRecent > bestBefore) return null;
  // Double progression adds reps to the weaker sets first, which doesn't move
  // e1RM; more total work at the same weights still counts as progress.
  const bestVolumeBefore = Math.max(...before.map((s) => s.volume));
  if (Math.max(...recent.map((s) => s.volume)) > bestVolumeBefore) return null;

  const first = recent[0]!.e1rm;
  const last = recent[recent.length - 1]!.e1rm;
  const declining = last < first * 0.97;
  const fix = declining
    ? `Take a deload: one week at about 90% of the weight with 1–2 fewer sets, then build back up.`
    : `Try a new rep range (e.g. ${input.repMax}–${input.repMax + 4}) for 3–4 weeks, or add one set. If you also feel run down, deload for a week.`;

  return {
    id: `stall:${input.exerciseId}`,
    category: 'training',
    priority: 2,
    confidence: summaries.length >= n + 3 ? 'high' : 'medium',
    title: `${input.exerciseName}: stalled`,
    message: `${input.exerciseName} has not progressed in ${n} sessions. ${fix}`,
    because: [
      `Best e1RM before: ${formatNumber(bestBefore)} kg`,
      `Last ${n} sessions: ${recent.map((s) => formatNumber(s.e1rm)).join(', ')} kg e1RM`,
      declining ? 'Estimated 1RM is trending down' : 'Estimated 1RM is flat',
      `No volume record either (best ${formatNumber(bestVolumeBefore, 0)} kg lifted in a session)`,
    ],
  };
}
