/** Pure cardio maths: calorie estimates, heart-rate zones and weekly totals. */

export type CardioIntensity = 'zone2' | 'moderate' | 'hard';

export const CARDIO_TYPES = ['incline walk', 'walk', 'bike', 'run', 'rower', 'cross-trainer', 'stairs', 'swim', 'other'] as const;
export type CardioType = (typeof CARDIO_TYPES)[number];

export const INTENSITY_LABELS: Record<CardioIntensity, string> = {
  zone2: 'Zone 2',
  moderate: 'Moderate',
  hard: 'Hard',
};

/**
 * Approximate MET values (Compendium of Physical Activities) per type and
 * intensity. Gross energy, so it includes resting burn.
 */
const METS: Record<CardioType, Record<CardioIntensity, number>> = {
  'incline walk': { zone2: 6, moderate: 7.5, hard: 9 },
  walk: { zone2: 3.5, moderate: 4.3, hard: 5 },
  bike: { zone2: 5.5, moderate: 7, hard: 10 },
  run: { zone2: 8, moderate: 9.8, hard: 11.5 },
  rower: { zone2: 5, moderate: 7, hard: 8.5 },
  'cross-trainer': { zone2: 5, moderate: 6.5, hard: 8 },
  stairs: { zone2: 6, moderate: 8, hard: 9 },
  swim: { zone2: 6, moderate: 8, hard: 10 },
  other: { zone2: 5, moderate: 6.5, hard: 8 },
};

export function isCardioType(t: string): t is CardioType {
  return (CARDIO_TYPES as readonly string[]).includes(t);
}

/** kcal ≈ MET × kg × hours, rounded to 5 kcal. */
export function estimateCardioKcal(type: string, intensity: CardioIntensity, minutes: number, weightKg: number): number {
  if (!(minutes > 0) || !(weightKg > 0)) return 0;
  const met = METS[isCardioType(type) ? type : 'other'][intensity];
  return Math.round((met * weightKg * (minutes / 60)) / 5) * 5;
}

export interface HrZones {
  maxHr: number;
  zone2: { min: number; max: number };
  /** Above this is "hard". */
  hardFrom: number;
}

/** Age-predicted zones: max HR = base − age, Zone 2 = 60–70 %, hard above 80 %. */
export function hrZones(age: number, maxHrBase: number, zone2Pct: { min: number; max: number }): HrZones {
  const maxHr = maxHrBase - age;
  return {
    maxHr,
    zone2: { min: Math.round((maxHr * zone2Pct.min) / 100), max: Math.round((maxHr * zone2Pct.max) / 100) },
    hardFrom: Math.round(maxHr * 0.8),
  };
}

/** Suggested intensity for an average heart rate. The UI shows it as a hint; it never overrides the user's pick. */
export function intensityFromHr(avgHr: number, zones: HrZones): CardioIntensity {
  if (avgHr <= zones.zone2.max) return 'zone2';
  if (avgHr < zones.hardFrom) return 'moderate';
  return 'hard';
}

export interface CardioLike {
  at: string;
  type: string;
  minutes: number;
  intensity: CardioIntensity;
}

export interface CardioWeek {
  sessions: number;
  minutes: number;
  zone2Minutes: number;
}

export function cardioTotals(sessions: readonly CardioLike[]): CardioWeek {
  return {
    sessions: sessions.length,
    minutes: sessions.reduce((s, c) => s + c.minutes, 0),
    zone2Minutes: sessions.filter((c) => c.intensity === 'zone2').reduce((s, c) => s + c.minutes, 0),
  };
}
