import type { ParsedSet } from '../domain/parser';
import type { ExerciseSession } from '../domain/strength';
import { baseRecord, nowIso } from '../lib/ids';
import { db, PROFILE_ID, type Lean80DB } from './db';
import { ensureStarterFoods } from './nutritionRepo';
import { defaultExercises, defaultProfile, defaultProgramme, originalProgramme } from './seed';
import type { Block, Exercise, Profile, Programme, ProgrammeDay, Session, WeighIn, WorkoutSet } from './types';

const alive = <T extends { deletedAt?: string }>(r: T): boolean => !r.deletedAt;

/** First run: create the profile, exercise library, programme and a block. */
export async function ensureSeeded(database: Lean80DB = db): Promise<void> {
  await database.transaction('rw', [database.profile, database.exercises, database.programmes, database.blocks], async () => {
    if (await database.profile.get(PROFILE_ID)) return;
    const now = new Date();
    await database.profile.put(defaultProfile(now));
    await database.exercises.bulkPut(defaultExercises(now));
    await database.programmes.bulkPut([defaultProgramme(now), originalProgramme(now)]);
    const block: Block = {
      ...baseRecord(now),
      id: 'block-current',
      name: 'Revised PPL (higher volume)',
      startDate: now.toISOString().slice(0, 10),
    };
    await database.blocks.put(block);
  });
  await ensureStarterFoods(database);
}

export async function getProfile(database: Lean80DB = db): Promise<Profile> {
  const p = await database.profile.get(PROFILE_ID);
  if (p) return p;
  await ensureSeeded(database);
  return (await database.profile.get(PROFILE_ID))!;
}

export async function updateProfile(patch: Partial<Profile>, database: Lean80DB = db): Promise<void> {
  await database.profile.update(PROFILE_ID, { ...patch, updatedAt: nowIso() });
}

/* ---------- Programmes & exercises ---------- */

export async function saveProgramme(programme: Programme, database: Lean80DB = db): Promise<void> {
  await database.programmes.put({ ...programme, updatedAt: nowIso() });
}

export async function createExercise(
  data: Omit<Exercise, 'id' | 'createdAt' | 'updatedAt'>,
  database: Lean80DB = db,
): Promise<Exercise> {
  const ex: Exercise = { ...baseRecord(), ...data };
  await database.exercises.put(ex);
  return ex;
}

/* ---------- Sessions & sets ---------- */

export async function lastCompletedDayId(programmeId: string, database: Lean80DB = db): Promise<string | undefined> {
  const sessions = await database.sessions.orderBy('at').reverse().toArray();
  return sessions.find((s) => alive(s) && s.programmeId === programmeId && s.finishedAt)?.dayId;
}

export async function openSession(database: Lean80DB = db): Promise<Session | undefined> {
  const sessions = await database.sessions.orderBy('at').reverse().limit(5).toArray();
  return sessions.find((s) => alive(s) && !s.finishedAt);
}

export async function startSession(
  programme: Programme | undefined,
  day: ProgrammeDay | undefined,
  blockId: string | undefined,
  database: Lean80DB = db,
): Promise<Session> {
  const session: Session = {
    ...baseRecord(),
    at: nowIso(),
    dayName: day?.name ?? 'Freestyle',
    ...(programme && { programmeId: programme.id }),
    ...(day && { dayId: day.id }),
    ...(blockId && { blockId }),
  };
  await database.sessions.put(session);
  return session;
}

export async function finishSession(sessionId: string, database: Lean80DB = db): Promise<void> {
  const now = nowIso();
  await database.sessions.update(sessionId, { finishedAt: now, updatedAt: now });
}

export async function deleteSession(sessionId: string, database: Lean80DB = db): Promise<void> {
  const now = nowIso();
  await database.transaction('rw', database.sessions, database.sets, async () => {
    await database.sessions.update(sessionId, { deletedAt: now, updatedAt: now });
    await database.sets.where('sessionId').equals(sessionId).modify({ deletedAt: now, updatedAt: now });
  });
}

export async function addSets(
  sessionId: string,
  exerciseId: string,
  parsed: ParsedSet[],
  database: Lean80DB = db,
): Promise<WorkoutSet[]> {
  const existing = await database.sets.where('sessionId').equals(sessionId).toArray();
  let order = existing.filter((s) => s.exerciseId === exerciseId && alive(s)).length;
  const now = new Date();
  const rows: WorkoutSet[] = parsed.map((p) => ({
    ...baseRecord(now),
    sessionId,
    exerciseId,
    at: now.toISOString(),
    order: order++,
    reps: p.reps,
    load: p.load,
    ...(p.rir !== undefined && { rir: p.rir }),
    ...(p.rpe !== undefined && { rpe: p.rpe }),
  }));
  await database.sets.bulkPut(rows);
  return rows;
}

export async function updateSet(id: string, patch: Partial<WorkoutSet>, database: Lean80DB = db): Promise<void> {
  await database.sets.update(id, { ...patch, updatedAt: nowIso() });
}

export async function deleteSet(id: string, database: Lean80DB = db): Promise<void> {
  const now = nowIso();
  await database.sets.update(id, { deletedAt: now, updatedAt: now });
}

/** All sessions for an exercise, oldest first, with their working sets. */
export async function exerciseHistory(exerciseId: string, database: Lean80DB = db): Promise<ExerciseSession[]> {
  const sets = (await database.sets.where('exerciseId').equals(exerciseId).toArray()).filter(alive);
  const sessionIds = [...new Set(sets.map((s) => s.sessionId))];
  const sessions = (await database.sessions.bulkGet(sessionIds)).filter(
    (s): s is Session => !!s && alive(s),
  );
  return sessions
    .map((session) => ({
      sessionId: session.id,
      at: session.at,
      sets: sets.filter((s) => s.sessionId === session.id).sort((a, b) => a.order - b.order),
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
}

/* ---------- Weigh-ins ---------- */

export async function addWeighIn(kg: number, at: Date, notes?: string, database: Lean80DB = db): Promise<WeighIn> {
  const w: WeighIn = { ...baseRecord(), at: at.toISOString(), kg, ...(notes && { notes }) };
  await database.weighIns.put(w);
  return w;
}

export async function deleteWeighIn(id: string, database: Lean80DB = db): Promise<void> {
  const now = nowIso();
  await database.weighIns.update(id, { deletedAt: now, updatedAt: now });
}

export async function latestBodyweight(database: Lean80DB = db): Promise<number | undefined> {
  const recent = await database.weighIns.orderBy('at').reverse().limit(10).toArray();
  return recent.find(alive)?.kg;
}

export { alive };
