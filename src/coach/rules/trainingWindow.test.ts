import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG as config } from '../config';
import { classifyMeal, freeStarts, trainingWindowRule, type TrainingWindowInput } from './trainingWindow';

// Wednesday 2 and Thursday 3 December 2026 (local time).
const wed = (h: number, m = 0): Date => new Date(2026, 11, 2, h, m);
const thu = (h: number, m = 0): Date => new Date(2026, 11, 3, h, m);

const entry = (at: Date, carbs: number, extra: Partial<{ kcal: number; fat: number; protein: number; fibre: number }> = {}) => ({
  id: at.toISOString() + carbs,
  name: 'food',
  at: at.toISOString(),
  carbs,
  kcal: extra.kcal ?? carbs * 4 + 100,
  protein: extra.protein ?? 20,
  fat: extra.fat ?? 5,
  ...(extra.fibre !== undefined && { fibre: extra.fibre }),
});

const work = [
  { day: 4, start: '14:00', end: '20:00' },
  { day: 0, start: '14:00', end: '20:00' },
];

const base = (now: Date, entries: TrainingWindowInput['entries']): TrainingWindowInput => ({
  now,
  entries,
  unavailable: work,
  bedTime: '23:00',
  needsSession: true,
  dayName: 'Push',
});

describe('classifyMeal (SPEC 5a)', () => {
  it('large: ≥60 g carbs, ≥700 kcal or high fat', () => {
    expect(classifyMeal({ kcal: 500, protein: 30, carbs: 85, fat: 10 }, config)).toBe('large');
    expect(classifyMeal({ kcal: 750, protein: 40, carbs: 40, fat: 20 }, config)).toBe('large');
    expect(classifyMeal({ kcal: 450, protein: 30, carbs: 10, fat: 30 }, config)).toBe('large');
  });
  it('moderate: 30–60 g carbs', () => {
    expect(classifyMeal({ kcal: 400, protein: 25, carbs: 45, fat: 8 }, config)).toBe('moderate');
  });
  it('small: under 30 g carbs and low fat/fibre', () => {
    expect(classifyMeal({ kcal: 120, protein: 1, carbs: 27, fat: 0.3, fibre: 3 }, config)).toBe('small');
  });
  it('a small but fatty or fibrous snack counts as moderate', () => {
    expect(classifyMeal({ kcal: 250, protein: 8, carbs: 20, fat: 16 }, config)).toBe('moderate');
    expect(classifyMeal({ kcal: 180, protein: 6, carbs: 25, fat: 3, fibre: 8 }, config)).toBe('moderate');
  });
});

describe('trainingWindowRule (SPEC 5a)', () => {
  it('SPEC example: 85 g carbs at 12:00 → best window 14:00–15:00', () => {
    const r = trainingWindowRule(base(wed(12, 30), [entry(wed(12), 85)]), config)!;
    expect(r.message).toBe('You had 85 g carbs at 12:00, so your best training window is 14:00–15:00.');
    expect(r.nextAction).toBe('Train 14:00–15:00');
    expect(r.confidence).toBe('high');
    expect(r.because.join(' ')).toMatch(/large meal: train 2–3 h later/);
  });

  it('moderate meal → 1–2 h later', () => {
    const r = trainingWindowRule(base(wed(10), [entry(wed(10), 45)]), config)!;
    expect(r.message).toMatch(/best training window is 11:00–12:00/);
  });

  it('small carb snack → 30–60 min later', () => {
    const r = trainingWindowRule(base(wed(15), [entry(wed(15), 25, { kcal: 110, fat: 0.5, protein: 1 })]), config)!;
    expect(r.message).toMatch(/15:30–16:00/);
  });

  it('inside the window it says train now', () => {
    const r = trainingWindowRule(base(wed(14, 20), [entry(wed(12), 85)]), config)!;
    expect(r.title).toBe('Good time to train now');
    expect(r.nextAction).toBe('Train now, until 15:00');
  });

  it('nothing eaten in 4 h → 20–40 g fast carbs, then train 30–60 min later', () => {
    const r = trainingWindowRule(base(wed(15), [entry(wed(9), 80)]), config)!;
    expect(r.message).toBe(
      'Nothing eaten since 09:00. Have 20–40 g fast carbs (e.g. a banana, or 2 rice cakes with honey) now, then train 15:30–16:00.',
    );
  });

  it('respects unavailable times: Thursday work 14:00–20:00 pushes training to 20:00 with a top-up', () => {
    const r = trainingWindowRule(base(thu(12, 30), [entry(thu(12), 85)]), config)!;
    expect(r.message).toBe(
      "You had 85 g carbs at 12:00, but you're unavailable 14:00–20:00. Train from 20:00 and have 20–40 g fast carbs at 19:00–19:30 to top up.",
    );
    expect(r.because).toContain('Unavailable today 14:00–20:00');
  });

  it('clips the window so the session ends before an unavailable slot', () => {
    // Moderate meal at 11:00 → 12:00–13:00, but a 75-min session must end by 14:00.
    const r = trainingWindowRule(base(thu(11), [entry(thu(11), 45)]), config)!;
    expect(r.message).toMatch(/12:00–12:45/);
  });

  it('says so when no slot is left before bed', () => {
    const r = trainingWindowRule(base(wed(22), [entry(wed(21), 85)]), config)!;
    expect(r.title).toBe('No training window left today');
  });

  it('stays quiet on rest days or once the session is logged', () => {
    expect(trainingWindowRule({ ...base(wed(12, 30), [entry(wed(12), 85)]), needsSession: false }, config)).toBeNull();
  });
});

describe('freeStarts', () => {
  it('finds the first run of start times that avoid busy slots', () => {
    const busy = [{ start: thu(14), end: thu(20), label: '14:00–20:00' }];
    const slot = freeStarts(thu(12), thu(21), 60, busy, thu(23))!;
    expect(slot.first).toEqual(thu(12));
    expect(slot.last).toEqual(thu(13));
  });
});
