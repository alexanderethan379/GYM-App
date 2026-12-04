import { describe, expect, it } from 'vitest';
import type { SetLike } from '../../domain/strength';
import { progressionRule, type ProgressionInput } from './progression';

const s = (reps: number, kg: number): SetLike => ({ reps, load: { kind: 'kg', kg } });

const bench = (sets: SetLike[], over: Partial<ProgressionInput> = {}): ProgressionInput => ({
  exerciseId: 'bench',
  exerciseName: 'Bench',
  repMin: 6,
  repMax: 8,
  plannedSets: 3,
  incrementKg: 2.5,
  last: { sessionId: 's1', at: '2026-12-01T17:00:00Z', sets },
  ...over,
});

describe('progressionRule (double progression)', () => {
  it('SPEC example: 3×8 @ 65 kg, all reps hit → try 67.5 kg, aim 3×6+', () => {
    const rec = progressionRule(bench([s(8, 65), s(8, 65), s(8, 65)]))!;
    expect(rec.message).toBe('Bench: 3×8 @ 65 kg, all reps hit. Try 67.5 kg next session, aim 3×6+.');
    expect(rec.because.length).toBeGreaterThan(0);
    expect(rec.confidence).toBe('high');
  });

  it('uses the configured dumbbell increment', () => {
    const rec = progressionRule(
      bench([s(9, 24), s(9, 24)], { exerciseName: 'Incline DB press', repMin: 5, repMax: 9, plannedSets: 2, incrementKg: 2 }),
    )!;
    expect(rec.message).toContain('Try 26 kg');
    expect(rec.message).toContain('aim 2×5+');
  });

  it('asks for more reps while still inside the range', () => {
    const rec = progressionRule(bench([s(8, 65), s(7, 65), s(6, 65)]))!;
    expect(rec.title).toBe('Bench: add reps');
    expect(rec.message).toContain('stay at 65 kg and beat 8, 7, 6');
  });

  it('does not add weight if fewer sets than planned hit the top', () => {
    const rec = progressionRule(bench([s(8, 65), s(8, 65)]))!;
    expect(rec.title).toBe('Bench: add reps');
  });

  it('holds the weight when reps fall below the range', () => {
    const rec = progressionRule(bench([s(6, 67.5), s(5, 67.5), s(4, 67.5)]))!;
    expect(rec.title).toBe('Bench: hold the weight');
    expect(rec.message).toContain('drop to 65 kg');
  });

  it('returns nothing without a previous session', () => {
    expect(progressionRule(bench([], { last: undefined }))).toBeNull();
  });
});
