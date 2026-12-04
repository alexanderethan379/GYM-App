import { addDays, startOfDay } from '../lib/dates';
import { baseRecord } from '../lib/ids';
import { db, type Lean80DB } from './db';
import { defaultExercises, defaultProgramme } from './seed';
import { macrosForGrams, type Quantity } from '../domain/nutrition';
import { ensureStarterFoods } from './nutritionRepo';
import { clearCalorieTarget } from './coachRepo';
import { starterFoods } from './starterFoods';
import type { CardioSession, CheckIn, Equipment, Exercise, Food, FoodEntry, Programme, SavedMeal, Session, WeighIn, WorkoutSet } from './types';
import { dayKey } from '../lib/format';
import { estimateCardioKcal } from '../domain/cardio';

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
  foodEntries: FoodEntry[];
  savedMeals: SavedMeal[];
  cardio: CardioSession[];
  checkIns: CheckIn[];
}

/**
 * 21 days ending yesterday: daily weigh-ins drifting up ~0.3 kg/week (a bit
 * fast, so the adaptive coach has something to say), a 6-day PPL rotation
 * (Sunday off) progressing with double progression, 3 cardio sessions a week
 * except this week, and daily sleep/steps check-ins. The last session shows
 * a dip on two exercises and last night's sleep was short, so the fatigue
 * check fires too.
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
  let lastSessionDay = days - 1;
  while (lastSessionDay > 0 && addDays(first, lastSessionDay).getDay() === 0) lastSessionDay--;

  for (let i = 0; i < days; i++) {
    const date = addDays(first, i);

    // Weigh-in at 07:30 (skip ~1 in 10 days, like real life).
    if (rand() > 0.1 || i >= days - 3) {
      const trend = 72.2 + (i * 0.3) / 7;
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
      const prev = st;
      if (i === lastSessionDay && prev && day.exercises.indexOf(slot) < 2) {
        // A flat day: one rep down on every set at the same weight.
        st = { kg: prev.kg, reps: prev.reps.map((r) => Math.max(1, r - 1)) };
      } else if (!st) {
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

  const { foodEntries, savedMeals } = generateDemoFood(now, sessions, starterFoods(now), days);
  const { cardio, checkIns } = generateDemoCardioAndCheckIns(now, sessions, days);
  return { sessions, sets, weighIns, foodEntries, savedMeals, cardio, checkIns };
}

/**
 * Cardio: Zone 2 three times a week (incline walk after push, bike after
 * pull, walk on Saturday), none yet this week so the catch-up plan shows.
 * Check-ins: 6.5–8.5 h sleep and 7–12k steps, with a short night last night.
 */
export function generateDemoCardioAndCheckIns(
  now: Date,
  sessions: Session[],
  days = 21,
): { cardio: CardioSession[]; checkIns: CheckIn[] } {
  const rand = mulberry32(120);
  const today = startOfDay(now);
  const first = addDays(today, -days);
  const thisWeek = addDays(today, -((today.getDay() + 6) % 7));
  const cardio: CardioSession[] = [];
  const checkIns: CheckIn[] = [];
  const plan: Record<number, [type: string, km: number]> = { 1: ['incline walk', 3.2], 3: ['bike', 14], 6: ['walk', 3.8] };

  for (let i = 0; i < days; i++) {
    const date = addDays(first, i);
    const c = plan[date.getDay()];
    if (c && date < thisWeek) {
      const session = sessions.find((s) => startOfDay(new Date(s.at)).getTime() === date.getTime());
      const at = session?.finishedAt ? new Date(session.finishedAt) : new Date(new Date(date).setHours(10, 0, 0, 0));
      const minutes = 40;
      cardio.push({
        ...baseRecord(at),
        at: at.toISOString(),
        type: c[0],
        minutes,
        km: c[1],
        avgHr: 128 + Math.floor(rand() * 10),
        intensity: 'zone2',
        kcal: estimateCardioKcal(c[0], 'zone2', minutes, 72.5),
      });
    }
    const at = new Date(new Date(date).setHours(8, 0, 0, 0));
    checkIns.push({
      ...baseRecord(at),
      day: dayKey(date),
      sleepHours: Math.round((6.5 + rand() * 2) * 4) / 4,
      steps: Math.round((7000 + rand() * 5000) / 100) * 100,
      creatine: true,
    });
  }
  // Last night: a short one.
  const at = new Date(new Date(today).setHours(8, 0, 0, 0));
  checkIns.push({ ...baseRecord(at), day: dayKey(today), sleepHours: 5.5, creatine: true });
  return { cardio, checkIns };
}

