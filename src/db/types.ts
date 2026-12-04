import type { CoachConfigOverrides } from '../coach/config';
import type { Muscle } from '../domain/muscles';
import type { Load } from '../domain/parser';
import type { BaseRecord } from '../lib/ids';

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
  coachOverrides?: CoachConfigOverrides;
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

/* Tables below are defined now so later phases don't need a migration. */

export interface Food extends BaseRecord {
  name: string;
  brand?: string;
  barcode?: string;
  source: 'custom' | 'openfoodfacts';
  per100g: { kcal: number; protein: number; carbs: number; fat: number; fibre?: number };
  servingG?: number;
  unitG?: number;
  favourite?: boolean;
  lastUsedAt?: string;
}

export interface FoodEntry extends BaseRecord {
  at: string;
  foodId?: string;
  name: string;
  grams?: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre?: number;
  savedMealId?: string;
}

export interface SavedMeal extends BaseRecord {
  name: string;
  items: { foodId: string; grams: number }[];
}

export interface CardioSession extends BaseRecord {
  at: string;
  type: string;
  minutes: number;
  km?: number;
  avgHr?: number;
  intensity: 'zone2' | 'moderate' | 'hard';
  kcal?: number;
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
