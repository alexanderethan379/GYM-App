import { gramsFor, macrosForGrams, sumMacros, type Macros, type Quantity } from '../domain/nutrition';
import type { OffFoodDraft } from '../domain/openFoodFacts';
import { searchKey } from '../domain/openFoodFacts';
import { addDays, startOfDay } from '../lib/dates';
import { baseRecord, nowIso } from '../lib/ids';
import { db, type Lean80DB } from './db';
import { starterFoods } from './starterFoods';
import type { Food, FoodEntry, FoodSearchCache, SavedMeal, SavedMealItem } from './types';

const alive = <T extends { deletedAt?: string }>(r: T): boolean => !r.deletedAt;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Adds the generic starter foods once. Safe to call on every start. */
export async function ensureStarterFoods(database: Lean80DB = db, now = new Date()): Promise<void> {
  const hasAny = await database.foods.where('source').equals('generic').count();
  if (hasAny > 0) return;
  await database.foods.bulkPut(starterFoods(now));
}

/* ---------- Foods ---------- */

export type FoodDraft = Omit<Food, 'id' | 'createdAt' | 'updatedAt'>;

export async function createFood(draft: FoodDraft, database: Lean80DB = db): Promise<Food> {
  const food: Food = { ...baseRecord(), ...draft };
  await database.foods.put(food);
  return food;
}

export async function updateFood(id: string, patch: Partial<Food>, database: Lean80DB = db): Promise<void> {
  await database.foods.update(id, { ...patch, updatedAt: nowIso() });
}

export async function deleteFood(id: string, database: Lean80DB = db): Promise<void> {
  const now = nowIso();
  await database.foods.update(id, { deletedAt: now, updatedAt: now });
}

export async function toggleFavourite(id: string, database: Lean80DB = db): Promise<void> {
  const food = await database.foods.get(id);
  if (food) await updateFood(id, { favourite: !food.favourite }, database);
}

export async function findFoodByBarcode(barcode: string, database: Lean80DB = db): Promise<Food | undefined> {
  return (await database.foods.where('barcode').equals(barcode).toArray()).find(alive);
}

/**
 * Saves an Open Food Facts product locally (so it works offline next time).
 * If the barcode is already saved, its nutrition is refreshed and the user's
 * favourite / unit settings are kept.
 */
export async function upsertOffFood(draft: OffFoodDraft, database: Lean80DB = db): Promise<Food> {
  const existing = draft.barcode ? await findFoodByBarcode(draft.barcode, database) : undefined;
  const fields = {
    name: draft.name,
    per100g: draft.per100g,
    ...(draft.brand && { brand: draft.brand }),
    ...(draft.barcode && { barcode: draft.barcode }),
    ...(draft.servingG && { servingG: draft.servingG }),
    ...(draft.servingLabel && { servingLabel: draft.servingLabel }),
    ...(draft.packLabel && { packLabel: draft.packLabel }),
  };
  if (existing) {
    // Keep a custom food the user typed in from the label: never overwrite it.
    if (existing.source === 'custom') return existing;
    await updateFood(existing.id, fields, database);
    return { ...existing, ...fields };
  }
  return createFood({ ...fields, source: 'openfoodfacts' }, database);
}

export async function allFoods(database: Lean80DB = db): Promise<Food[]> {
  return (await database.foods.toArray()).filter(alive);
}

/* ---------- Entries ---------- */

export async function entriesBetween(from: Date, to: Date, database: Lean80DB = db): Promise<FoodEntry[]> {
  const rows = await database.foodEntries.where('at').between(from.toISOString(), to.toISOString(), true, false).toArray();
  return rows.filter(alive).sort((a, b) => a.at.localeCompare(b.at));
}

export async function entriesForDay(day: Date, database: Lean80DB = db): Promise<FoodEntry[]> {
  const start = startOfDay(day);
  return entriesBetween(start, addDays(start, 1), database);
}

