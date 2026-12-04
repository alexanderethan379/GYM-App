import { MUSCLE_LABELS, MUSCLE_REGION, MUSCLES, type Muscle } from '../../domain/muscles';
import type { SetLike } from '../../domain/strength';
import { formatNumber } from '../../lib/format';
import { volumeTargetFor, type CoachConfig, type Range } from '../config';
import type { Confidence, Recommendation } from '../types';

export interface MuscleMap {
  primary: readonly Muscle[];
  secondary: readonly Muscle[];
}

export type MuscleSets = Record<Muscle, number>;

const emptyMuscleSets = (): MuscleSets =>
  Object.fromEntries(MUSCLES.map((m) => [m, 0])) as MuscleSets;

function isHard(set: SetLike, config: CoachConfig): boolean {
  if (set.isWarmup) return false;
  return set.rir === undefined || set.rir <= config.training.hardSetMaxRir;
}

/** Hard sets per muscle: 1 per set for primary muscles, a fraction for secondary. */
export function countHardSets(
  entries: { muscles: MuscleMap; sets: SetLike[] }[],
  config: CoachConfig,
): MuscleSets {
  const out = emptyMuscleSets();
  for (const e of entries) {
    const hard = e.sets.filter((s) => isHard(s, config)).length;
    addSets(out, e.muscles, hard, config);
  }
  return out;
}

/** Planned weekly sets from a programme: each day's sets × how often that day runs per week. */
export function plannedWeeklySets(
  days: { timesPerWeek: number; exercises: { muscles: MuscleMap; sets: number }[] }[],
  config: CoachConfig,
): MuscleSets {
  const out = emptyMuscleSets();
  for (const d of days) {
    for (const ex of d.exercises) addSets(out, ex.muscles, ex.sets * d.timesPerWeek, config);
  }
  return out;
}

function addSets(out: MuscleSets, muscles: MuscleMap, sets: number, config: CoachConfig): void {
  for (const m of muscles.primary) out[m] += sets;
  for (const m of muscles.secondary) {
    if (!muscles.primary.includes(m)) out[m] += sets * config.training.secondaryMuscleWeight;
  }
}

export interface VolumeRow {
  muscle: Muscle;
  sets: number;
  target: Range;
  status: 'below' | 'in-range' | 'above';
  priority: boolean;
}

export function volumeTable(sets: MuscleSets, priority: readonly Muscle[], config: CoachConfig): VolumeRow[] {
  return MUSCLES.map((muscle) => {
    const target = volumeTargetFor(config, muscle, priority);
    const n = sets[muscle];
    const status = n < target.min ? 'below' : n > target.max ? 'above' : 'in-range';
    return { muscle, sets: n, target, status, priority: priority.includes(muscle) } satisfies VolumeRow;
  });
}

export function regionTotals(sets: MuscleSets): { upper: number; lower: number; core: number } {
  const out = { upper: 0, lower: 0, core: 0 };
  for (const m of MUSCLES) out[MUSCLE_REGION[m]] += sets[m];
  return out;
}

export interface VolumeContext {
  /** "this week" for logged sets, "planned per week" for a programme check. */
  label: string;
  confidence: Confidence;
}

const n1 = (n: number): string => formatNumber(n, 1);

/** e.g. "Side delts: 6 hard sets this week vs a 12–20 target." */
export function volumeRule(
  sets: MuscleSets,
  priority: readonly Muscle[],
  config: CoachConfig,
  ctx: VolumeContext,
): Recommendation[] {
  const recs: Recommendation[] = [];
  for (const row of volumeTable(sets, priority, config)) {
    if (row.target.min === 0) continue;
    const label = MUSCLE_LABELS[row.muscle];
    const targetText = `${row.target.min}–${row.target.max}`;
    if (row.status === 'below') {
      recs.push({
        id: `volume-low:${row.muscle}`,
        category: 'training',
        priority: row.priority ? 1 : 3,
        confidence: ctx.confidence,
        title: `${label} volume is low`,
        message: `${label}: ${n1(row.sets)} hard sets ${ctx.label} vs a ${targetText} target.`,
        because: [
          `${n1(row.sets)} weekly hard sets (secondary work counts as ${config.training.secondaryMuscleWeight})`,
          row.priority ? `${label} is one of your priority muscles` : `Target for ${label}: ${targetText}`,
        ],
      });
    } else if (row.status === 'above') {
      recs.push({
        id: `volume-high:${row.muscle}`,
        category: 'training',
        priority: 4,
        confidence: ctx.confidence,
        title: `${label} volume is high`,
        message: `${label}: ${n1(row.sets)} hard sets ${ctx.label}, above the ${targetText} target. Extra sets here may not add much and cost recovery.`,
        because: [`${n1(row.sets)} weekly hard sets vs ${targetText}`],
      });
    }
  }

  const regions = regionTotals(sets);
  if (regions.lower > 0 && regions.upper / regions.lower > config.training.maxUpperToLowerRatio) {
    recs.push({
      id: 'volume-balance',
      category: 'training',
      priority: 2,
      confidence: ctx.confidence,
      title: 'Upper body gets far more volume than legs',
      message: `Upper body: ${n1(regions.upper)} sets vs lower body: ${n1(regions.lower)} sets ${ctx.label}. With legs lagging, shift a few sets to quads, hamstrings and glutes.`,
      because: [
        `Upper:lower ratio ${n1(regions.upper / regions.lower)} (flag above ${config.training.maxUpperToLowerRatio})`,
      ],
    });
  }
  return recs.sort((a, b) => a.priority - b.priority);
}
