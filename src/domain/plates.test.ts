import { describe, expect, it } from 'vitest';
import { platesFor } from './plates';

describe('platesFor (20 kg bar)', () => {
  it('loads 100 kg as 25 + 15 per side', () => {
    expect(platesFor(100)).toEqual({ perSide: [25, 15], achievedKg: 100, exact: true });
  });
  it('loads 67.5 kg as 20 + 2.5 + 1.25 per side', () => {
    expect(platesFor(67.5)).toEqual({ perSide: [20, 2.5, 1.25], achievedKg: 67.5, exact: true });
  });
  it('returns an empty bar at or below 20 kg', () => {
    expect(platesFor(20)).toEqual({ perSide: [], achievedKg: 20, exact: true });
    expect(platesFor(15).exact).toBe(false);
  });
  it('rounds down when the target cannot be made exactly', () => {
    const r = platesFor(66);
    expect(r.achievedKg).toBe(65);
    expect(r.exact).toBe(false);
  });
  it('supports a different bar and plate set', () => {
    expect(platesFor(45, 15, [10, 5]).perSide).toEqual([10, 5]);
  });
});
