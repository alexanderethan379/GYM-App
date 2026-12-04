import type { Muscle } from '../domain/muscles';

export interface Range {
  min: number;
  max: number;
}

/**
 * Every coach threshold lives here. Settings can override any value; the
 * overrides are stored in the settings table and merged with these defaults.
 */
export interface CoachConfig {
  training: {
    /** Sessions in a row with no e1RM improvement before flagging a stall. */
    stallSessions: number;
    /** A set counts as "hard" when RIR is at most this (or RIR not logged). */
    hardSetMaxRir: number;
    /** Weight of a set for its secondary muscles when counting weekly volume. */
    secondaryMuscleWeight: number;
    /** Weekly hard-set target for most muscles. */
    defaultVolumeTarget: Range;
    /** Weekly hard-set target for priority muscles. */
    priorityVolumeTarget: Range;
    /** Per-muscle overrides (min 0 means "no minimum, indirect work covers it"). */
    volumeTargets: Partial<Record<Muscle, Range>>;
    /** Upper:lower weekly set ratio above which lower body is flagged as under-trained. */
    maxUpperToLowerRatio: number;
  };
  body: {
    trendWindowDays: number;
    /** Target bodyweight gain per week, as % of bodyweight. */
    targetGainPctPerWeek: number;
    gainBandPctPerWeek: Range;
    /** Day-to-day change (kg) treated as a possible data error. */
    suddenJumpKg: number;
    /** Minimum weigh-ins before the weekly rate is trusted. */
    minWeighInsForRate: number;
  };
}

export const DEFAULT_COACH_CONFIG: CoachConfig = {
  training: {
    stallSessions: 3,
    hardSetMaxRir: 4,
    secondaryMuscleWeight: 0.5,
    defaultVolumeTarget: { min: 10, max: 20 },
    priorityVolumeTarget: { min: 12, max: 20 },
    volumeTargets: {
      'front-delts': { min: 0, max: 12 },
      // Rows and pulldowns hit rear delts hard, so less direct work is needed.
      'rear-delts': { min: 6, max: 16 },
      forearms: { min: 0, max: 12 },
      'lower-back': { min: 0, max: 10 },
      adductors: { min: 0, max: 12 },
      abductors: { min: 0, max: 12 },
      obliques: { min: 0, max: 10 },
      abs: { min: 4, max: 16 },
      calves: { min: 8, max: 16 },
    },
    maxUpperToLowerRatio: 1.6,
  },
  body: {
    trendWindowDays: 7,
    targetGainPctPerWeek: 0.25,
    gainBandPctPerWeek: { min: 0.25, max: 0.5 },
    suddenJumpKg: 1.5,
    minWeighInsForRate: 7,
  },
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
export type CoachConfigOverrides = DeepPartial<CoachConfig>;

export function mergeConfig(overrides: CoachConfigOverrides | undefined): CoachConfig {
  if (!overrides) return DEFAULT_COACH_CONFIG;
  return {
    training: {
      ...DEFAULT_COACH_CONFIG.training,
      ...overrides.training,
      volumeTargets: {
        ...DEFAULT_COACH_CONFIG.training.volumeTargets,
        ...(overrides.training?.volumeTargets as CoachConfig['training']['volumeTargets'] | undefined),
      },
    } as CoachConfig['training'],
    body: {
      ...DEFAULT_COACH_CONFIG.body,
      ...overrides.body,
    } as CoachConfig['body'],
  };
}

export function volumeTargetFor(config: CoachConfig, muscle: Muscle, priority: readonly Muscle[]): Range {
  if (priority.includes(muscle)) return config.training.priorityVolumeTarget;
  return config.training.volumeTargets[muscle] ?? config.training.defaultVolumeTarget;
}