/** Macros for a food at a quantity, or why it can't be worked out. */
export function quantityMacros(food: Food, quantity: Quantity): Result<{ grams: number; macros: Macros }> {
  const g = gramsFor(food, quantity);
  if (!g.ok) return { ok: false, error: g.error };
  return { ok: true, value: { grams: g.grams, macros: macrosForGrams(food.per100g, g.grams) } };
}

export async function logFood(
  food: Food,
  quantity: Quantity,
  at: Date,
  database: Lean80DB = db,
  extra: Partial<Pick<FoodEntry, 'savedMealId'>> = {},
): Promise<Result<FoodEntry>> {
  const q = quantityMacros(food, quantity);
  if (!q.ok) return q;
  const entry: FoodEntry = {
    ...baseRecord(),
    at: at.toISOString(),
    source: extra.savedMealId ? 'meal' : 'food',
    foodId: food.id,
    name: food.name,
    ...(food.brand && { brand: food.brand }),
    grams: q.value.grams,
    quantity,
    ...q.value.macros,
    ...extra,
  };
  await database.transaction('rw', database.foodEntries, database.foods, async () => {
    await database.foodEntries.put(entry);
    await database.foods.update(food.id, {
      lastUsedAt: nowIso(),
      useCount: (food.useCount ?? 0) + 1,
      lastQuantity: quantity,
    });
  });
  return { ok: true, value: entry };
}

export interface ManualEntryInput extends Macros {
  name: string;
}

export async function logManual(input: ManualEntryInput, at: Date, database: Lean80DB = db, savedMealId?: string): Promise<FoodEntry> {
  const entry: FoodEntry = {
    ...baseRecord(),
    at: at.toISOString(),
    source: savedMealId ? 'meal' : 'manual',
    name: input.name.trim() || 'Quick add',
    kcal: Math.round(input.kcal),
    protein: input.protein,
    carbs: input.carbs,
    fat: input.fat,
    ...(input.fibre !== undefined && { fibre: input.fibre }),
    ...(savedMealId && { savedMealId }),
  };
  await database.foodEntries.put(entry);
  return entry;
}

/**
 * Edits an entry. A new quantity on a food-based entry recalculates macros
 * from the food; manual entries take macros directly.
 */
export async function updateEntry(
  id: string,
  patch: { at?: Date; quantity?: Quantity; macros?: Macros; name?: string },
  database: Lean80DB = db,
): Promise<Result<FoodEntry>> {
  const entry = await database.foodEntries.get(id);
  if (!entry || entry.deletedAt) return { ok: false, error: 'Entry not found.' };
  const next: FoodEntry = { ...entry, updatedAt: nowIso() };
  if (patch.at) next.at = patch.at.toISOString();
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.quantity) {
    const food = entry.foodId ? await database.foods.get(entry.foodId) : undefined;
    if (!food) return { ok: false, error: 'The food for this entry was deleted, so change the macros directly.' };
    const q = quantityMacros(food, patch.quantity);
    if (!q.ok) return q;
    Object.assign(next, q.value.macros, { grams: q.value.grams, quantity: patch.quantity });
    if (q.value.macros.fibre === undefined) delete next.fibre;
  }
  if (patch.macros) Object.assign(next, patch.macros);
  await database.foodEntries.put(next);
  return { ok: true, value: next };
}

export async function deleteEntry(id: string, database: Lean80DB = db): Promise<void> {
  const now = nowIso();
  await database.foodEntries.update(id, { deletedAt: now, updatedAt: now });
}

/** Undo for a delete. */
export async function restoreEntry(id: string, database: Lean80DB = db): Promise<void> {
  const entry = await database.foodEntries.get(id);
  if (!entry) return;
  const { deletedAt: _gone, ...rest } = entry;
  await database.foodEntries.put({ ...rest, updatedAt: nowIso() });
}

/* ---------- Saved meals ---------- */

