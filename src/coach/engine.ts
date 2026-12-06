import type { CardioLike } from '../domain/cardio';
import { trendSeries, type WeighInLike } from '../domain/bodyweight';
import type { Muscle } from '../domain/muscles';
import type { TimedEntry } from '../domain/nutrition';
import type { ExerciseSession } from '../domain/strength';
import { addDays, daysBetween, startOfDay } from '../lib/dates';
import { dayKey, formatThousands } from '../lib/format';
import type { CoachConfig } from './config';
import { adaptiveCaloriesRule } from './rules/adaptive';
import { rapidLossRule, stepsRule, weightJumpRule } from './rules/body';
import { cardioRule } from './rules/cardio';
import { activeDeload, deloadRule, type DeloadPeriodLike } from './rules/deload';
import { fatigueRule, type FatigueInput } from './rules/fatigue';
import { applyCalorieGuardrails } from './rules/guardrails';
import { macroTargets, mifflinStJeorBmr, type MacroTargets } from './rules/macroTargets';
import { waistRule, type MeasurementLike } from './rules/measurements';
import { nextMealRules } from './rules/nextMeal';
import { stallRule } from './rules/stall';
import { trainingWindowRule } from './rules/trainingWindow';
import { volumeRule, type MuscleSets } from './rules/volume';
import type { Confidence, PlannedDay, Recommendation, WeeklyWindow } from './types';

/** Everything the coach looks at. The app gathers it from the database; tests build it by hand. */
export interface CoachInput {
  now: Date;
  profile: {
    sex: 'male' | 'female';
    age: number;
    heightCm: number;
    activityFactor: number;
    wakeTime: string;
    bedTime: string;
    unavailable: readonly WeeklyWindow[];
    priorityMuscles: readonly Muscle[];
    dailyStepTarget: number;
    /** Fallback bodyweight when there are no weigh-ins. */
    startWeightKg: number;
    /** Base daily calorie target set by the adaptive rule, if any. */
    calorieTargetKcal?: number;
    calorieTargetSetAt?: string;
  };
  /** Food entries for at least the last 15 days, including today. */
  foodEntries: readonly TimedEntry[];
  weighIns: readonly WeighInLike[];
  /** Today's sessions (finished or open). */
  sessionsToday: readonly { at: string; finishedAt?: string }[];
  /** Today's programme day, if today is a planned training day. */
  todayWorkout?: { name: string };
  /** Monday–Sunday of this week with the planned focus for each day. */
  week: readonly PlannedDay[];
  /** This week's cardio. */
  cardio: readonly CardioLike[];
  /** Last 7 days of check-ins, oldest first. */
  checkIns: readonly { day: string; sleepHours?: number; steps?: number; energy?: number }[];
  /** The latest finished session compared with the one before, per exercise. */
  lastSession?: Omit<FatigueInput, 'sleepHours'> & { at: string };
  /** Programme exercises with their history, for stall checks. */
  exercises: readonly { id: string; name: string; repMin: number; repMax: number; history: ExerciseSession[] }[];
  /** Hard sets per muscle logged this week. */
  weekMuscleSets?: MuscleSets;
  /** Body measurements (waist etc.), any order. */
  measurements?: readonly MeasurementLike[];
  /** Deload weeks taken (yyyy-mm-dd, inclusive). */
  deloads?: readonly DeloadPeriodLike[];
}

export interface CoachResult {
  recommendations: Recommendation[];
  targets: MacroTargets;
  weightKg: number;
  /** The most urgent recommendation that has a short "next action". */
  next?: Recommendation;
}

const CONFIDENCE_ORDER: Record<Confidence, number> = { high: 0, medium: 1, low: 2 };

export function sortRecommendations(recs: readonly Recommendation[]): Recommendation[] {
  return [...recs].sort(
    (a, b) => a.priority - b.priority || CONFIDENCE_ORDER[a.confidence] - CONFIDENCE_ORDER[b.confidence] || a.id.localeCompare(b.id),
  );
}

/** Trend weight (7-day moving average), or the latest weigh-in, or the profile weight. */
export function currentWeight(
  weighIns: readonly WeighInLike[],
  fallbackKg: number,
  now: Date,
  windowDays = 7,
): { kg: number; source: 'trend' | 'latest weigh-in' | 'profile' } {
  const past = weighIns.filter((w) => new Date(w.at) <= now);
  const trend = trendSeries(past, windowDays).at(-1)?.trend;
  if (trend === undefined) return { kg: fallbackKg, source: 'profile' };
  return { kg: trend, source: past.length >= 3 ? 'trend' : 'latest weigh-in' };
}

/**
 * Guardrails, applied once over every nutrition recommendation (SPEC 5g):
 * any calorie target the coach proposes is raised to BMR, or to maintenance
 * minus the maximum deficit, whichever is higher.
 */
export function applyGuardrails(
  recs: readonly Recommendation[],
  ctx: { bmr: number; maintenance: number; weightKg: number },
  config: CoachConfig,
): Recommendation[] {
  return recs.map((r) => {
    if (r.action?.kind !== 'set-calorie-target') return r;
    const maintenance = r.action.maintenanceKcal ?? ctx.maintenance;
    const g = applyCalorieGuardrails(r.action.kcal, { ...ctx, maintenance }, config);
    if (g.notes.length === 0) return r;
    return {
      ...r,
      title: `Calorie target: ${formatThousands(g.kcal)} kcal`,
      message: `${r.message} Guardrail: raised to ${formatThousands(g.kcal)} kcal.`,
      because: [...r.because, ...g.notes],
      action: { ...r.action, kcal: g.kcal },
    };
  });
}

