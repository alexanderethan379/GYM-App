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
  nutrition: {
    /** Protein per kg bodyweight (SPEC: 1.8–2.2, default 2.0). */
    proteinGPerKg: number;
    /** Fat floor per kg bodyweight (SPEC: at least 0.8). */
    fatMinGPerKg: number;
    /** Share of calories from fat, used when it gives more than the floor. */
    fatPctOfKcal: number;
    /** Lean-bulk surplus over maintenance (SPEC: +250 kcal). */
    surplusKcal: number;
    /** Extra carbs on training days. */
    trainingDayExtraCarbsG: number;
    /** Fewer carbs on rest days. */
    restDayCarbReductionG: number;
    /** Entries this close together (minutes) count as one meal. */
    mealGapMinutes: number;
  };
  guardrails: {
    /** Largest daily deficit the coach will ever suggest. */
    maxDeficitKcal: number;
    /** Fastest weight loss the coach will ever plan for, % bodyweight per week. */
    maxLossPctPerWeek: number;
  };
  /** SPEC 5a: when to train after eating. */
  mealTiming: {
    /** A meal is "large" at or above any of these. */
    largeMealCarbsG: number;
    largeMealKcal: number;
    largeMealFatG: number;
    /** A meal is "moderate" at or above this many carbs (below large). */
    moderateMealCarbsG: number;
    /** A "small snack" stays under the moderate carbs and at or under these. */
    smallSnackMaxFatG: number;
    smallSnackMaxFibreG: number;
    /** Minutes from the end of the meal to the training window. */
    largeWindowMin: Range;
    moderateWindowMin: Range;
    smallWindowMin: Range;
    /** No meal for this long counts as training fasted. */
    fastedHours: number;
    /** Fast carbs to suggest before a fasted session, and how long before. */
    preWorkoutCarbsG: Range;
    preWorkoutLeadMin: Range;
    /** Planned session length, used to check a window still fits before bed. */
    sessionMinutes: number;
    /** Finish training at least this long before bed. */
    finishBeforeBedMin: number;
  };
  /** SPEC 5b: next meal and the end-of-day protein check. */
  meals: {
    /** Protein per feed, g per kg bodyweight (~0.4). */
    proteinPerFeedGPerKg: number;
    /** A meal with at least this much protein counts as a protein feed. */
    minFeedProteinG: number;
    /** Hours between protein feeds. */
    feedGapHours: Range;
    feedsPerDay: Range;
    /** Eat within this many minutes of finishing a session. */
    postWorkoutEatWithinMin: number;
    postWorkoutCarbsGPerKg: number;
    /** End-of-day check starts this many hours before bed. */
    endOfDayHours: number;
    /** Ignore protein shortfalls below this. */
    proteinShortfallMinG: number;
    /** Flag calories this far under target at the end of the day. */
    kcalShortfallMin: number;
  };
  /** SPEC 5d: adaptive calorie target. */
  adaptive: {
    /** Days of food and weight data before the coach estimates TDEE. */
    minDays: number;
    /** Days in the window that must have food logged. */
    minLoggedDays: number;
    /** A day counts as logged above this many kcal. */
    minLoggedDayKcal: number;
    kcalPerKg: number;
    /** No change while the weekly rate is within target ± this (% bodyweight/week). */
    tolerancePctPerWeek: number;
    /** Change per adjustment: small step, or large step when far off target. */
    smallStepKcal: number;
    largeStepKcal: number;
    /** Hold changes while average intake is this far from the target in the wrong direction. */
    adherenceKcal: number;
    /** Days between adjustments. */
    cooldownDays: number;
  };
  /** SPEC 3 and 5e: weekly cardio target and catch-up planning. */
  cardio: {
    weeklySessions: number;
    weeklyMinutes: number;
    /** Planned session length when catching up, and its limits. */
    sessionMinutes: Range;
    /** Max cardio sessions planned on one day. */
    maxPerDay: number;
    /** Estimated max HR = this − age; Zone 2 sits in the % range below. */
    maxHrBase: number;
    zone2PctMaxHr: Range;
  };
  /** SPEC 5f: fatigue flags. */
  recovery: {
    /** Exercises with fewer reps than last time before flagging fatigue. */
    repDropExercises: number;
    /** Sleep below this (hours) counts as poor. */
    poorSleepHours: number;
    /** Days of step data before the steps rule speaks. */
    minStepDays: number;
  };
  /** SPEC 4: waist vs weight (fat-gain check). */
  measurements: {
    /** Compare the latest waist measurement with one at least this many days older. */
    minDaysBetween: number;
    /** Ignore waist changes smaller than this (tape noise), cm. */
    minWaistChangeCm: number;
  };
  /** SPEC 7: weekly review. */
  review: {
    /** Hour on Sunday from which the review counts as ready (24 h). */
    readyFromHour: number;
  };
  /** In-app nudges (Phase 4 reminders). */
  nudges: {
    /** Weigh-in nudge shows from wake time until this hour. */
    weighInUntilHour: number;
  };
  /** Auto-progression: next-session targets for each exercise (double progression). */
  progression: {
    /** Every set beat the top of the range by this many reps: jump two increments instead of one. */
    bigJumpExtraReps: number;
  };
  /** Deload detection across all lifts, and what a deload week looks like. */
  deload: {
    /** Recent window: lifts are judged on their best session in these days… */
    recentDays: number;
    /** …against their best in this many days before it. */
    baselineDays: number;
    /** Fewest lifts with data in both windows before the rule speaks. */
    minLifts: number;
    /** Share of those lifts (0–1) that must be flat or down. */
    stalledShare: number;
    /** A lift counts as progressing above this % gain (e1RM or session volume). */
    progressPct: number;
    /** A lift counts as dropping when e1RM falls more than this %. */
    dropPct: number;
    /** No new deload flag within this many weeks of the last deload ending. */
    cooldownWeeks: number;
    /** Deload week: working weights at this % of normal… */
    loadPct: number;
    /** …with this many fewer sets per exercise (never below 1). */
    setReduction: number;
    lengthDays: number;
  };
  /** Progression screen: projected bodyweight and lift trends. */
  projection: {
    /** Weeks of sessions the lift trend line is fitted to. */
    liftWindowWeeks: number;
    /** How far ahead lift projections look. */
    horizonWeeks: number;
    /** Fewest sessions (and days covered) before a lift gets a projection. */
    minLiftSessions: number;
    minLiftSpanDays: number;
    /** A bodyweight rate smaller than this counts as flat (kg/week). */
    flatKgPerWeek: number;
    /** ± share of the weekly rate used for the goal-date range. */
    rateUncertainty: number;
    /** A PR set within this many days is shown as new. */
    newPrDays: number;
    /** PR table compares today's best with the best this many days ago. */
    prCompareDays: number;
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
  nutrition: {
    proteinGPerKg: 2.0,
    fatMinGPerKg: 0.8,
    fatPctOfKcal: 0.25,
    surplusKcal: 250,
    trainingDayExtraCarbsG: 20,
    restDayCarbReductionG: 60,
    mealGapMinutes: 45,
  },
  guardrails: {
    maxDeficitKcal: 500,
    maxLossPctPerWeek: 1,
  },
  mealTiming: {
    largeMealCarbsG: 60,
    largeMealKcal: 700,
    largeMealFatG: 25,
    moderateMealCarbsG: 30,
    smallSnackMaxFatG: 10,
    smallSnackMaxFibreG: 5,
    largeWindowMin: { min: 120, max: 180 },
    moderateWindowMin: { min: 60, max: 120 },
    smallWindowMin: { min: 30, max: 60 },
    fastedHours: 4,
    preWorkoutCarbsG: { min: 20, max: 40 },
    preWorkoutLeadMin: { min: 30, max: 60 },
    sessionMinutes: 75,
    finishBeforeBedMin: 90,
  },
  meals: {
    proteinPerFeedGPerKg: 0.4,
    minFeedProteinG: 20,
    feedGapHours: { min: 3, max: 5 },
    feedsPerDay: { min: 4, max: 5 },
    postWorkoutEatWithinMin: 90,
    postWorkoutCarbsGPerKg: 0.8,
    endOfDayHours: 4,
    proteinShortfallMinG: 15,
    kcalShortfallMin: 300,
  },
  adaptive: {
    minDays: 14,
    minLoggedDays: 11,
    minLoggedDayKcal: 1000,
    kcalPerKg: 7700,
    tolerancePctPerWeek: 0.1,
    smallStepKcal: 100,
    largeStepKcal: 150,
    adherenceKcal: 250,
    cooldownDays: 7,
  },
  cardio: {
    weeklySessions: 3,
    weeklyMinutes: 120,
    sessionMinutes: { min: 20, max: 60 },
    maxPerDay: 1,
    maxHrBase: 220,
    zone2PctMaxHr: { min: 60, max: 70 },
  },
  recovery: {
    repDropExercises: 2,
    poorSleepHours: 6.5,
    minStepDays: 3,
  },
  measurements: {
    minDaysBetween: 14,
    minWaistChangeCm: 1,
  },
  review: {
    readyFromHour: 12,
  },
  nudges: {
    weighInUntilHour: 12,
  },
  progression: {
    bigJumpExtraReps: 3,
  },
  deload: {
    recentDays: 14,
    baselineDays: 28,
    minLifts: 4,
    stalledShare: 0.6,
    progressPct: 1,
    dropPct: 2,
    cooldownWeeks: 4,
    loadPct: 90,
    setReduction: 1,
    lengthDays: 7,
  },
  projection: {
    liftWindowWeeks: 8,
    horizonWeeks: 12,
    minLiftSessions: 3,
    minLiftSpanDays: 14,
    flatKgPerWeek: 0.05,
    rateUncertainty: 0.25,
    newPrDays: 7,
    prCompareDays: 28,
  },
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
export type CoachConfigOverrides = DeepPartial<CoachConfig>;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function deepMerge(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined) continue;
    const b = base[k];
    out[k] = isPlainObject(b) && isPlainObject(v) ? deepMerge(b, v) : v;
  }
  return out;
}