export function mealItemsFromEntries(entries: readonly FoodEntry[]): SavedMealItem[] {
  return entries.map((e): SavedMealItem =>
    e.foodId && e.grams
      ? { kind: 'food', foodId: e.foodId, grams: e.grams, ...(e.quantity && { quantity: e.quantity }) }
      : {
          kind: 'manual',
          name: e.name,
          kcal: e.kcal,
          protein: e.protein,
          carbs: e.carbs,
          fat: e.fat,
          ...(e.fibre !== undefined && { fibre: e.fibre }),
        },
  );
}

export async function saveMeal(name: string, items: SavedMealItem[], database: Lean80DB = db): Promise<SavedMeal> {
  const meal: SavedMeal = { ...baseRecord(), name: name.trim() || 'Saved meal', items };
  await database.savedMeals.put(meal);
  return meal;
}

export async function updateMeal(id: string, patch: Partial<SavedMeal>, database: Lean80DB = db): Promise<void> {
  await database.savedMeals.update(id, { ...patch, updatedAt: nowIso() });
}

export async function deleteMeal(id: string, database: Lean80DB = db): Promise<void> {
  const now = nowIso();
  await database.savedMeals.update(id, { deletedAt: now, updatedAt: now });
}

export async function allMeals(database: Lean80DB = db): Promise<SavedMeal[]> {
  return (await database.savedMeals.toArray())
    .filter(alive)
    .sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.name.localeCompare(b.name));
}

export interface ResolvedMealItem {
  item: SavedMealItem;
  name: string;
  macros: Macros;
  food?: Food;
}

/** Works out each item's macros from the current food data. Items whose food was deleted are flagged. */
export async function resolveMeal(
  meal: SavedMeal,
  database: Lean80DB = db,
): Promise<{ items: ResolvedMealItem[]; missing: number; totals: Macros }> {
  const items: ResolvedMealItem[] = [];
  let missing = 0;
  for (const item of meal.items) {
    if (item.kind === 'manual') {
      const { kind: _k, name, ...macros } = item;
      items.push({ item, name, macros });
      continue;
    }
    const food = await database.foods.get(item.foodId);
    if (!food || food.deletedAt) {
      missing++;
      continue;
    }
    items.push({ item, name: food.name, food, macros: macrosForGrams(food.per100g, item.grams) });
  }
  return { items, missing, totals: sumMacros(items.map((i) => i.macros)) };
}

/** One-tap logging of a saved meal: every item becomes an entry at the same time. */
export async function logMeal(meal: SavedMeal, at: Date, database: Lean80DB = db): Promise<{ entries: FoodEntry[]; missing: number }> {
  const { items, missing } = await resolveMeal(meal, database);
  const entries: FoodEntry[] = [];
  for (const r of items) {
    if (r.item.kind === 'food' && r.food) {
      const res = await logFood(r.food, r.item.quantity ?? { amount: r.item.grams, unit: 'g' }, at, database, { savedMealId: meal.id });
      if (res.ok) entries.push(res.value);
    } else {
      entries.push(await logManual({ name: r.name, ...r.macros }, at, database, meal.id));
    }
  }
  await updateMeal(meal.id, { lastUsedAt: nowIso() }, database);
  return { entries, missing };
}

/* ---------- Open Food Facts search cache ---------- */

export async function getCachedSearch(query: string, database: Lean80DB = db): Promise<FoodSearchCache | undefined> {
  return database.foodSearchCache.get(searchKey(query));
}

export async function cacheSearch(query: string, results: OffFoodDraft[], database: Lean80DB = db, now = new Date()): Promise<void> {
  await database.foodSearchCache.put({ key: searchKey(query), query: query.trim(), fetchedAt: now.toISOString(), results });
  // Keep the cache small: the 100 most recent searches.
  const count = await database.foodSearchCache.count();
  if (count > 100) {
    const old = await database.foodSearchCache.orderBy('fetchedAt').limit(count - 100).primaryKeys();
    await database.foodSearchCache.bulkDelete(old);
  }
}
