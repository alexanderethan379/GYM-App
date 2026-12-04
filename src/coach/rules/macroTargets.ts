import type { Macros } from '../../domain/nutrition';
import type { CoachConfig } from '../config';
import type { Confidence } from '../types';
import { applyCalorieGuardrails } from './guardrails';

export interface BodyStats {
  sex: 'male' | 'female';
  age: number;
  heightCm: number;
  weightKg: number;
  activityFactor: number;
}

/** Mifflin-St Jeor resting energy, kcal/day. */
export function mifflinStJeorBmr(s: Pick<BodyStats, 'sex' | 'age' | 'heightCm' | 'weightKg'>): number {
  const base = 10 * s.weightKg + 6.25 * s.heightCm - 5 * s.age;
  return Math.round(base + (s.sex === 'male' ? 5 : -161));
}

export interface MacroTargets extends Macros {
  bmr: number;
  maintenance: number;
  dayType: 'training' | 'rest';
  because: string[];
  confidence: Confidence;
}

export interface MacroTargetInput {
  stats: BodyStats;
  /** Where the bodyweight came from, for the "because" list. */
  weightSource: 'trend' | 'latest weigh-in' | 'profile';
  dayType: 'training' | 'rest';
  /**
   * Base daily calories from the adaptive rule (Phase 3). When absent, the
   * starting formula is used: BMR × activity factor + surplus.
   */
  baseKcal?: number;
}

/**
 * Daily macro targets for a lean bulk (SPEC 5c). Protein and the fat floor
 * scale with bodyweight; carbs fill the rest and shift slightly between
 * training and rest days. Calories always pass through the guardrails.
 */
export function macroTargets(input: MacroTargetInput, config: CoachConfig): MacroTargets {
  const { stats, dayType } = input;
  const n = config.nutrition;
  const w = stats.weightKg;
  const bmr = mifflinStJeorBmr(stats);
  const maintenance = Math.round(bmr * stats.activityFactor);
  const startKcal = maintenance + n.surplusKcal;
  const base = input.baseKcal ?? startKcal;
  const guarded = applyCalorieGuardrails(base, { bmr, maintenance, weightKg: w }, config);

  const protein = Math.round(w * n.proteinGPerKg);
  const fatFloor = w * n.fatMinGPerKg;
  const fat = Math.round(Math.max(fatFloor, (guarded.kcal * n.fatPctOfKcal) / 9));
  const baseCarbs = Math.max(0, (guarded.kcal - protein * 4 - fat * 9) / 4);
  const carbDelta = dayType === 'training' ? n.trainingDayExtraCarbsG : -n.restDayCarbReductionG;
  const carbs = Math.max(0, Math.round(baseCarbs + carbDelta));
  const kcal = Math.round(protein * 4 + carbs * 4 + fat * 9);

  const because = [
    `Bodyweight ${w.toFixed(1)} kg (${input.weightSource}), ${stats.heightCm} cm, age ${stats.age}`,
    `BMR (Mifflin-St Jeor) ${bmr} kcal × activity ${stats.activityFactor} = ${maintenance} kcal maintenance`,
    input.baseKcal === undefined
      ? `Lean bulk: maintenance + ${n.surplusKcal} kcal = ${startKcal} kcal`
      : `Adjusted base target ${input.baseKcal} kcal`,
    `Protein ${n.proteinGPerKg} g/kg = ${protein} g; fat max(${n.fatMinGPerKg} g/kg, ${Math.round(n.fatPctOfKcal * 100)}% of kcal) = ${fat} g`,
    dayType === 'training'
      ? `Training day: carbs +${n.trainingDayExtraCarbsG} g`
      : `Rest day: carbs −${n.restDayCarbReductionG} g`,
    ...guarded.notes,
  ];

  return {
    kcal,
    protein,
    carbs,
    fat,
    bmr,
    maintenance,
    dayType,
    because,
    // The formula is only an estimate until intake and weight data refine it (Phase 3).
    confidence: input.weightSource === 'profile' ? 'low' : 'medium',
  };
}

/**
 * Training or rest day: a logged session that day always counts as training;
 * otherwise the planned rest days decide.
 */
export function dayTypeFor(date: Date, hasSession: boolean, restDays: readonly number[]): 'training' | 'rest' {
  if (hasSession) return 'training';
  return restDays.includes(date.getDay()) ? 'rest' : 'training';
}
