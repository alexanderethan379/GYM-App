import type { CoachConfig } from '../coach/config';
import { buildWeeklyReview, type ReviewInput, type WeeklyReview } from '../coach/review';
import { countHardSets } from '../coach/rules/volume';
import { addDays, startOfDay } from '../lib/dates';
import { dayKey } from '../lib/format';
import { baseRecord, nowIso } from '../lib/ids';
import { cardioBetween, checkInsBetween } from './cardioRepo';
import { db, PROFILE_ID, type Lean80DB } from './db';
import { alive, exerciseHistory } from './repo';
import type { WeeklyReviewRecord, WorkoutSet } from './types';

/** Reads everything the weekly review needs for the week starting `weekStart` (a Monday). */
export async function loadReviewInput(weekStart: Date, now: Date, config: CoachConfig, database: Lean80DB = db): Promise<ReviewInput> {
  const start = startOfDay(weekStart);
  const end = addDays(start, 7);
  const profile = (await database.profile.get(PROFILE_ID))!;
  const programme = profile.activeProgrammeId ? await database.programmes.get(profile.activeProgrammeId) : undefined;
  const foodFrom = addDays(start, -(config.adaptive.minDays + 2));

  const [foodEntries, weighIns, sessions, sets, cardio, checkIns, exercises] = await Promise.all([
    database.foodEntries.where('at').between(foodFrom.toISOString(), end.toISOString()).toArray(),
    database.weighIns.orderBy('at').toArray(),
    database.sessions.where('at').between(start.toISOString(), end.toISOString()).toArray(),
    database.sets.where('at').between(start.toISOString(), end.toISOString()).toArray(),
    cardioBetween(start, end, database),
    checkInsBetween(dayKey(start), dayKey(addDays(start, 6)), database),
    database.exercises.toArray(),
  ]);
  const liveSessions = sessions.filter(alive);
  const sessionIds = new Set(liveSessions.map((s) => s.id));
  const weekSets = sets.filter((s) => alive(s) && sessionIds.has(s.sessionId));
  const exById = new Map(exercises.map((e) => [e.id, e]));
  const byEx = new Map<string, WorkoutSet[]>();
  for (const s of weekSets) byEx.set(s.exerciseId, [...(byEx.get(s.exerciseId) ?? []), s]);

  const reviewExercises: ReviewInput['exercises'][number][] = [];
  for (const id of byEx.keys()) {
    reviewExercises.push({ id, name: exById.get(id)?.name ?? 'Exercise', history: await exerciseHistory(id, database) });
  }

  return {
    weekStart: start,
    now,
    profile: {
      sex: profile.sex,
      age: profile.age,
      heightCm: profile.heightCm,
      activityFactor: profile.activityFactor,
      startWeightKg: profile.startWeightKg,
      restDays: profile.restDays ?? [0],
      priorityMuscles: profile.priorityMuscles,
      ...(profile.calorieTargetKcal !== undefined && { calorieTargetKcal: profile.calorieTargetKcal }),
      ...(profile.calorieTargetSetAt && { calorieTargetSetAt: profile.calorieTargetSetAt }),
    },
    plannedSessions: programme?.daysPerWeek ?? 6,
    foodEntries: foodEntries.filter(alive),
    weighIns: weighIns.filter(alive),
    sessions: liveSessions.map((s) => ({ id: s.id, at: s.at, dayName: s.dayName, ...(s.finishedAt && { finishedAt: s.finishedAt }) })),
    exercises: reviewExercises,
    muscleSets: countHardSets(
      [...byEx.entries()].map(([id, s]) => ({
        muscles: { primary: exById.get(id)?.primaryMuscles ?? [], secondary: exById.get(id)?.secondaryMuscles ?? [] },
        sets: s,
      })),
      config,
    ),
    cardio,
    checkIns,
  };
}

export async function getReview(weekStart: string, database: Lean80DB = db): Promise<WeeklyReviewRecord | undefined> {
  const r = await database.reviews.where('weekStart').equals(weekStart).first();
  return r && alive(r) ? r : undefined;
}

/**
 * Builds the review for a week. Finished weeks are saved, so the review
 * keeps what the coach said at the time; the saved copy is refreshed while
 * the week is still open (its Sunday) and then left alone.
 */
export async function generateReview(
  weekStart: Date,
  now: Date,
  config: CoachConfig,
  database: Lean80DB = db,
): Promise<{ review: WeeklyReview; record?: WeeklyReviewRecord }> {
  const key = dayKey(weekStart);
  const saved = await getReview(key, database);
  const weekOver = now >= addDays(startOfDay(weekStart), 7);
  if (saved && weekOver && saved.updatedAt >= addDays(startOfDay(weekStart), 7).toISOString()) return { review: saved.review, record: saved };
  const review = buildWeeklyReview(await loadReviewInput(weekStart, now, config, database), config);
  if (!review.complete) return { review, ...(saved && { record: saved }) };
  const record: WeeklyReviewRecord = saved
    ? { ...saved, review, summary: review.summary, updatedAt: now.toISOString() }
    : { ...baseRecord(now), weekStart: key, review, summary: review.summary };
  await database.reviews.put(record);
  return { review, record };
}

export async function markReviewSeen(weekStart: string, database: Lean80DB = db): Promise<void> {
  const r = await getReview(weekStart, database);
  if (r && !r.seenAt) await database.reviews.update(r.id, { seenAt: nowIso(), updatedAt: nowIso() });
}

export async function listReviews(database: Lean80DB = db): Promise<WeeklyReviewRecord[]> {
  return (await database.reviews.orderBy('weekStart').reverse().toArray()).filter(alive);
}
