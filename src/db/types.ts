import type { CoachConfigOverrides } from '../coach/config';
import type { WeeklyReview } from '../coach/review';
import type { Muscle } from '../domain/muscles';
import type { Load } from '../domain/parser';
import type { BaseRecord } from '../lib/ids';
import type { Macros, Quantity } from '../domain/nutrition';
import type { OffFoodDraft } from '../domain/openFoodFacts';

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'kettlebell' | 'other';

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

export interface TimeWindow {
  day: Weekday;
  start: string; // HH:mm
  end: string; // HH:mm
}

export interface Profile extends BaseRecord {
  name: string;
  age: number;
  sex: 'male' | 'female';
  heightCm: number;
  startWeightKg: number;
  goalWeightKg: number;
  bodyFatPct?: number;
  priorityMuscles: Muscle[];
  laggingMuscles: Muscle[];
  unavailable: TimeWindow[];
  wakeTime: string;
  bedTime: string;
  /** Mifflin-St Jeor activity multiplier. */
  activityFactor: number;
  dailyStepTarget: number;
  barKg: number;
  platesKg: number[];
  incrementKg: Record<Equipment, number>;
  defaultRestSec: number;
  /** Dumbbell weights are logged per dumbbell. */
  dumbbellPerHand: true;
  activeProgrammeId?: string;
  activeBlockId?: string;
  /** Planned rest days (0 = Sunday). Any day with a logged session counts as training. */
  restDays?: Weekday[];
  coachOverrides?: CoachConfigOverrides;
  /** Base daily calories set by the adaptive coach (SPEC 5d). Absent = starting formula. */
  calorieTargetKcal?: number;
  calorieTargetSetAt?: string;
  /** Every calorie target change, newest last. */
  calorieHistory?: CalorieChange[];
  /** Deload weeks taken, oldest first. Unindexed, so no schema change. */
  deloads?: DeloadPeriod[];
  /** Show today's open to-dos as a number on the app icon (installed app only). */
  appBadge?: boolean;
}

export interface DeloadPeriod {
  /** yyyy-mm-dd, first day of the deload. */
  start: string;
  /** yyyy-mm-dd, last day of the deload (inclusive). */
  end: string;
}

export interface CalorieChange {
  at: string;
  fromKcal: number;
  toKcal: number;
  reason: string;
}

export interface Exercise extends BaseRecord {
  name: string;
  equipment: Equipment;
  primaryMuscles: Muscle[];
  secondaryMuscles: Muscle[];
  /** Bodyweight exercises default to "bw" loads in the quick-entry box. */
  bodyweight?: boolean;
  notes?: string;
}

export interface ProgrammeExercise {
  id: string;
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  targetRir: number;
  restSec: number;
  notes?: string;
}

export interface ProgrammeDay {
  id: string;
  name: string;
  /** "upper" / "lower" lets the coach plan cardio around leg days later. */
  focus: 'push' | 'pull' | 'legs' | 'upper' | 'lower' | 'full' | 'other';
  exercises: ProgrammeExercise[];
}

export interface Programme extends BaseRecord {
  name: string;
  /** Training days per week; each day in the rotation runs daysPerWeek / days.length times. */
  daysPerWeek: number;
  days: ProgrammeDay[];
}

export interface Block extends BaseRecord {
  name: string;
  startDate: string; // yyyy-mm-dd
  endDate?: string;
  notes?: string;
}

export interface Session extends BaseRecord {
  /** When the session started. */
  at: string;
  finishedAt?: string;
  programmeId?: string;
  dayId?: string;
  dayName: string;
  blockId?: string;
  notes?: string;
}

export interface WorkoutSet extends BaseRecord {
  sessionId: string;
  exerciseId: string;
  at: string;
  order: number;
  reps: number;
  load: Load;
  rir?: number;
  rpe?: number;
  isWarmup?: boolean;
  notes?: string;
}

export interface WeighIn extends BaseRecord {
  at: string;
  kg: number;
  notes?: string;
}

/* ---------- Nutrition (Phase 2) ---------- */

export type FoodSource = 'custom' | 'openfoodfacts' | 'generic';

export interface Food extends BaseRecord {
  name: string;
  brand?: string;
  barcode?: string;
  /** generic = starter library shipped with the app; check against your own packet. */
  source: FoodSource;
  per100g: Macros;
  /** Grams in one serving, e.g. 170 for a pot. */
  servingG?: number;
  /** e.g. "1 pot (170 g)". */
  servingLabel?: string;
  /** Grams in one unit, e.g. 58 for an egg or 40 for a slice. */
  unitG?: number;
  /** e.g. "egg", "slice". */
  unitLabel?: string;
  /** Pack size text from the label, e.g. "500 g". */
  packLabel?: string;
  favourite?: boolean;
  lastUsedAt?: string;
  useCount?: number;
  /** The quantity used last time, so one tap re-logs it. */
  lastQuantity?: Quantity;
}

export type FoodEntrySource = 'manual' | 'food' | 'meal';

export interface FoodEntry extends BaseRecord {
  /** When it was eaten (editable). The coach depends on this. */
  at: string;
  source: FoodEntrySource;
  foodId?: string;
  name: string;
  brand?: string;
  grams?: number;
  quantity?: Quantity;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre?: number;
  savedMealId?: string;
}

export type SavedMealItem =
  | { kind: 'food'; foodId: string; grams: number; quantity?: Quantity }
  | { kind: 'manual'; name: string; kcal: number; protein: number; carbs: number; fat: number; fibre?: number };

export interface SavedMeal extends BaseRecord {
  name: string;
  items: SavedMealItem[];
  lastUsedAt?: string;
  favourite?: boolean;
}

/** Cached Open Food Facts search results so repeat searches work offline. */
export interface FoodSearchCache {
  /** Normalised query. */
  key: string;
  query: string;
  fetchedAt: string;
  results: OffFoodDraft[];
}

export interface CardioSession extends BaseRecord {
  at: string;
  type: string;
  minutes: number;
  km?: number;
  avgHr?: number;
  intensity: 'zone2' | 'moderate' | 'hard';
  kcal?: number;
  notes?: string;
}

export interface Measurement extends BaseRecord {
  at: string;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
  thighCm?: number;
  photoIds?: string[];
}

export interface CheckIn extends BaseRecord {
  day: string; // yyyy-mm-dd
  sleepHours?: number;
  energy?: 1 | 2 | 3 | 4 | 5;
  steps?: number;
  waterL?: number;
  creatine?: boolean;
}

/* ---------- Phase 4 ---------- */

export type PhotoPose = 'front' | 'side' | 'back' | 'other';

/** Progress photo, stored only on this device. Image bytes, not a Blob, for reliable IndexedDB storage on iOS. */
export interface ProgressPhoto extends BaseRecord {
  at: string;
  pose: PhotoPose;
  mime: string;
  data: ArrayBuffer;
  width?: number;
  height?: number;
  notes?: string;
}

/** A saved weekly review (generated on Sunday), so past weeks keep what the coach said at the time. */
export interface WeeklyReviewRecord extends BaseRecord {
  weekStart: string; // yyyy-mm-dd (Monday)
  summary: string;
  review: WeeklyReview;
  /** When the user first opened it. */
  seenAt?: string;
}