/** Runs every coach rule and returns the sorted, guardrailed feed. Pure: same input, same output. */
export function runCoach(input: CoachInput, config: CoachConfig): CoachResult {
  const { now, profile } = input;
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const weight = currentWeight(input.weighIns, profile.startWeightKg, now, config.body.trendWindowDays);
  const stats = { sex: profile.sex, age: profile.age, heightCm: profile.heightCm, activityFactor: profile.activityFactor, weightKg: weight.kg };
  const trainedToday = input.sessionsToday.length > 0;
  const dayType = trainedToday || input.todayWorkout ? 'training' : 'rest';
  const targets = macroTargets(
    {
      stats,
      weightSource: weight.source,
      dayType,
      ...(profile.calorieTargetKcal !== undefined && { baseKcal: profile.calorieTargetKcal }),
    },
    config,
  );
  const baseKcal = profile.calorieTargetKcal ?? targets.maintenance + config.nutrition.surplusKcal;

  const todayEntries = input.foodEntries.filter((e) => {
    const d = new Date(e.at);
    return d >= today && d < tomorrow;
  });
  const recentEntries = input.foodEntries.filter((e) => now.getTime() - new Date(e.at).getTime() <= 24 * 3_600_000);
  // Today's check-in holds last night's sleep.
  const lastNight = input.checkIns.find((c) => c.day === dayKey(now));

  const recs: (Recommendation | null)[] = [
    trainingWindowRule(
      {
        now,
        entries: recentEntries,
        unavailable: profile.unavailable,
        bedTime: profile.bedTime,
        needsSession: !trainedToday && !!input.todayWorkout,
        ...(input.todayWorkout && { dayName: input.todayWorkout.name }),
      },
      config,
    ),
    ...nextMealRules(
      {
        now,
        entries: todayEntries,
        sessions: input.sessionsToday,
        weightKg: weight.kg,
        bedTime: profile.bedTime,
        proteinTargetG: targets.protein,
        kcalTarget: targets.kcal,
      },
      config,
    ),
    adaptiveCaloriesRule(
      {
        now,
        entries: input.foodEntries,
        weighIns: input.weighIns,
        currentKcal: baseKcal,
        weightKg: weight.kg,
        ...(profile.calorieTargetSetAt && { lastChangeAt: profile.calorieTargetSetAt }),
      },
      config,
    ),
    cardioRule({ now, logged: input.cardio, week: input.week }, config),
    weightJumpRule(input.weighIns, now, config),
    rapidLossRule(input.weighIns, now, config),
    stepsRule(input.checkIns, profile.dailyStepTarget, config),
    waistRule(input.measurements ?? [], input.weighIns, config),
  ];

  // Fatigue only matters before the next session, and within a few days.
  if (input.lastSession && !trainedToday && daysBetween(new Date(input.lastSession.at), now) <= 3) {
    recs.push(
      fatigueRule(
        {
          exercises: input.lastSession.exercises,
          dayName: input.lastSession.dayName,
          ...(lastNight?.sleepHours !== undefined && { sleepHours: lastNight.sleepHours }),
        },
        config,
      ),
    );
  }

  const deloads = input.deloads ?? [];
  recs.push(deloadRule({ now, lifts: input.exercises, bodyweightKg: weight.kg, checkIns: input.checkIns, deloads }, config));

  // A running deload is the fix for stalls, so don't repeat them during it.
  const deloading = !!activeDeload(deloads, now);
  const seen = new Set<string>();
  const stalls: Recommendation[] = [];
  for (const ex of deloading ? [] : input.exercises) {
    const r = stallRule({ exerciseId: ex.id, exerciseName: ex.name, repMin: ex.repMin, repMax: ex.repMax, history: ex.history }, config);
    if (r && !seen.has(r.id)) {
      seen.add(r.id);
      stalls.push(r);
    }
  }
  recs.push(...(stalls.length > 2 ? [mergeStalls(stalls)] : stalls));

  // Judge the week's volume once it is nearly over (Saturday onwards).
  const daysIntoWeek = ((now.getDay() + 6) % 7) + 1;
  if (input.weekMuscleSets && daysIntoWeek >= 6) {
    recs.push(
      ...volumeRule(input.weekMuscleSets, profile.priorityMuscles, config, { label: 'this week', confidence: 'medium' }).filter((r) => r.priority <= 2),
    );
  }

  const bmr = mifflinStJeorBmr(stats);
  const guarded = applyGuardrails(
    recs.filter((r): r is Recommendation => r !== null),
    { bmr, maintenance: targets.maintenance, weightKg: weight.kg },
    config,
  );
  const sorted = sortRecommendations(guarded);
  const next = sorted.find((r) => r.nextAction);
  return { recommendations: sorted, targets, weightKg: weight.kg, ...(next && { next }) };
}

/** Several stalls at once read better as one card; each exercise page still shows its own fix. */
export function mergeStalls(stalls: readonly Recommendation[]): Recommendation {
  const names = stalls.map((s) => s.title.replace(/: stalled$/, ''));
  return {
    id: 'stall:several',
    category: 'training',
    priority: 2,
    confidence: stalls.some((s) => s.confidence === 'high') ? 'high' : 'medium',
    title: `${stalls.length} exercises stalled`,
    message: `${names.join(', ')} have not progressed in 3 sessions. Open each exercise for its fix. If you also feel run down, a deload week may help them all.`,
    because: stalls.map((s) => `${s.title.replace(/: stalled$/, '')}: ${s.because[1] ?? s.because[0]}`),
  };
}

/** The Today feed: the most relevant few (SPEC: 3–5). */
export function coachFeed(result: CoachResult, max = 5): Recommendation[] {
  return result.recommendations.slice(0, max);
}
