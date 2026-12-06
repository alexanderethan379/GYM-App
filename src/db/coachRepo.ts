import type { CoachConfig } from '../coach/config';
import type { CoachInput } from '../coach/engine';
import { countHardSets } from '../coach/rules/volume';
import type { ExerciseComparison } from '../coach/rules/fatigue';
import { nextDayIndex, planWeek, type WeekPlanDay } from '../domain/rotation';
import { addDays, startOfDay, startOfWeek } from '../lib/dates';
import { dayKey } from '../lib/format';
import { nowIso } from '../lib/ids';
import { cardioThisWeek, checkInsBetween } from './cardioRepo';
import { db, PROFILE_ID, type Lean80DB } from './db';
import { alive, exerciseHistory, lastCompletedDayId } from './repo';
import type { Exercise, Profile, Programme, WorkoutSet } from './types';

export interface CoachData {
  input: CoachInput;
  week: WeekPlanDay[];
}

/**
 * Gathers everything the pure coach engine needs from the database. All the
 * decisions happen in src/coach; this only reads.
 */
export async function loadCoachInput(
  profile: Profile,
  programme: Programme | undefined,
  exercises: Map<string, Exercise>,
  config: CoachConfig,
  now: Date,
  database: Lean80DB = db,
): Promise<CoachData> {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const weekStart = startOfWeek(now);
  const since = addDays(today, -(config.adaptive.minDays + 2));

  const [foodEntries, weighIns, recentSessions, cardio, checkIns, measurements] = await Promise.all([
    database.foodEntries.where('at').between(since.toISOString(), tomorrow.toISOString()).toArray(),
    database.weighIns.orderBy('at').toArray(),
    database.sessions.where('at').aboveOrEqual(addDays(weekStart, -14).toISOString()).toArray(),
    cardioThisWeek(now, database),
    checkInsBetween(dayKey(addDays(today, -6)), dayKey(today), database),
    database.measurements.where('at').aboveOrEqual(addDays(today, -120).toISOString()).toArray(),
  ]);
  const sessions = recentSessions.filter(alive).sort((a, b) => a.at.localeCompare(b.at));
  const sessionsToday = sessions.filter((s) => new Date(s.at) >= today && new Date(s.at) < tomorrow);

  // This week's plan from the rotation.
  const lastDay = programme ? await lastCompletedDayId(programme.id, database) : undefined;
  const days = programme?.days ?? [];
  const week = planWeek({
    weekStart,
    today,
    days,
    nextIndex: nextDayIndex(
      days.map((d) => d.id),
      lastDay,
    ),
    restDays: profile.restDays ?? [0],
    sessions: sessions.filter((s) => new Date(s.at) >= weekStart),
  });
  const todayPlan = week.find((d) => startOfDay(d.date).getTime() === today.getTime());

  // Stall checks for every exercise in the programme.
  const slots = programme?.days.flatMap((d) => d.exercises) ?? [];
  const seen = new Set<string>();
  const coachExercises: CoachInput['exercises'][number][] = [];
  for (const slot of slots) {
    const ex = exercises.get(slot.exerciseId);
    if (!ex || seen.has(ex.id)) continue;
    seen.add(ex.id);
    coachExercises.push({ id: ex.id, name: ex.name, repMin: slot.repMin, repMax: slot.repMax, history: await exerciseHistory(ex.id, database) });
  }

  // Latest finished session vs the time before, for the fatigue check.
  const lastFinished = [...sessions].reverse().find((s) => s.finishedAt && new Date(s.at) < today);
  let lastSession: CoachInput['lastSession'];
  if (lastFinished) {
    const sets = (await database.sets.where('sessionId').equals(lastFinished.id).toArray()).filter(alive);
    const exIds = [...new Set(sets.map((s) => s.exerciseId))];
    const comparisons: ExerciseComparison[] = [];
    for (const id of exIds) {
      const history = coachExercises.find((e) => e.id === id)?.history ?? (await exerciseHistory(id, database));
      const i = history.findIndex((h) => h.sessionId === lastFinished.id);
      const prev = i > 0 ? history[i - 1] : undefined;
      if (!prev) continue;
      comparisons.push({ name: exercises.get(id)?.name ?? 'Exercise', sets: history[i]!.sets, previous: prev.sets });
    }
    lastSession = { at: lastFinished.at, dayName: lastFinished.dayName, exercises: comparisons };
  }

  // Hard sets per muscle this week.
  const weekSets = (await database.sets.where('at').aboveOrEqual(weekStart.toISOString()).toArray()).filter(alive);
  const byEx = new Map<string, WorkoutSet[]>();
  for (const s of weekSets) byEx.set(s.exerciseId, [...(byEx.get(s.exerciseId) ?? []), s]);
  const weekMuscleSets = countHardSets(
    [...byEx.entries()].map(([id, sets]) => ({
      muscles: { primary: exercises.get(id)?.primaryMuscles ?? [], secondary: exercises.get(id)?.secondaryMuscles ?? [] },
      sets,
    })),
    config,
  );

  const input: CoachInput = {
    now,
    profile: {
      sex: profile.sex,
      age: profile.age,
      heightCm: profile.heightCm,
      activityFactor: profile.activityFactor,
      wakeTime: profile.wakeTime,
      bedTime: profile.bedTime,
      unavailable: profile.unavailable,
      priorityMuscles: profile.priorityMuscles,
      dailyStepTarget: profile.dailyStepTarget,
      startWeightKg: profile.startWeightKg,
      ...(profile.calorieTargetKcal !== undefined && { calorieTargetKcal: profile.calorieTargetKcal }),
      ...(profile.calorieTargetSetAt && { calorieTargetSetAt: profile.calorieTargetSetAt }),
    },
    foodEntries: foodEntries.filter(alive),
    weighIns: weighIns.filter(alive),
    sessionsToday: sessionsToday.map((s) => ({ at: s.at, ...(s.finishedAt && { finishedAt: s.finishedAt }) })),
    ...(todayPlan && todayPlan.focus !== 'rest' && !todayPlan.logged && { todayWorkout: { name: todayPlan.name } }),
    week: week.map((d) => ({ date: d.date, focus: d.focus, name: d.name })),
    cardio,
    checkIns: checkIns.map((c) => ({
      day: c.day,
      ...(c.sleepHours !== undefined && { sleepHours: c.sleepHours }),
      ...(c.steps !== undefined && { steps: c.steps }),
      ...(c.energy !== undefined && { energy: c.energy }),
    })),
    ...(lastSession && { lastSession }),
    exercises: coachExercises,
    weekMuscleSets,
    measurements: measurements.filter(alive).map((m) => ({ at: m.at, ...(m.waistCm !== undefined && { waistCm: m.waistCm }) })),
    deloads: profile.deloads ?? [],
  };
  return { input, week };
}

