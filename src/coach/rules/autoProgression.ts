import type { Load } from '../../domain/parser';
import { externalKg, workingSets, type ExerciseSession } from '../../domain/strength';
import { formatNumber } from '../../lib/format';
import type { CoachConfig } from '../config';

export type TargetKind = 'add-weight' | 'add-reps' | 'hold' | 'deload';

/** What to aim for on an exercise next session. */
export interface NextTarget {
  kind: TargetKind;
  load: Load;
  /** Target reps, one entry per planned set. */
  reps: number[];
  /** Change in the weight on the bar vs last session (kg, can be negative). */
  changeKg: number;
  /** Text the quick-entry box understands, e.g. "67.5kg x 5, 5". The parser still shows it for confirmation. */
  quickEntry: string;
  /** Compact label for chips and the glance screen, e.g. "2×5 @ 67.5 kg". */
  label: string;
  /** One-line reason, e.g. "Top of 5–9 hit on every set: add weight". */
  reason: string;
}

export interface NextTargetInput {
  repMin: number;
  repMax: number;
  plannedSets: number;
  /** Load jump for this equipment (e.g. 2.5 barbell, 2 dumbbell). */
  incrementKg: number;
  /** The most recent session for this exercise. */
  last: ExerciseSession | undefined;
  /** True during a deload week. */
  deload?: boolean;
}

const kgText = (n: number): string => formatNumber(n, 2);

function withExternal(load: Load, kg: number): Load {
  if (load.kind === 'kg') return { kind: 'kg', kg };
  if (kg <= 0) return { kind: 'bodyweight' };
  return { kind: 'bodyweight-plus', addedKg: kg };
}

function loadToken(load: Load): string {
  if (load.kind === 'kg') return `${kgText(load.kg)}kg`;
  if (load.kind === 'bodyweight') return 'bw';
  return `+${kgText(load.addedKg)}kg`;
}

function loadLabel(load: Load): string {
  if (load.kind === 'kg') return `${kgText(load.kg)} kg`;
  if (load.kind === 'bodyweight') return 'BW';
  return `BW+${kgText(load.addedKg)} kg`;
}

function repsLabel(reps: number[]): string {
  return reps.every((r) => r === reps[0]) ? `${reps.length}×${reps[0]}` : reps.join(', ');
}

/** Rounds down to a multiple of the increment, so a deload weight is one you can load. */
function floorTo(kg: number, step: number): number {
  if (step <= 0) return kg;
  return Math.round(Math.floor(kg / step + 1e-9) * step * 100) / 100;
}

/**
 * Auto-progression (double progression). Looks at last session's working sets
 * at the top weight and returns next session's target:
 * - every planned set at or above the top of the range → add weight (two
 *   increments if every set beat the top by `bigJumpExtraReps` or more), reps
 *   back to the bottom of the range;
 * - any set below the range → hold the weight, aim for the bottom of the range;
 * - otherwise → same weight, one more rep per set (capped at the top);
 * - during a deload week → `loadPct` of the weight, `setReduction` fewer sets.
 * Returns undefined with no history: the first session sets the baseline.
 */
export function nextTarget(input: NextTargetInput, config: CoachConfig): NextTarget | undefined {
  const { repMin, repMax, plannedSets, incrementKg, last } = input;
  if (!last) return undefined;
  const sets = workingSets(last.sets);
  if (sets.length === 0) return undefined;

  const topKg = Math.max(...sets.map((s) => externalKg(s.load)));
  const atTop = sets.filter((s) => externalKg(s.load) === topKg);
  const baseLoad = atTop[0]!.load;
  const lastReps = atTop.map((s) => s.reps);
  const make = (kind: TargetKind, kg: number, reps: number[], reason: string): NextTarget => {
    const load = withExternal(baseLoad, kg);
    return {
      kind,
      load,
      reps,
      changeKg: Math.round((kg - topKg) * 100) / 100,
      quickEntry: `${loadToken(load)} x ${reps.join(', ')}`,
      label: `${repsLabel(reps)} @ ${loadLabel(load)}`,
      reason,
    };
  };

  if (input.deload) {
    const d = config.deload;
    const sets = Math.max(1, plannedSets - d.setReduction);
    const kg = baseLoad.kind === 'bodyweight' ? 0 : floorTo((topKg * d.loadPct) / 100, incrementKg);
    const reps = Math.max(repMin, Math.min(repMax, Math.min(...lastReps)));
    return make('deload', kg, Array.from({ length: sets }, () => reps), `Deload week: about ${d.loadPct}% of ${loadLabel(baseLoad)}, ${sets} set${sets === 1 ? '' : 's'}`);
  }

  const range = `${repMin}–${repMax}`;
  const bottom = Array.from({ length: plannedSets }, () => repMin);
  if (atTop.length >= plannedSets && lastReps.every((r) => r >= repMax)) {
    const big = lastReps.every((r) => r >= repMax + config.progression.bigJumpExtraReps);
    const jump = incrementKg * (big ? 2 : 1);
    return make(
      'add-weight',
      topKg + jump,
      bottom,
      big ? `Well past the top of ${range} on every set: double jump` : `Top of ${range} hit on every set: add weight`,
    );
  }
  if (lastReps.some((r) => r < repMin)) {
    return make('hold', topKg, bottom, `A set fell below ${repMin} reps: hold the weight`);
  }
  const reps = Array.from({ length: plannedSets }, (_, i) => Math.min(repMax, (lastReps[i] ?? lastReps.at(-1) ?? repMin) + 1));
  return make('add-reps', topKg, reps, `Same weight, one more rep per set`);
}

/** Short "+2.5 kg" style tag for a target, or undefined when the weight stays the same. */
export function changeTag(t: NextTarget): string | undefined {
  if (t.changeKg === 0) return t.kind === 'add-reps' ? '+1 rep' : undefined;
  return `${t.changeKg > 0 ? '+' : '−'}${kgText(Math.abs(t.changeKg))} kg`;
}
