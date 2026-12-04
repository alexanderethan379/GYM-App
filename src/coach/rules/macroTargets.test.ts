import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG, mergeConfig } from '../config';
import { applyCalorieGuardrails } from './guardrails';
import { dayTypeFor, macroTargets, mifflinStJeorBmr } from './macroTargets';

const ethan = { sex: 'male' as const, age: 19, heightCm: 180, weightKg: 72.5, activityFactor: 1.55 };

describe('mifflinStJeorBmr', () => {
  it('matches the formula for Ethan (SPEC seed data)', () => {
    // 10×72.5 + 6.25×180 − 5×19 + 5 = 1760
    expect(mifflinStJeorBmr(ethan)).toBe(1760);
    expect(mifflinStJeorBmr({ ...ethan, sex: 'female' })).toBe(1594);
  });
});

describe('macroTargets (SPEC 5c)', () => {
  it('starting targets: BMR × activity + 250, protein 2 g/kg, fat ≥ 0.8 g/kg, carbs fill the rest', () => {
    const t = macroTargets({ stats: ethan, weightSource: 'trend', dayType: 'training' }, DEFAULT_COACH_CONFIG);
    expect(t.bmr).toBe(1760);
    expect(t.maintenance).toBe(2728);
    expect(t.protein).toBe(145);
    expect(t.fat).toBe(83); // 25% of 2,978 kcal beats the 58 g floor
    expect(t.carbs).toBe(433); // 413 g base + 20 g training day
    expect(t.kcal).toBe(3059);
    expect(t.because.join(' ')).toMatch(/maintenance \+ 250 kcal = 2978 kcal/);
    expect(t.confidence).toBe('medium');
  });

  it('rest days carry fewer carbs, protein and fat unchanged', () => {
    const train = macroTargets({ stats: ethan, weightSource: 'trend', dayType: 'training' }, DEFAULT_COACH_CONFIG);
    const rest = macroTargets({ stats: ethan, weightSource: 'trend', dayType: 'rest' }, DEFAULT_COACH_CONFIG);
    expect(train.carbs - rest.carbs).toBe(80);
    expect(rest.protein).toBe(train.protein);
    expect(rest.fat).toBe(train.fat);
    expect(rest.because).toContain('Rest day: carbs −60 g');
  });

  it('respects config overrides (protein 2.2 g/kg)', () => {
    const t = macroTargets({ stats: ethan, weightSource: 'trend', dayType: 'training' }, mergeConfig({ nutrition: { proteinGPerKg: 2.2 } }));
    expect(t.protein).toBe(160);
  });

  it('uses the fat floor when calories are low', () => {
    const t = macroTargets(
      { stats: ethan, weightSource: 'trend', dayType: 'training', baseKcal: 1800 },
      mergeConfig({ nutrition: { fatPctOfKcal: 0.2 } }),
    );
    expect(t.fat).toBe(58); // 0.8 × 72.5 beats 20% of kcal
  });

  it('is low confidence when bodyweight only comes from the profile', () => {
    expect(macroTargets({ stats: ethan, weightSource: 'profile', dayType: 'rest' }, DEFAULT_COACH_CONFIG).confidence).toBe('low');
  });

  it('passes adjusted calories through the guardrails', () => {
    const t = macroTargets({ stats: ethan, weightSource: 'trend', dayType: 'training', baseKcal: 1500 }, DEFAULT_COACH_CONFIG);
    expect(t.because.join(' ')).toMatch(/Raised to 2228 kcal: deficit capped at 500/);
  });
});

describe('applyCalorieGuardrails (SPEC 5g)', () => {
  const ctx = { bmr: 1760, maintenance: 2728, weightKg: 72.5 };
  it('leaves a surplus alone', () => {
    expect(applyCalorieGuardrails(2978, ctx, DEFAULT_COACH_CONFIG)).toEqual({ kcal: 2978, notes: [] });
  });
  it('caps the deficit at 500 kcal/day', () => {
    expect(applyCalorieGuardrails(2000, ctx, DEFAULT_COACH_CONFIG).kcal).toBe(2228);
  });
  it('never goes below BMR', () => {
    const r = applyCalorieGuardrails(1500, { bmr: 1760, maintenance: 2100, weightKg: 72.5 }, DEFAULT_COACH_CONFIG);
    expect(r.kcal).toBe(1760);
    expect(r.notes[0]).toMatch(/never below your estimated BMR/);
  });
  it('caps planned loss at 1% bodyweight per week for lighter people', () => {
    // 45 kg: 1%/week = 0.45 kg × 7,700 / 7 = 495 kcal/day
    const r = applyCalorieGuardrails(1000, { bmr: 1200, maintenance: 2000, weightKg: 45 }, DEFAULT_COACH_CONFIG);
    expect(r.kcal).toBe(1505);
  });
});

describe('dayTypeFor', () => {
  it('uses planned rest days unless a session was logged', () => {
    const sunday = new Date(2026, 11, 6);
    const monday = new Date(2026, 11, 7);
    expect(dayTypeFor(sunday, false, [0])).toBe('rest');
    expect(dayTypeFor(sunday, true, [0])).toBe('training');
    expect(dayTypeFor(monday, false, [0])).toBe('training');
  });
});
