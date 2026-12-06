import { describe, expect, it } from 'vitest';
import { parseSets } from '../../domain/parser';
import type { SetLike } from '../../domain/strength';
import { DEFAULT_COACH_CONFIG } from '../config';
import { changeTag, nextTarget, type NextTargetInput } from './autoProgression';

const s = (reps: number, kg: number): SetLike => ({ reps, load: { kind: 'kg', kg } });
const cfg = DEFAULT_COACH_CONFIG;

const input = (sets: SetLike[], over: Partial<NextTargetInput> = {}): NextTargetInput => ({
  repMin: 5,
  repMax: 9,
  plannedSets: 2,
  incrementKg: 2.5,
  last: { sessionId: 's1', at: '2026-12-01T17:00:00Z', sets },
  ...over,
});

describe('nextTarget (auto-progression)', () => {
  it('idea example: top of 5–9 on both sets → +2.5 kg next time, back to 5 reps', () => {
    const t = nextTarget(input([s(9, 65), s(9, 65)]), cfg)!;
    expect(t.kind).toBe('add-weight');
    expect(t.load).toEqual({ kind: 'kg', kg: 67.5 });
    expect(t.reps).toEqual([5, 5]);
    expect(t.changeKg).toBe(2.5);
    expect(changeTag(t)).toBe('+2.5 kg');
    expect(t.label).toBe('2×5 @ 67.5 kg');
    expect(nextTarget(input([s(9, 65), s(7, 65)]), cfg)!.label).toBe('9, 8 @ 65 kg');
  });

  it('SPEC example: Bench 3×8 @ 65 kg in a 6–8 range → 67.5 kg, aim 3×6', () => {
    const t = nextTarget(input([s(8, 65), s(8, 65), s(8, 65)], { repMin: 6, repMax: 8, plannedSets: 3 }), cfg)!;
    expect(t.load).toEqual({ kind: 'kg', kg: 67.5 });
    expect(t.reps).toEqual([6, 6, 6]);
  });

  it('only one set at the top: add a rep per set instead', () => {
    const t = nextTarget(input([s(9, 65), s(7, 65)]), cfg)!;
    expect(t.kind).toBe('add-reps');
    expect(t.load).toEqual({ kind: 'kg', kg: 65 });
    expect(t.reps).toEqual([9, 8]);
    expect(changeTag(t)).toBe('+1 rep');
  });

  it('fewer sets than planned at the top weight does not add weight', () => {
    const t = nextTarget(input([s(9, 65), s(9, 60)]), cfg)!;
    expect(t.kind).toBe('add-reps');
    expect(t.reps).toEqual([9, 9]);
  });

  it('a set below the range holds the weight and aims for the bottom', () => {
    const t = nextTarget(input([s(6, 70), s(4, 70)]), cfg)!;
    expect(t.kind).toBe('hold');
    expect(t.load).toEqual({ kind: 'kg', kg: 70 });
    expect(t.reps).toEqual([5, 5]);
    expect(changeTag(t)).toBeUndefined();
  });

  it('beating the top by 3+ reps on every set jumps two increments', () => {
    const t = nextTarget(input([s(12, 24), s(12, 24)], { incrementKg: 2 }), cfg)!;
    expect(t.load).toEqual({ kind: 'kg', kg: 28 });
    expect(t.reason).toContain('double jump');
  });

  it('bodyweight exercise at the top of the range adds a belt weight', () => {
    const bw: SetLike = { reps: 12, load: { kind: 'bodyweight' } };
    const t = nextTarget(input([bw, bw], { repMin: 8, repMax: 12 }), cfg)!;
    expect(t.load).toEqual({ kind: 'bodyweight-plus', addedKg: 2.5 });
    expect(t.quickEntry).toBe('+2.5kg x 8, 8');
  });

  it('ignores warm-up sets', () => {
    const t = nextTarget(input([{ ...s(10, 80), isWarmup: true }, s(9, 65), s(9, 65)]), cfg)!;
    expect(t.load).toEqual({ kind: 'kg', kg: 67.5 });
  });

  it('deload week: 90% of the weight rounded down to a loadable step, one set fewer', () => {
    const t = nextTarget(input([s(8, 65), s(7, 65)], { plannedSets: 3, deload: true }), cfg)!;
    expect(t.kind).toBe('deload');
    expect(t.load).toEqual({ kind: 'kg', kg: 57.5 }); // 58.5 → 57.5
    expect(t.reps).toEqual([7, 7]);
    expect(t.changeKg).toBe(-7.5);
    expect(changeTag(t)).toBe('−7.5 kg');
  });

  it('deload never drops below one set', () => {
    const t = nextTarget(input([s(8, 30)], { plannedSets: 1, incrementKg: 2, deload: true }), cfg)!;
    expect(t.reps).toHaveLength(1);
    expect(t.load).toEqual({ kind: 'kg', kg: 26 });
  });

  it('no history: no target (the first session sets the baseline)', () => {
    expect(nextTarget(input([], { last: undefined }), cfg)).toBeUndefined();
    expect(nextTarget(input([{ ...s(8, 60), isWarmup: true }]), cfg)).toBeUndefined();
  });

  it('quick-entry text round-trips through the parser', () => {
    const cases: SetLike[][] = [
      [s(9, 62.5), s(9, 62.5)],
      [s(6, 70), s(7, 70)],
      [
        { reps: 10, load: { kind: 'bodyweight' } },
        { reps: 9, load: { kind: 'bodyweight' } },
      ],
      [{ reps: 6, load: { kind: 'bodyweight-plus', addedKg: 10 } }],
    ];
    for (const sets of cases) {
      const t = nextTarget(input(sets, { repMin: 5, repMax: 12 }), cfg)!;
      const parsed = parseSets(t.quickEntry);
      expect(parsed.ok, t.quickEntry).toBe(true);
      if (parsed.ok) {
        expect(parsed.sets.map((x) => x.reps)).toEqual(t.reps);
        expect(parsed.sets[0]!.load).toEqual(t.load);
      }
    }
  });
});
