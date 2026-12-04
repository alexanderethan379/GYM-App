import { describe, expect, it } from 'vitest';
import type { SetLike } from '../../domain/strength';
import { DEFAULT_COACH_CONFIG } from '../config';
import { countHardSets, plannedWeeklySets, volumeRule } from './volume';

const hard = (n: number, rir?: number): SetLike[] =>
  Array.from({ length: n }, () => ({ reps: 10, load: { kind: 'kg', kg: 10 }, ...(rir !== undefined && { rir }) }));

const lateral = { primary: ['side-delts'] as const, secondary: [] as const };
const press = { primary: ['chest'] as const, secondary: ['triceps', 'front-delts'] as const };

describe('countHardSets', () => {
  it('counts primary as 1 and secondary as 0.5, skipping easy and warm-up sets', () => {
    const out = countHardSets(
      [
        { muscles: lateral, sets: [...hard(4), ...hard(2, 6)] },
        { muscles: press, sets: [...hard(3), { ...hard(1)[0]!, isWarmup: true }] },
      ],
      DEFAULT_COACH_CONFIG,
    );
    expect(out['side-delts']).toBe(4);
    expect(out.chest).toBe(3);
    expect(out.triceps).toBe(1.5);
  });
});

describe('volumeRule', () => {
  it('SPEC example: "Side delts: 6 hard sets this week vs a 12–20 target."', () => {
    const sets = countHardSets([{ muscles: lateral, sets: hard(6) }], DEFAULT_COACH_CONFIG);
    const recs = volumeRule(sets, ['side-delts', 'upper-back', 'chest'], DEFAULT_COACH_CONFIG, {
      label: 'this week',
      confidence: 'high',
    });
    const side = recs.find((r) => r.id === 'volume-low:side-delts')!;
    expect(side.message).toBe('Side delts: 6 hard sets this week vs a 12–20 target.');
    expect(side.priority).toBe(1);
  });

  it('flags when upper body volume dwarfs lower body', () => {
    const sets = plannedWeeklySets(
      [
        { timesPerWeek: 2, exercises: [{ muscles: press, sets: 12 }] },
        { timesPerWeek: 2, exercises: [{ muscles: { primary: ['quads'], secondary: [] }, sets: 4 }] },
      ],
      DEFAULT_COACH_CONFIG,
    );
    const recs = volumeRule(sets, [], DEFAULT_COACH_CONFIG, { label: 'planned per week', confidence: 'high' });
    expect(recs.some((r) => r.id === 'volume-balance')).toBe(true);
  });

  it('skips muscles with no minimum (covered by indirect work)', () => {
    const sets = countHardSets([], DEFAULT_COACH_CONFIG);
    const recs = volumeRule(sets, [], DEFAULT_COACH_CONFIG, { label: 'this week', confidence: 'low' });
    expect(recs.some((r) => r.id === 'volume-low:front-delts')).toBe(false);
  });
});
