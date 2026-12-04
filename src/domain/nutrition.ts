/**
 * Pure nutrition maths: quantities → grams → macros, daily totals and meal
 * grouping. No React, no Dexie, no clock.
 */

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre?: number;
}

export type QuantityUnit = 'g' | 'serving' | 'unit';

export interface Quantity {
  amount: number;
  unit: QuantityUnit;
}

/** The parts of a food that quantity maths needs. */
export interface FoodLike {
  per100g: Macros;
  /** Grams in one serving (e.g. a 150 g pot). */
  servingG?: number;
  servingLabel?: string;
  /** Grams in one unit (e.g. one slice, one egg). */
  unitG?: number;
  unitLabel?: string;
}

export type GramsResult = { ok: true; grams: number } | { ok: false; error: string };

/** Converts a quantity to grams. Never guesses: a missing serving or unit size is an error. */
export function gramsFor(food: FoodLike, q: Quantity): GramsResult {
  if (!Number.isFinite(q.amount) || q.amount <= 0) return { ok: false, error: 'Enter an amount above zero.' };
  switch (q.unit) {
    case 'g':
      return { ok: true, grams: q.amount };
    case 'serving':
      if (!food.servingG) return { ok: false, error: 'This food has no serving size. Use grams, or add a serving size.' };
      return { ok: true, grams: q.amount * food.servingG };
    case 'unit':
      if (!food.unitG) return { ok: false, error: 'This food has no unit weight. Use grams, or add a unit weight.' };
      return { ok: true, grams: q.amount * food.unitG };
  }
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Macros for a number of grams of a food, kcal to the nearest 1 and macros to 0.1 g. */
export function macrosForGrams(per100g: Macros, grams: number): Macros {
  const f = grams / 100;
  const out: Macros = {
    kcal: Math.round(per100g.kcal * f),
    protein: round1(per100g.protein * f),
    carbs: round1(per100g.carbs * f),
    fat: round1(per100g.fat * f),
  };
  if (per100g.fibre !== undefined) out.fibre = round1(per100g.fibre * f);
  return out;
}

/** Converts per-serving label values into per-100 g values. */
export function per100gFromServing(perServing: Macros, servingG: number): Macros {
  return macrosForGrams(perServing, (100 / servingG) * 100);
}

export const ZERO_MACROS: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

export function sumMacros(items: readonly Macros[]): Macros {
  const total = items.reduce<Macros>(
    (acc, m) => ({
      kcal: acc.kcal + m.kcal,
      protein: acc.protein + m.protein,
      carbs: acc.carbs + m.carbs,
      fat: acc.fat + m.fat,
      fibre: (acc.fibre ?? 0) + (m.fibre ?? 0),
    }),
    { ...ZERO_MACROS, fibre: 0 },
  );
  return { kcal: Math.round(total.kcal), protein: round1(total.protein), carbs: round1(total.carbs), fat: round1(total.fat), fibre: round1(total.fibre ?? 0) };
}

/** Energy from macros (4/4/9). Used to sanity-check manual entries. */
export function kcalFromMacros(m: Pick<Macros, 'protein' | 'carbs' | 'fat'>): number {
  return Math.round(m.protein * 4 + m.carbs * 4 + m.fat * 9);
}

export interface MacroCheck {
  warnings: string[];
}

/**
 * Checks a manual or scanned entry for obvious mistakes. Returns warnings for
 * the confirmation screen; it never changes the numbers.
 */
export function checkMacros(m: Macros, opts: { per100g?: boolean } = {}): MacroCheck {
  const warnings: string[] = [];
  if ([m.kcal, m.protein, m.carbs, m.fat].some((n) => !Number.isFinite(n) || n < 0)) {
    warnings.push('Values must be zero or more.');
    return { warnings };
  }
  const fromMacros = kcalFromMacros(m);
  const diff = Math.abs(fromMacros - m.kcal);
  // Labels round and fibre/alcohol add energy, so allow 15 % or 20 kcal.
  if (m.kcal + fromMacros > 0 && diff > Math.max(20, m.kcal * 0.15)) {
    warnings.push(`Calories don't match the macros: ${m.protein} g P, ${m.carbs} g C, ${m.fat} g F is about ${fromMacros} kcal, not ${m.kcal}.`);
  }
  if (opts.per100g && m.protein + m.carbs + m.fat > 100.5) {
    warnings.push('Protein + carbs + fat add up to more than 100 g per 100 g.');
  }
  if (opts.per100g && m.kcal > 900) warnings.push('More than 900 kcal per 100 g is not possible for food.');
  return { warnings };
}

/* ---------- Meals and the timeline ---------- */

export interface TimedEntry extends Macros {
  id: string;
  at: string; // ISO
  name: string;
}

export interface MealGroup<E extends TimedEntry = TimedEntry> {
  /** Time of the first entry. */
  start: string;
  end: string;
  entries: E[];
  totals: Macros;
}

/**
 * Groups entries into meals: anything logged within `gapMinutes` of the
 * previous entry belongs to the same meal. Input order doesn't matter.
 */
export function groupIntoMeals<E extends TimedEntry>(entries: readonly E[], gapMinutes = 45): MealGroup<E>[] {
  const sorted = [...entries].sort((a, b) => a.at.localeCompare(b.at));
  const groups: MealGroup<E>[] = [];
  for (const e of sorted) {
    const last = groups.at(-1);
    if (last && new Date(e.at).getTime() - new Date(last.end).getTime() <= gapMinutes * 60_000) {
      last.entries.push(e);
      last.end = e.at;
    } else {
      groups.push({ start: e.at, end: e.at, entries: [e], totals: ZERO_MACROS });
    }
  }
  for (const g of groups) g.totals = sumMacros(g.entries);
  return groups;
}

/** Suggested label for a meal by its start time (local clock). */
export function mealLabel(start: Date): string {
  const h = start.getHours();
  if (h < 5) return 'Late snack';
  if (h < 11) return 'Breakfast';
  if (h < 15) return 'Lunch';
  if (h < 17) return 'Afternoon';
  if (h < 21) return 'Dinner';
  return 'Evening';
}

/* ---------- Recents and favourites ---------- */

export interface RankableFood {
  id: string;
  name: string;
  favourite?: boolean;
  lastUsedAt?: string;
  useCount?: number;
}

/**
 * Order for the food picker: favourites first (most recently used first),
 * then recently used foods, then everything else alphabetically.
 */
export function rankFoods<F extends RankableFood>(foods: readonly F[]): F[] {
  const byRecent = (a: F, b: F): number => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.name.localeCompare(b.name);
  const fav = foods.filter((f) => f.favourite).sort(byRecent);
  const recent = foods.filter((f) => !f.favourite && f.lastUsedAt).sort(byRecent);
  const rest = foods.filter((f) => !f.favourite && !f.lastUsedAt).sort((a, b) => a.name.localeCompare(b.name));
  return [...fav, ...recent, ...rest];
}

/** Case- and accent-insensitive match on every word of the query. */
export function matchesQuery(text: string, query: string): boolean {
  const norm = (s: string): string =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
  const hay = norm(text);
  return norm(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/** Progress of an intake value against a target, clamped to 0–1 for bars. */
export function progress(value: number, target: number): { pct: number; remaining: number; over: boolean } {
  if (target <= 0) return { pct: 0, remaining: 0, over: false };
  return { pct: Math.min(1, Math.max(0, value / target)), remaining: Math.round((target - value) * 10) / 10, over: value > target };
}

/* ---------- Typed input ---------- */

const parseNum = (s: string): number => (s.trim() === '' ? 0 : Number(s.replace(',', '.')));

/**
 * Parses the four macro boxes. Blank macros count as 0; blank calories are
 * worked out from the macros (and flagged, so the UI can say so).
 */
export function parseMacroInput(f: {
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
}): { ok: true; value: Macros; kcalFilled: boolean } | { ok: false } {
  const protein = parseNum(f.protein);
  const carbs = parseNum(f.carbs);
  const fat = parseNum(f.fat);
  const kcalFilled = f.kcal.trim() === '';
  const kcal = kcalFilled ? kcalFromMacros({ protein, carbs, fat }) : parseNum(f.kcal);
  if ([kcal, protein, carbs, fat].some((x) => !Number.isFinite(x) || x < 0)) return { ok: false };
  if (kcal === 0 && protein + carbs + fat === 0) return { ok: false };
  return { ok: true, value: { kcal: Math.round(kcal), protein, carbs, fat }, kcalFilled };
}
