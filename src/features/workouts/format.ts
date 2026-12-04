import { describeLoad, type Load } from '../../domain/parser';
import type { SetLike } from '../../domain/strength';

export function setText(s: { reps: number; load: Load }): string {
  return `${describeLoad(s.load)} × ${s.reps}`;
}

/** "26 kg × 8, 7" when the load is shared, otherwise one entry per set. */
export function setsText(sets: SetLike[]): string {
  if (sets.length === 0) return '';
  const first = describeLoad(sets[0]!.load);
  if (sets.every((s) => describeLoad(s.load) === first)) return `${first} × ${sets.map((s) => s.reps).join(', ')}`;
  return sets.map(setText).join(', ');
}

export function effortText(s: { rir?: number; rpe?: number }): string {
  return [s.rir !== undefined ? `RIR ${s.rir}` : '', s.rpe !== undefined ? `RPE ${s.rpe}` : ''].filter(Boolean).join(' · ');
}
