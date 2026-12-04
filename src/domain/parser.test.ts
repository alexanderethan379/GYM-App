import { describe, expect, it } from 'vitest';
import { describeSets, parseSets, type ParsedSet } from './parser';

const kg = (reps: number, weight: number): ParsedSet => ({ reps, load: { kind: 'kg', kg: weight } });

function sets(input: string): ParsedSet[] {
  const r = parseSets(input);
  if (!r.ok) throw new Error(`Expected "${input}" to parse, got: ${r.error}`);
  return r.sets;
}

describe('parseSets: examples from SPEC.md', () => {
  it('"2 sets 6 reps each 65kg" → 2 × 6 @ 65 kg', () => {
    expect(sets('2 sets 6 reps each 65kg')).toEqual([kg(6, 65), kg(6, 65)]);
  });

  it('"2x6 @ 65" and "2x6 65kg"', () => {
    expect(sets('2x6 @ 65')).toEqual([kg(6, 65), kg(6, 65)]);
    expect(sets('2x6 65kg')).toEqual([kg(6, 65), kg(6, 65)]);
  });

  it('"65kg 8, 7, 6" → three sets at 65 kg', () => {
    expect(sets('65kg 8, 7, 6')).toEqual([kg(8, 65), kg(7, 65), kg(6, 65)]);
  });

  it('"60 x 10, 62.5 x 8"', () => {
    expect(sets('60 x 10, 62.5 x 8')).toEqual([kg(10, 60), kg(8, 62.5)]);
  });

  it('"bw x 12" (bodyweight)', () => {
    expect(sets('bw x 12')).toEqual([{ reps: 12, load: { kind: 'bodyweight' } }]);
  });

  it('"+10kg x 8" (weighted dips/pull-ups)', () => {
    expect(sets('+10kg x 8')).toEqual([{ reps: 8, load: { kind: 'bodyweight-plus', addedKg: 10 } }]);
  });
});

describe('parseSets: variations', () => {
  it('handles spacing, case, × and "kgs"', () => {
    expect(sets('  2 X 6   @ 65KGS ')).toEqual([kg(6, 65), kg(6, 65)]);
    expect(sets('3×8 @ 22.5')).toEqual([kg(8, 22.5), kg(8, 22.5), kg(8, 22.5)]);
    expect(sets('2x6@65')).toEqual([kg(6, 65), kg(6, 65)]);
  });

  it('handles "3 sets of 8 @ 60"', () => {
    expect(sets('3 sets of 8 @ 60')).toEqual([kg(8, 60), kg(8, 60), kg(8, 60)]);
  });

  it('handles a single "60 x 10" and "60kg x 10"', () => {
    expect(sets('60 x 10')).toEqual([kg(10, 60)]);
    expect(sets('60kg x 10')).toEqual([kg(10, 60)]);
  });

  it('handles "bw+10 x 8" and "3x10 bw"', () => {
    expect(sets('bw+10 x 8')).toEqual([{ reps: 8, load: { kind: 'bodyweight-plus', addedKg: 10 } }]);
    expect(sets('3x10 bw')).toHaveLength(3);
  });

  it('handles mixed pairs including bodyweight', () => {
    expect(sets('bw x 12, +10kg x 8')).toEqual([
      { reps: 12, load: { kind: 'bodyweight' } },
      { reps: 8, load: { kind: 'bodyweight-plus', addedKg: 10 } },
    ]);
  });

  it('applies trailing RIR / RPE to every set', () => {
    expect(sets('2x6 @ 65 rir 2')).toEqual([
      { ...kg(6, 65), rir: 2 },
      { ...kg(6, 65), rir: 2 },
    ]);
    expect(sets('65kg 8, 7 rpe 9')).toEqual([
      { ...kg(8, 65), rpe: 9 },
      { ...kg(7, 65), rpe: 9 },
    ]);
  });
});

describe('parseSets: never guesses silently', () => {
  it('rejects an ambiguous "2x6" with no weight', () => {
    const r = parseSets('2x6');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/ambiguous/);
  });

  it('rejects "65 8, 7, 6" without a unit and explains why', () => {
    const r = parseSets('65 8, 7, 6');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/kg/);
  });

  it('rejects empty and unreadable input', () => {
    expect(parseSets('').ok).toBe(false);
    expect(parseSets('felt good today').ok).toBe(false);
  });

  it('warns about unusual values', () => {
    const r = parseSets('1x40 @ 60');
    expect(r.ok && r.warnings.length).toBeGreaterThan(0);
    const heavy = parseSets('400kg x 3');
    expect(heavy.ok && heavy.warnings[0]).toMatch(/heavy/);
  });
});

describe('describeSets', () => {
  it('summarises like a lifter writes it', () => {
    expect(describeSets(sets('2x6 @ 65'))).toBe('2 × 6 @ 65 kg');
    expect(describeSets(sets('65kg 8, 7, 6'))).toBe('8, 7, 6 @ 65 kg');
    expect(describeSets(sets('60 x 10, 62.5 x 8'))).toBe('1 × 10 @ 60 kg, 1 × 8 @ 62.5 kg');
    expect(describeSets(sets('+10kg x 8'))).toBe('1 × 8 @ BW + 10 kg');
  });
});
