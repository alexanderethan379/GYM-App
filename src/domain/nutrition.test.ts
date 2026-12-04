import { describe, expect, it } from 'vitest';
import {
  checkMacros,
  gramsFor,
  groupIntoMeals,
  kcalFromMacros,
  macrosForGrams,
  matchesQuery,
  mealLabel,
  parseMacroInput,
  per100gFromServing,
  progress,
  rankFoods,
  sumMacros,
  type FoodLike,
  type TimedEntry,
} from './nutrition';

const yoghurt: FoodLike = {
  per100g: { kcal: 57, protein: 10.3, carbs: 3.6, fat: 0.2 },
  servingG: 170,
  servingLabel: '1 pot',
};
const egg: FoodLike = { per100g: { kcal: 131, protein: 12.6, carbs: 0.1, fat: 9 }, unitG: 58, unitLabel: 'egg' };

describe('gramsFor', () => {
  it('passes grams through', () => {
    expect(gramsFor(yoghurt, { amount: 250, unit: 'g' })).toEqual({ ok: true, grams: 250 });
  });
  it('multiplies servings and units', () => {
    expect(gramsFor(yoghurt, { amount: 1.5, unit: 'serving' })).toEqual({ ok: true, grams: 255 });
    expect(gramsFor(egg, { amount: 3, unit: 'unit' })).toEqual({ ok: true, grams: 174 });
  });
  it('refuses to guess a missing serving or unit size', () => {
    expect(gramsFor(egg, { amount: 1, unit: 'serving' }).ok).toBe(false);
    expect(gramsFor(yoghurt, { amount: 1, unit: 'unit' }).ok).toBe(false);
  });
  it('rejects zero, negative and non-numeric amounts', () => {
    expect(gramsFor(yoghurt, { amount: 0, unit: 'g' }).ok).toBe(false);
    expect(gramsFor(yoghurt, { amount: -5, unit: 'g' }).ok).toBe(false);
    expect(gramsFor(yoghurt, { amount: Number.NaN, unit: 'g' }).ok).toBe(false);
  });
});

describe('macrosForGrams', () => {
  it('SPEC example: 250 g Greek yoghurt', () => {
    expect(macrosForGrams(yoghurt.per100g, 250)).toEqual({ kcal: 143, protein: 25.8, carbs: 9, fat: 0.5 });
  });
  it('keeps fibre when the food has it', () => {
    expect(macrosForGrams({ kcal: 375, protein: 11, carbs: 60, fat: 8, fibre: 9 }, 80).fibre).toBe(7.2);
  });
  it('converts per-serving labels to per 100 g', () => {
    // Whey label: 30 g scoop = 120 kcal, 24 g protein, 2 g carbs, 1.8 g fat
    expect(per100gFromServing({ kcal: 120, protein: 24, carbs: 2, fat: 1.8 }, 30)).toEqual({
      kcal: 400,
      protein: 80,
      carbs: 6.7,
      fat: 6,
    });
  });
});

