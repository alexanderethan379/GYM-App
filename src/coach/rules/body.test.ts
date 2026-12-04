import { describe, expect, it } from 'vitest';
import { addDays } from '../../lib/dates';
import { DEFAULT_COACH_CONFIG as config } from '../config';
import { rapidLossRule, stepsRule, weightJumpRule } from './body';

const now = new Date(2026, 11, 4, 9, 0);
const w = (daysAgo: number, kg: number) => ({ at: addDays(new Date(2026, 11, 4, 7, 30), -daysAgo).toISOString(), kg });

describe('weightJumpRule (SPEC 5g)', () => {
  it('flags a sudden overnight jump so the data can be checked', () => {
    const r = weightJumpRule([w(2, 72.4), w(1, 72.5), w(0, 74.3)], now, config)!;
    expect(r.message).toMatch(/^72.5 → 74.3 kg overnight \(\+1.8 kg\)\. Check it was a morning weigh-in/);
    expect(r.action).toEqual({ kind: 'check-weigh-ins' });
  });
  it('ignores normal fluctuation', () => {
    expect(weightJumpRule([w(1, 72.5), w(0, 73.3)], now, config)).toBeNull();
  });
  it('ignores old readings', () => {
    expect(weightJumpRule([w(9, 72.5), w(8, 75)], now, config)).toBeNull();
  });
});

describe('rapidLossRule (SPEC 5g)', () => {
  it('flags loss faster than 1 % a week', () => {
    const data = Array.from({ length: 21 }, (_, i) => w(20 - i, 75 - i * 0.15));
    const r = rapidLossRule(data, now, config)!;
    expect(r.title).toBe('Losing weight fast');
  });
  it('quiet during a normal lean bulk', () => {
    const data = Array.from({ length: 21 }, (_, i) => w(20 - i, 72 + i * 0.03));
    expect(rapidLossRule(data, now, config)).toBeNull();
  });
});

describe('stepsRule', () => {
  const days = (steps: number[]) => steps.map((s, i) => ({ day: `2026-12-0${i + 1}`, steps: s }));
  it('flags an average well under the 10k target', () => {
    const r = stepsRule(days([7000, 8000, 7500]), 10000, config)!;
    expect(r.message).toMatch(/averaging 7,500 a day vs your 10,000 target/);
  });
  it('quiet when close to target or with too little data', () => {
    expect(stepsRule(days([9500, 9200, 10100]), 10000, config)).toBeNull();
    expect(stepsRule(days([4000, 5000]), 10000, config)).toBeNull();
  });
});
