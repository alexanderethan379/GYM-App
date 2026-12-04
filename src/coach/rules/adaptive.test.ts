import { describe, expect, it } from 'vitest';
import { addDays } from '../../lib/dates';
import { DEFAULT_COACH_CONFIG as config } from '../config';
import { adaptiveCaloriesRule, estimateTdee, type AdaptiveInput } from './adaptive';

const now = new Date(2026, 11, 4, 9, 0); // Friday 04/12/2026

/** Daily weigh-ins for `days` days ending yesterday, rising `kgPerWeek`. */
function weighIns(days: number, kgPerWeek: number, start = 72) {
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(new Date(2026, 11, 4, 7, 30), i - days);
    return { at: d.toISOString(), kg: start + (kgPerWeek / 7) * i };
  });
}

function food(days: number, kcal: number) {
  return Array.from({ length: days }, (_, i) => {
    const d = addDays(new Date(2026, 11, 4, 13, 0), i - days);
    return { at: d.toISOString(), kcal };
  });
}

const input = (over: Partial<AdaptiveInput>): AdaptiveInput => ({
  now,
  entries: food(21, 3100),
  weighIns: weighIns(21, 0.3),
  currentKcal: 3100,
  weightKg: 72,
  ...over,
});

describe('estimateTdee (SPEC 5d)', () => {
  it('average intake minus 7,700 kcal per kg of trend gain', () => {
    const est = estimateTdee(input({}), config)!;
    expect(est.days).toBe(14);
    expect(est.loggedDays).toBe(14);
    expect(est.avgIntake).toBe(3100);
    expect(est.deltaKg).toBeCloseTo(0.6, 5);
    // 3,100 − 0.6 × 7,700 / 14 = 2,770
    expect(est.tdee).toBeCloseTo(2770, 0);
  });
});

describe('adaptiveCaloriesRule (SPEC 5d)', () => {
  it('SPEC example: trend +0.6 kg in 2 weeks (target +0.36 kg) → 3,100 to 3,000 kcal', () => {
    const r = adaptiveCaloriesRule(input({}), config)!;
    expect(r.message).toBe('Trend +0.6 kg in 2 weeks (target +0.36 kg). Lower the daily target from 3,100 to 3,000 kcal.');
    expect(r.action).toEqual({ kind: 'set-calorie-target', fromKcal: 3100, kcal: 3000, maintenanceKcal: 2770 });
    expect(r.confidence).toBe('high');
  });

  it('gaining too slowly raises the target; far off target takes the bigger 150 kcal step', () => {
    const r = adaptiveCaloriesRule(input({ weighIns: weighIns(21, -0.05) }), config)!;
    expect(r.title).toBe('Raise calories to 3,250 kcal');
  });

  it('within ±0.1 %/week of target: no change', () => {
    // 0.25 % of 72 kg = 0.18 kg/week.
    const r = adaptiveCaloriesRule(input({ weighIns: weighIns(21, 0.18) }), config)!;
    expect(r.title).toBe('Calories on target');
    expect(r.action).toBeUndefined();
  });

  it('holds off raising the target when intake is well under it', () => {
    const r = adaptiveCaloriesRule(input({ weighIns: weighIns(21, 0), entries: food(21, 2700) }), config)!;
    expect(r.title).toBe('Eat to your target first');
    expect(r.message).toMatch(/intake averaged 2,700 vs your 3,100 kcal target/);
  });

  it('low confidence until 14 days of data', () => {
    const r = adaptiveCaloriesRule(input({ entries: food(8, 3100) }), config)!;
    expect(r.confidence).toBe('low');
    expect(r.message).toMatch(/8 of 14 days logged/);
  });

  it('waits a week between adjustments', () => {
    expect(adaptiveCaloriesRule(input({ lastChangeAt: addDays(now, -3).toISOString() }), config)).toBeNull();
    expect(adaptiveCaloriesRule(input({ lastChangeAt: addDays(now, -7).toISOString() }), config)).not.toBeNull();
  });
});