describe('sumMacros and kcalFromMacros', () => {
  it('adds up and rounds', () => {
    const t = sumMacros([
      { kcal: 100.4, protein: 10.04, carbs: 5, fat: 1 },
      { kcal: 200.4, protein: 20.04, carbs: 5, fat: 2, fibre: 3 },
    ]);
    expect(t).toEqual({ kcal: 301, protein: 30.1, carbs: 10, fat: 3, fibre: 3 });
    expect(sumMacros([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 });
  });
  it('uses 4/4/9', () => {
    expect(kcalFromMacros({ protein: 35, carbs: 70, fat: 10 })).toBe(510);
  });
});

describe('checkMacros', () => {
  it('accepts consistent label values', () => {
    expect(checkMacros({ kcal: 510, protein: 35, carbs: 70, fat: 10 }).warnings).toEqual([]);
  });
  it('warns, without changing anything, when calories and macros disagree', () => {
    const r = checkMacros({ kcal: 900, protein: 35, carbs: 70, fat: 10 });
    expect(r.warnings[0]).toMatch(/about 510 kcal, not 900/);
  });
  it('flags impossible per-100 g values', () => {
    expect(checkMacros({ kcal: 950, protein: 60, carbs: 60, fat: 10 }, { per100g: true }).warnings).toHaveLength(3);
  });
  it('rejects negatives', () => {
    expect(checkMacros({ kcal: -1, protein: 0, carbs: 0, fat: 0 }).warnings).toEqual(['Values must be zero or more.']);
  });
});

const entry = (id: string, hhmm: string, kcal = 100): TimedEntry => ({
  id,
  name: id,
  at: `2026-12-04T${hhmm}:00.000Z`,
  kcal,
  protein: 10,
  carbs: 10,
  fat: 1,
});

describe('groupIntoMeals', () => {
  it('groups entries within the gap and splits the rest, sorted by time', () => {
    const meals = groupIntoMeals([entry('shake', '16:00'), entry('oats', '08:00'), entry('milk', '08:05'), entry('banana', '08:40')], 45);
    expect(meals.map((m) => m.entries.map((e) => e.id))).toEqual([['oats', 'milk', 'banana'], ['shake']]);
    expect(meals[0]!.totals.kcal).toBe(300);
    expect(meals[0]!.end).toBe('2026-12-04T08:40:00.000Z');
  });
  it('chains: each entry is compared to the previous one, not the first', () => {
    expect(groupIntoMeals([entry('a', '12:00'), entry('b', '12:40'), entry('c', '13:20')], 45)).toHaveLength(1);
  });
  it('returns nothing for no entries', () => {
    expect(groupIntoMeals([])).toEqual([]);
  });
});

describe('mealLabel', () => {
  it('labels by local start time', () => {
    expect(mealLabel(new Date(2026, 11, 4, 8, 0))).toBe('Breakfast');
    expect(mealLabel(new Date(2026, 11, 4, 12, 30))).toBe('Lunch');
    expect(mealLabel(new Date(2026, 11, 4, 18, 0))).toBe('Dinner');
    expect(mealLabel(new Date(2026, 11, 4, 22, 0))).toBe('Evening');
  });
});

describe('rankFoods', () => {
  it('puts favourites first, then recents, then A–Z', () => {
    const foods = [
      { id: '1', name: 'Rice' },
      { id: '2', name: 'Apple' },
      { id: '3', name: 'Oats', lastUsedAt: '2026-12-03T08:00:00Z' },
      { id: '4', name: 'Whey', lastUsedAt: '2026-12-04T08:00:00Z' },
      { id: '5', name: 'Chicken', favourite: true },
      { id: '6', name: 'Yoghurt', favourite: true, lastUsedAt: '2026-12-01T08:00:00Z' },
    ];
    expect(rankFoods(foods).map((f) => f.name)).toEqual(['Yoghurt', 'Chicken', 'Whey', 'Oats', 'Apple', 'Rice']);
  });
});

describe('matchesQuery', () => {
  it('matches every word, ignoring case and accents', () => {
    expect(matchesQuery('Tesco Greek Style Yoghurt 0% Fat', 'greek yoghurt')).toBe(true);
    expect(matchesQuery('Crème fraîche', 'creme')).toBe(true);
    expect(matchesQuery('Tesco Greek Style Yoghurt', 'greek milk')).toBe(false);
  });
});

describe('progress', () => {
  it('clamps the bar and reports what is left', () => {
    expect(progress(100, 145)).toEqual({ pct: 100 / 145, remaining: 45, over: false });
    expect(progress(200, 145)).toEqual({ pct: 1, remaining: -55, over: true });
    expect(progress(10, 0).pct).toBe(0);
  });
});

describe('parseMacroInput', () => {
  it('reads commas as decimals and blanks as zero', () => {
    expect(parseMacroInput({ kcal: '650', protein: '35,5', carbs: '80', fat: '' })).toEqual({
      ok: true,
      value: { kcal: 650, protein: 35.5, carbs: 80, fat: 0 },
      kcalFilled: false,
    });
  });
  it('works out calories when left blank, and says so', () => {
    expect(parseMacroInput({ kcal: '', protein: '35', carbs: '70', fat: '10' })).toEqual({
      ok: true,
      value: { kcal: 510, protein: 35, carbs: 70, fat: 10 },
      kcalFilled: true,
    });
  });
  it('rejects empty, negative and non-numeric input', () => {
    expect(parseMacroInput({ kcal: '', protein: '', carbs: '', fat: '' }).ok).toBe(false);
    expect(parseMacroInput({ kcal: '-5', protein: '1', carbs: '', fat: '' }).ok).toBe(false);
    expect(parseMacroInput({ kcal: 'abc', protein: '', carbs: '', fat: '' }).ok).toBe(false);
  });
});