/** Applies a calorie change proposed by the coach and records it in the history. */
export async function setCalorieTarget(kcal: number, fromKcal: number, reason: string, database: Lean80DB = db): Promise<void> {
  const profile = await database.profile.get(PROFILE_ID);
  if (!profile) return;
  const at = nowIso();
  await database.profile.update(PROFILE_ID, {
    calorieTargetKcal: Math.round(kcal),
    calorieTargetSetAt: at,
    calorieHistory: [...(profile.calorieHistory ?? []), { at, fromKcal, toKcal: Math.round(kcal), reason }],
    updatedAt: at,
  });
}

/** Goes back to the starting formula (BMR × activity + surplus). */
export async function clearCalorieTarget(database: Lean80DB = db): Promise<void> {
  const profile = await database.profile.get(PROFILE_ID);
  if (!profile) return;
  const { calorieTargetKcal: _k, calorieTargetSetAt: _s, ...rest } = profile;
  await database.profile.put({ ...rest, updatedAt: nowIso() });
}

/** Starts a deload week today (or replaces the current one), so session targets drop and stall flags pause. */
export async function startDeload(days: number, now: Date = new Date(), database: Lean80DB = db): Promise<void> {
  const profile = await database.profile.get(PROFILE_ID);
  if (!profile) return;
  const today = startOfDay(now);
  const period = { start: dayKey(today), end: dayKey(addDays(today, Math.max(1, days) - 1)) };
  const kept = (profile.deloads ?? []).filter((p) => p.end < period.start);
  await database.profile.update(PROFILE_ID, { deloads: [...kept, period], updatedAt: nowIso() });
}

/** Ends a running deload today: it stays in the history, finishing yesterday. */
export async function endDeload(now: Date = new Date(), database: Lean80DB = db): Promise<void> {
  const profile = await database.profile.get(PROFILE_ID);
  if (!profile?.deloads?.length) return;
  const today = dayKey(now);
  const yesterday = dayKey(addDays(startOfDay(now), -1));
  const deloads = profile.deloads
    .map((p) => (p.start <= today && today <= p.end ? { ...p, end: yesterday } : p))
    .filter((p) => p.end >= p.start);
  await database.profile.update(PROFILE_ID, { deloads, updatedAt: nowIso() });
}
