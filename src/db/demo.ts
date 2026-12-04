import { addDays, startOfDay } from '../lib/dates';
import { baseRecord } from '../lib/ids';
import { db, type Lean80DB } from './db';
import { defaultExercises, defaultProgramme } from './seed';
import type { Equipment, Exercise, Programme, Session, WeighIn, WorkoutSet } from './types';

/** Small deterministic PRNG so demo data is the same every time. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const START_WEIGHTS: Record<string, number> = {
  'ex-incline-db-press': 26,
  'ex-pec-deck': 55,
  'ex-decline-press': 60,
  'ex-cable-lateral': 7.5,
  'ex-cable-front-raise': 10,
  'ex-sa-pushdown': 15,
  'ex-overhead-ext': 20,
  'ex-wide-pulldown': 60,
  'ex-close-pulldown': 60,
  'ex-rear-delt-fly': 7.5,
  'ex-close-row': 60,
  'ex-wide-row': 55,
  'ex-hammer-curl': 16,
  'ex-preacher-curl': 30,
  'ex-leg-extension': 50,
  'ex-ham-curl': 45,
  'ex-calf-raise': 80,
  'ex-rdl': 80,
  'ex-leg-press': 140,
  'ex-abductor': 60,
  'ex-hack-squat': 80,
  'ex-hip-thrust': 70,
  'ex-cable-crunch': 40,
  'ex-kb-side-bend': 16,
};

/** Exercises that deliberately stall in the demo so the coach has something to flag. */
const STALLERS = new Set(['ex-decline-press']);

const INCREMENT: Record<Equipment, number> = {
  barbell: 2.5,
  dumbbell: 2,
  machine: 5,
  cable: 2.5,
  bodyweight: 2.5,
  kettlebell: 4,
  other: 2.5,
};

export interface DemoData {
  sessions: Session[];
  sets: WorkoutSet[];
  weighIns: WeighIn[];
}

/**
 * 21 days ending yesterday: daily weigh-ins drifting up ~0.2 kg/week, and a
 * 6-day PPL rotation (Sunday off) progressing with double progression.
 */
export function generateDemoData(
  now: Date,
  programme: Programme = defaultProgramme(now),
  exercises: Exercise[] = defaultExercises(now),
  blockId = 'block-current',
  days = 21,
): DemoData {
  const rand = mulberry32(80);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const today = startOfDay(now);
  const first = addDays(today, -days);

  const weighIns: WeighIn[] = [];
  const sessions: Session[] = [];
  const sets: WorkoutSet[] = [];

  // Per-exercise double-progression state.
  const state = new Map<string, { kg: number; reps: number[] }>();
  let dayIndex = 0;

  for (let i = 0; i < days; i++) {
    const date = addDays(first, i);

    // Weigh-in at 07:30 (skip ~1 in 10 days, like real life).
    if (rand() > 0.1 || i >= days - 3) {
      const trend = 72.2 + (i * 0.2) / 7;
      const noise = (rand() - 0.5) * 0.5;
      const at = new Date(date);
      at.setHours(7, 30, 0, 0);
      weighIns.push({ ...baseRecord(at), at: at.toISOString(), kg: Math.round((trend + noise) * 10) / 10 });
    }

    if (date.getDay() === 0) continue; // Sunday rest

    const day = programme.days[dayIndex % programme.days.length]!;
    dayIndex++;
    const start = new Date(date);
    // Thursday is a work day (14:00–20:00), so train in the morning.
    start.setHours(date.getDay() === 4 ? 10 : 16, 30, 0, 0);
    const session: Session = {
      ...baseRecord(start),
      at: start.toISOString(),
      finishedAt: new Date(start.getTime() + 70 * 60_000).toISOString(),
      programmeId: programme.id,
      dayId: day.id,
      dayName: day.name,
      blockId,
    };
    sessions.push(session);

    let minute = 0;
    for (const slot of day.exercises) {
      const ex = byId.get(slot.exerciseId);
      if (!ex) continue;
      let st = state.get(ex.id);
      if (!st) {
        st = {
          kg: START_WEIGHTS[ex.id] ?? 20,
          reps: Array.from({ length: slot.sets }, (_, k) => Math.max(slot.repMin, slot.repMax - 2 - k)),
        };
      } else if (st.reps.every((r) => r >= slot.repMax) && !STALLERS.has(ex.id)) {
        st = { kg: st.kg + INCREMENT[ex.equipment], reps: st.reps.map(() => slot.repMin + 1) };
      } else if (STALLERS.has(ex.id)) {
        st = { kg: st.kg, reps: st.reps.map((r, k) => (rand() > 0.5 ? r : Math.max(slot.repMin, r - (k % 2)))) };
      } else {
        // Add a rep to the weakest set most sessions.
        const reps = [...st.reps];
        const weakest = reps.indexOf(Math.min(...reps));
        if (rand() > 0.25) reps[weakest] = Math.min(slot.repMax, reps[weakest]! + 1);
        if (rand() > 0.6) reps[0] = Math.min(slot.repMax, reps[0]! + 1);
        st = { kg: st.kg, reps };
      }
      state.set(ex.id, st);

      st.reps.forEach((reps, order) => {
        minute += 3;
        const at = new Date(start.getTime() + minute * 60_000);
        sets.push({
          ...baseRecord(at),
          sessionId: session.id,
          exerciseId: ex.id,
          at: at.toISOString(),
          order,
          reps,
          load: { kind: 'kg', kg: st.kg },
          rir: order === st.reps.length - 1 ? 0 : 1,
        });
      });
    }
  }

  return { sessions, sets, weighIns };
}

/** Replaces all workouts and weigh-ins with demo data. Profile and programme are kept. */
export async function loadDemoData(database: Lean80DB = db, now = new Date()): Promise<DemoData> {
  const programme = (await database.programmes.get('prog-ppl')) ?? defaultProgramme(now);
  const exercises = await database.exercises.toArray();
  const data = generateDemoData(now, programme, exercises.length ? exercises : defaultExercises(now));
  await database.transaction('rw', [database.sessions, database.sets, database.weighIns], async () => {
    await Promise.all([database.sessions.clear(), database.sets.clear(), database.weighIns.clear()]);
    await database.sessions.bulkPut(data.sessions);
    await database.sets.bulkPut(data.sets);
    await database.weighIns.bulkPut(data.weighIns);
  });
  return data;
}

/** Deletes everything, including settings, and starts fresh. */
export async function resetAllData(database: Lean80DB = db): Promise<void> {
  await database.delete();
  await database.open();
}
