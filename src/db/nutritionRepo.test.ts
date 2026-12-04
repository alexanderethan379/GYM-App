import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { groupIntoMeals, sumMacros } from '../domain/nutrition';
import { Lean80DB } from './db';
import { generateDemoData, loadDemoData } from './demo';
import {
  cacheSearch,
  createFood,
  deleteEntry,
  ensureStarterFoods,
  entriesForDay,
  findFoodByBarcode,
  getCachedSearch,
  logFood,
  logManual,
  logMeal,
  mealItemsFromEntries,
  resolveMeal,
  restoreEntry,
  saveMeal,
  toggleFavourite,
  updateEntry,
  upsertOffFood,
} from './nutritionRepo';
import { ensureSeeded } from './repo';

let database: Lean80DB;

beforeEach(async () => {
  database = new Lean80DB(`test-${crypto.randomUUID()}`);
  await ensureSeeded(database);
});

const at = (hhmm: string, day = '2026-12-04'): Date => new Date(`${day}T${hhmm}:00`);

describe('starter foods', () => {
  it('are seeded once, so offline logging works from day one', async () => {
    const n = await database.foods.count();
    expect(n).toBeGreaterThan(25);
    await ensureStarterFoods(database);
    expect(await database.foods.count()).toBe(n);
  });
});

describe('logging food', () => {
  it('logs a food by servings, recalculating macros, and tracks recents', async () => {
    const yog = (await database.foods.get('food-greek-yoghurt'))!;
    const r = await logFood(yog, { amount: 1.5, unit: 'serving' }, at('21:00'), database);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ grams: 255, kcal: 145, protein: 26.3, source: 'food', name: 'Greek-style yoghurt, 0% fat' });
    const updated = (await database.foods.get('food-greek-yoghurt'))!;
    expect(updated.useCount).toBe(1);
    expect(updated.lastQuantity).toEqual({ amount: 1.5, unit: 'serving' });
    expect(updated.lastUsedAt).toBeDefined();
  });

  it('refuses a unit the food does not define', async () => {
    const chicken = (await database.foods.get('food-chicken-raw'))!;
    const r = await logFood(chicken, { amount: 1, unit: 'unit' }, at('12:00'), database);
    expect(r.ok).toBe(false);
    expect(await database.foodEntries.count()).toBe(0);
  });

  it('logs manual macros with the chosen time', async () => {
    const e = await logManual({ name: 'Meal deal', kcal: 650, protein: 35, carbs: 80, fat: 20 }, at('13:10'), database);
    expect(e.source).toBe('manual');
    const day = await entriesForDay(at('00:00'), database);
    expect(day.map((d) => d.id)).toEqual([e.id]);
    expect(await entriesForDay(at('00:00', '2026-12-05'), database)).toEqual([]);
  });

  it('edits time and quantity, then deletes and restores', async () => {
    const oats = (await database.foods.get('food-oats'))!;
    const r = await logFood(oats, { amount: 80, unit: 'g' }, at('08:00'), database);
    if (!r.ok) throw new Error(r.error);
    const edited = await updateEntry(r.value.id, { at: at('07:45'), quantity: { amount: 2, unit: 'serving' } }, database);
    expect(edited.ok && edited.value).toMatchObject({ grams: 80, at: at('07:45').toISOString(), kcal: 300, fibre: 7.2 });
    await deleteEntry(r.value.id, database);
    expect(await entriesForDay(at('00:00'), database)).toHaveLength(0);
    await restoreEntry(r.value.id, database);
    expect(await entriesForDay(at('00:00'), database)).toHaveLength(1);
  });

  it('changes manual entry macros directly', async () => {
    const e = await logManual({ name: 'Snack', kcal: 200, protein: 10, carbs: 25, fat: 6 }, at('15:00'), database);
    const r = await updateEntry(e.id, { macros: { kcal: 250, protein: 12, carbs: 30, fat: 8 } }, database);
    expect(r.ok && r.value.kcal).toBe(250);
    expect((await updateEntry(e.id, { quantity: { amount: 1, unit: 'g' } }, database)).ok).toBe(false);
  });
});

describe('foods', () => {
  it('toggles favourites', async () => {
    await toggleFavourite('food-whey', database);
    expect((await database.foods.get('food-whey'))!.favourite).toBe(true);
    await toggleFavourite('food-whey', database);
    expect((await database.foods.get('food-whey'))!.favourite).toBe(false);
  });

  it('saves OFF products by barcode and refreshes them without duplicates', async () => {
    const draft = { barcode: '5000436589563', name: 'Greek Style Yogurt', brand: 'Tesco', per100g: { kcal: 57, protein: 10.3, carbs: 3.6, fat: 0.2 }, servingG: 125 };
    const a = await upsertOffFood(draft, database);
    await toggleFavourite(a.id, database);
    const b = await upsertOffFood({ ...draft, per100g: { ...draft.per100g, kcal: 58 } }, database);
    expect(b.id).toBe(a.id);
    const saved = (await findFoodByBarcode('5000436589563', database))!;
    expect(saved.per100g.kcal).toBe(58);
    expect(saved.favourite).toBe(true);
    expect(saved.source).toBe('openfoodfacts');
  });

  it('never overwrites a custom food typed in from the label', async () => {
    const custom = await createFood({ name: 'My yoghurt', barcode: '5000436589563', source: 'custom', per100g: { kcal: 60, protein: 10, carbs: 4, fat: 0.5 } }, database);
    const r = await upsertOffFood({ barcode: '5000436589563', name: 'OFF name', per100g: { kcal: 1, protein: 1, carbs: 1, fat: 1 } }, database);
    expect(r.id).toBe(custom.id);
    expect((await database.foods.get(custom.id))!.name).toBe('My yoghurt');
  });
});