/** Defaults with any Settings overrides on top. Sections added later keep their defaults. */
export function mergeConfig(overrides: CoachConfigOverrides | undefined): CoachConfig {
  if (!overrides) return DEFAULT_COACH_CONFIG;
  return deepMerge(
    DEFAULT_COACH_CONFIG as unknown as Record<string, unknown>,
    overrides as Record<string, unknown>,
  ) as unknown as CoachConfig;
}

/** Sets one value inside the overrides by path, e.g. ["cardio", "weeklyMinutes"]. Returns a new object. */
export function setOverride(
  overrides: CoachConfigOverrides | undefined,
  path: readonly string[],
  value: number | undefined,
): CoachConfigOverrides {
  const root: Record<string, unknown> = { ...(overrides as Record<string, unknown> | undefined) };
  let cur = root;
  path.forEach((key, i) => {
    if (i === path.length - 1) {
      if (value === undefined) delete cur[key];
      else cur[key] = value;
      return;
    }
    const next = cur[key];
    const copy: Record<string, unknown> = isPlainObject(next) ? { ...next } : {};
    cur[key] = copy;
    cur = copy;
  });
  return root as CoachConfigOverrides;
}

export function volumeTargetFor(config: CoachConfig, muscle: Muscle, priority: readonly Muscle[]): Range {
  if (priority.includes(muscle)) return config.training.priorityVolumeTarget;
  return config.training.volumeTargets[muscle] ?? config.training.defaultVolumeTarget;
}