type Item = [foodId: string, amount: number, unit?: Quantity['unit']];

const BREAKFAST: Item[] = [
  ['food-oats', 80],
  ['food-milk-semi', 1, 'serving'],
  ['food-whey', 1, 'serving'],
  ['food-banana', 1, 'unit'],
];
const LUNCHES: Item[][] = [
  [['food-chicken-cooked', 120], ['food-rice-cooked', 350], ['food-broccoli', 1, 'serving'], ['food-olive-oil', 1, 'unit']],
  [['food-salmon', 1, 'unit'], ['food-potato', 300], ['food-broccoli', 1, 'serving']],
  [['food-wrap', 2, 'unit'], ['food-chicken-cooked', 100], ['food-cheddar', 1, 'serving'], ['food-apple', 1, 'unit']],
];
const PRE_WORKOUT: Item[][] = [
  [['food-bagel', 1, 'unit'], ['food-honey', 1, 'unit'], ['food-banana', 1, 'unit']],
  [['food-rice-cakes', 4, 'unit'], ['food-peanut-butter', 1, 'unit'], ['food-banana', 1, 'unit']],
];
const DINNERS: Item[][] = [
  [['food-beef-mince-5', 150], ['food-pasta-dry', 120], ['food-cheddar', 1, 'serving']],
  [['food-chicken-raw', 160], ['food-rice-dry', 110], ['food-broccoli', 1, 'serving'], ['food-olive-oil', 1, 'unit']],
  [['food-eggs', 3, 'unit'], ['food-bread-wholemeal', 3, 'unit'], ['food-tuna', 1, 'serving']],
];
const EVENING: Item[] = [
  ['food-greek-yoghurt', 200],
  ['food-granola', 1, 'serving'],
  ['food-berries', 1, 'serving'],
  ['food-peanut-butter', 1, 'unit'],
];

/**
 * 4–5 meals a day timed around each session: breakfast at 08:00, lunch,
 * a carb snack ~2 h before training, dinner after, and an evening protein
 * snack most days. Today is filled in up to `now`.
 */