describe('saved meals', () => {
  it('saves a meal from logged entries and logs it again in one tap', async () => {
    const oats = (await database.foods.get('food-oats'))!;
    const whey = (await database.foods.get('food-whey'))!;
    const a = await logFood(oats, { amount: 80, unit: 'g' }, at('08:00'), database);
    const b = await logFood(whey, { amount: 1, unit: 'serving' }, at('08:01'), database);
    const c = await logManual({ name: 'Coffee', kcal: 20, protein: 1, carbs: 2, fat: 1 }, at('08:02'), database);
    if (!a.ok || !b.ok) throw new Error('log failed');
    const meal = await saveMeal('Usual breakfast', mealItemsFromEntries([a.value, b.value, c]), database);
    expect(meal.items.map((i) => i.kind)).toEqual(['food', 'food', 'manual']);

    const resolved = await resolveMeal(meal, database);
    expect(resolved.totals.kcal).toBe(300 + 120 + 20);

    const logged = await logMeal(meal, at('08:00', '2026-12-05'), database);
    expect(logged.entries).toHaveLength(3);
    expect(logged.entries.every((e) => e.savedMealId === meal.id && e.source === 'meal')).toBe(true);
    expect(logged.entries[1]!.quantity).toEqual({ amount: 1, unit: 'serving' });
    expect((await database.savedMeals.get(meal.id))!.lastUsedAt).toBeDefined();
  });

  it('reports items whose food was deleted instead of logging zeros', async () => {
    const meal = await saveMeal('Gone', [{ kind: 'food', foodId: 'nope', grams: 100 }], database);
    const r = await logMeal(meal, at('12:00'), database);
    expect(r).toEqual({ entries: [], missing: 1 });
  });
});

describe('search cache', () => {
  it('stores and finds results by normalised query', async () => {
    await cacheSearch('Greek  Yoghurt', [{ name: 'Y', per100g: { kcal: 57, protein: 10, carbs: 4, fat: 0 } }], database);
    expect((await getCachedSearch(' greek yoghurt', database))?.results).toHaveLength(1);
  });
});

describe('schema v1 → v2 migration', () => {
  it('adds entry sources and typed saved-meal items to existing data', async () => {
    const name = `migrate-${crypto.randomUUID()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      profile: 'id',
      exercises: 'id, name',
      programmes: 'id',
      blocks: 'id, startDate',
      sessions: 'id, at, dayId, blockId',
      sets: 'id, sessionId, exerciseId, at, [exerciseId+at]',
      weighIns: 'id, at',
      foods: 'id, name, barcode, lastUsedAt',
      foodEntries: 'id, at, foodId',
      savedMeals: 'id, name',
      cardio: 'id, at',
      measurements: 'id, at',
      checkIns: 'id, &day',
    });
    const t = '2026-12-01T08:00:00.000Z';
    await v1.table('foodEntries').bulkPut([
      { id: 'e1', at: t, createdAt: t, updatedAt: t, name: 'Oats', foodId: 'f1', kcal: 300, protein: 10, carbs: 50, fat: 6 },
      { id: 'e2', at: t, createdAt: t, updatedAt: t, name: 'Quick', kcal: 100, protein: 1, carbs: 1, fat: 1 },
    ]);
    await v1.table('savedMeals').put({ id: 'm1', name: 'Old', createdAt: t, updatedAt: t, items: [{ foodId: 'f1', grams: 80 }] });
    v1.close();

    const v2 = new Lean80DB(name);
    await v2.open();
    expect((await v2.foodEntries.get('e1'))!.source).toBe('food');
    expect((await v2.foodEntries.get('e2'))!.source).toBe('manual');
    expect((await v2.savedMeals.get('m1'))!.items).toEqual([{ kind: 'food', foodId: 'f1', grams: 80 }]);
    expect(await v2.foodSearchCache.count()).toBe(0);
  });
});

describe('demo food diary', () => {
  const now = new Date('2026-12-04T15:00:00');
  it('logs 4–5 meals a day near the lean-bulk target, timed around training', () => {
    const data = generateDemoData(now);
    const byDay = new Map<string, typeof data.foodEntries>();
    for (const e of data.foodEntries) {
      const k = new Date(e.at).toDateString();
      byDay.set(k, [...(byDay.get(k) ?? []), e]);
    }
    const fullDays = [...byDay.entries()].filter(([k]) => k !== now.toDateString());
    expect(fullDays).toHaveLength(21);
    for (const [, entries] of fullDays) {
      const meals = groupIntoMeals(entries, 45);
      expect(meals.length).toBeGreaterThanOrEqual(3);
      expect(meals.length).toBeLessThanOrEqual(5);
      const kcal = sumMacros(entries).kcal;
      expect(kcal).toBeGreaterThan(2000);
      expect(kcal).toBeLessThan(3800);
    }
    // Today only includes meals before "now".
    expect(data.foodEntries.every((e) => new Date(e.at) <= now)).toBe(true);
    expect(data.savedMeals[0]!.name).toBe('Usual breakfast');
  });

  it('loads into the database with recents and favourites', async () => {
    const data = await loadDemoData(database, now);
    expect(await database.foodEntries.count()).toBe(data.foodEntries.length);
    const oats = (await database.foods.get('food-oats'))!;
    expect(oats.useCount).toBeGreaterThan(20);
    expect((await database.foods.get('food-whey'))!.favourite).toBe(true);
  });
});
