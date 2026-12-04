import type { CoachConfig } from '../config';

export interface GuardrailContext {
  bmr: number;
  maintenance: number;
  weightKg: number;
}

const KCAL_PER_KG = 7700;

/**
 * Final pass over any calorie target (SPEC 5g): never below BMR, never a
 * deficit above the configured maximum, and never a planned loss faster than
 * the configured % of bodyweight per week. Returns the safe value and a note
 * for every adjustment so the "because" list shows it.
 */
export function applyCalorieGuardrails(
  kcal: number,
  ctx: GuardrailContext,
  config: CoachConfig,
): { kcal: number; notes: string[] } {
  const g = config.guardrails;
  const notes: string[] = [];
  let out = Math.round(kcal);

  const maxWeeklyLossKg = (ctx.weightKg * g.maxLossPctPerWeek) / 100;
  const maxDeficitFromLoss = Math.round((maxWeeklyLossKg * KCAL_PER_KG) / 7);
  const maxDeficit = Math.min(g.maxDeficitKcal, maxDeficitFromLoss);
  const floor = Math.max(ctx.bmr, ctx.maintenance - maxDeficit);

  if (out < floor) {
    notes.push(
      floor === ctx.bmr
        ? `Raised to ${floor} kcal: never below your estimated BMR`
        : `Raised to ${floor} kcal: deficit capped at ${maxDeficit} kcal/day`,
    );
    out = floor;
  }
  return { kcal: out, notes };
}