export function generateDemoFood(
  now: Date,
  sessions: Session[],
  foods: Food[],
  days = 21,
): { foodEntries: FoodEntry[]; savedMeals: SavedMeal[] } {
  const rand = mulberry32(2026);
  const byId = new Map(foods.map((f) => [f.id, f]));
  const today = startOfDay(now);
  const first = addDays(today, -days);
  const sessionByDay = new Map(sessions.map((s) => [startOfDay(new Date(s.at)).getTime(), s]));
  const entries: FoodEntry[] = [];

  const usual: SavedMeal = {
    ...baseRecord(first),
    id: 'meal-usual-breakfast',
    name: 'Usual breakfast',
    favourite: true,
    items: BREAKFAST.map(([foodId, amount, unit = 'g']) => {
      const f = byId.get(foodId)!;
      const grams = unit === 'g' ? amount : amount * (unit === 'serving' ? f.servingG! : f.unitG!);
      return { kind: 'food' as const, foodId, grams, quantity: { amount, unit } };
    }),
  };

  const add = (items: Item[], at: Date, savedMealId?: string): void => {
    if (at > now) return;
    for (const [foodId, amount, unit = 'g'] of items) {
      const f = byId.get(foodId);
      if (!f) continue;
      const grams = unit === 'g' ? amount : amount * (unit === 'serving' ? f.servingG! : f.unitG!);
      entries.push({
        ...baseRecord(at),
        at: at.toISOString(),
        source: savedMealId ? 'meal' : 'food',
        foodId,
        name: f.name,
        grams,
        quantity: { amount, unit },
        ...macrosForGrams(f.per100g, grams),
        ...(savedMealId && { savedMealId }),
      });
    }
  };
  const time = (date: Date, h: number, m: number): Date => {
    const d = new Date(date);
    d.setHours(h, m, 0, 0);
    return d;
  };
  const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)]!;

  for (let i = 0; i <= days; i++) {
    const date = addDays(first, i);
    const session = sessionByDay.get(date.getTime());
    const jitter = (): number => Math.floor(rand() * 20);

    add(BREAKFAST, time(date, 8, jitter()), usual.id);

    if (session) {
      const start = new Date(session.at);
      const startH = start.getHours();
      if (startH >= 13) {
        add([...pick(LUNCHES), ['food-orange-juice', 1, 'serving']], time(date, 12, 15 + jitter()));
        add(pick(PRE_WORKOUT), new Date(start.getTime() - (110 + jitter()) * 60_000));
        add(pick(DINNERS), time(date, 18, 20 + jitter()));
      } else {
        // Morning session (work afternoon): breakfast is the pre-workout meal.
        add(pick(DINNERS), time(date, 12, 30 + jitter()));
        add(pick(PRE_WORKOUT), time(date, 16, 0 + jitter()));
        add(pick(LUNCHES), time(date, 20, 30 + jitter()));
      }
    } else {
      add([...pick(LUNCHES), ['food-orange-juice', 1, 'serving']], time(date, 13, jitter()));
      add(pick(DINNERS), time(date, 19, jitter()));
    }
    if (rand() > 0.2) add(EVENING, time(date, 21, 15 + jitter()));
  }
  return { foodEntries: entries, savedMeals: [usual] };
}

/** Replaces workouts, weigh-ins, food diary and saved meals with demo data. Profile, programme and foods are kept. */
export async function loadDemoData(database: Lean80DB = db, now = new Date()): Promise<DemoData> {
  const programme = (await database.programmes.get('prog-ppl')) ?? defaultProgramme(now);
  const exercises = await database.exercises.toArray();
  const data = generateDemoData(now, programme, exercises.length ? exercises : defaultExercises(now));
  await ensureStarterFoods(database, now);
  const tables = [
    database.sessions,
    database.sets,
    database.weighIns,
    database.foodEntries,
    database.savedMeals,
    database.foods,
    database.cardio,
    database.checkIns,
  ];
  await database.transaction('rw', tables, async () => {
    await Promise.all([
      database.sessions.clear(),
      database.sets.clear(),
      database.weighIns.clear(),
      database.foodEntries.clear(),
      database.savedMeals.clear(),
      database.cardio.clear(),
      database.checkIns.clear(),
    ]);
    await database.sessions.bulkPut(data.sessions);
    await database.sets.bulkPut(data.sets);
    await database.weighIns.bulkPut(data.weighIns);
    await database.foodEntries.bulkPut(data.foodEntries);
    await database.savedMeals.bulkPut(data.savedMeals);
    await database.cardio.bulkPut(data.cardio);
    await database.checkIns.bulkPut(data.checkIns);
    // Recents and favourites follow the demo diary.
    const lastUsed = new Map<string, { at: string; n: number; q?: Quantity }>();
    for (const e of data.foodEntries) {
      if (!e.foodId) continue;
      const cur = lastUsed.get(e.foodId);
      lastUsed.set(e.foodId, { at: e.at, n: (cur?.n ?? 0) + 1, ...(e.quantity && { q: e.quantity }) });
    }
    for (const [id, u] of lastUsed) {
      await database.foods.update(id, { lastUsedAt: u.at, useCount: u.n, ...(u.q && { lastQuantity: u.q }) });
    }
    await database.foods.bulkUpdate(
      ['food-greek-yoghurt', 'food-whey'].map((key) => ({ key, changes: { favourite: true } })),
    );
  });
  // Start the demo from the formula target so the adaptive coach can propose a change.
  await clearCalorieTarget(database);
  return data;
}

/** Deletes everything, including settings, and starts fresh. */
export async function resetAllData(database: Lean80DB = db): Promise<void> {
  await database.delete();
  await database.open();
}
