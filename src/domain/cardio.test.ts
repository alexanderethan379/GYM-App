import { describe, expect, it } from 'vitest';
import { cardioTotals, estimateCardioKcal, hrZones, intensityFromHr } from './cardio';

describe('estimateCardioKcal', () => {
  it('MET × kg × hours, rounded to 5', () => {
    // Incline walk Zone 2: 6 MET × 72.5 kg × 0.667 h = 290
    expect(estimateCardioKcal('incline walk', 'zone2', 40, 72.5)).toBe(290);
    expect(estimateCardioKcal('bike', 'hard', 30, 72.5)).toBe(365);
  });
  it('unknown types use a generic value; zero minutes is zero', () => {
    expect(estimateCardioKcal('skipping', 'moderate', 20, 72.5)).toBe(155);
    expect(estimateCardioKcal('walk', 'zone2', 0, 72.5)).toBe(0);
  });
});

describe('heart-rate zones', () => {
  const z = hrZones(19, 220, { min: 60, max: 70 });
  it('age 19: max 201, Zone 2 121–141', () => {
    expect(z).toEqual({ maxHr: 201, zone2: { min: 121, max: 141 }, hardFrom: 161 });
  });
  it('suggests an intensity from average HR', () => {
    expect(intensityFromHr(135, z)).toBe('zone2');
    expect(intensityFromHr(150, z)).toBe('moderate');
    expect(intensityFromHr(170, z)).toBe('hard');
  });
});

describe('cardioTotals', () => {
  it('sums sessions and Zone 2 minutes', () => {
    expect(
      cardioTotals([
        { at: '', type: 'walk', minutes: 40, intensity: 'zone2' },
        { at: '', type: 'run', minutes: 20, intensity: 'hard' },
      ]),
    ).toEqual({ sessions: 2, minutes: 60, zone2Minutes: 40 });
  });
});
