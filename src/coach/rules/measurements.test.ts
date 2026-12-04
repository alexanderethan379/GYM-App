import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG as config } from '../config';
import { waistRule } from './measurements';

const day = (d: number, h = 7): string => new Date(2026, 10, d, h, 30).toISOString();
/** Daily weigh-ins from 1 Nov at `start`, gaining `perDay`. */
const weighIns = (start: number, perDay: number, days = 30) =>
  Array.from({ length: days }, (_, i) => ({ at: day(i + 1), kg: start + i * perDay }));

describe('waistRule (SPEC 4: waist rising faster than weight)', () => {
  it('flags waist +2 cm while weight rose only ~0.5 %', () => {
    const r = waistRule(
      [
        { at: day(3), waistCm: 78 },
        { at: day(12), waistCm: 78.8 },
        { at: day(24), waistCm: 80 },
      ],
      weighIns(72.5, 0.02),
      config,
    );
    expect(r).not.toBeNull();
    expect(r!.id).toBe('waist-vs-weight');
    expect(r!.message).toMatch(/^Waist \+2 cm/);
    expect(r!.because[0]).toContain('78 cm on 03/11/2026 → 80 cm on 24/11/2026');
    expect(r!.confidence).toBe('medium');
  });

  it('stays quiet when weight rises proportionally faster than the waist', () => {
    const r = waistRule(
      [
        { at: day(3), waistCm: 78 },
        { at: day(24), waistCm: 79 },
      ],
      weighIns(72.5, 0.1),
      config,
    );
    expect(r).toBeNull();
  });

  it('ignores changes under the tape-noise threshold', () => {
    expect(waistRule([{ at: day(3), waistCm: 78 }, { at: day(24), waistCm: 78.8 }], weighIns(72.5, 0), config)).toBeNull();
  });

  it('needs two measurements at least 14 days apart', () => {
    expect(waistRule([{ at: day(10), waistCm: 78 }, { at: day(20), waistCm: 81 }], weighIns(72.5, 0), config)).toBeNull();
  });

  it('has low confidence with only two measurements', () => {
    const r = waistRule([{ at: day(3), waistCm: 78 }, { at: day(24), waistCm: 80 }], weighIns(72.5, 0), config);
    expect(r!.confidence).toBe('low');
  });
});
