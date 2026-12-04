import { describe, expect, it } from 'vitest';
import type { ExerciseSession, SetLike } from '../../domain/strength';
import { DEFAULT_COACH_CONFIG } from '../config';
import { stallRule } from './stall';

const s = (reps: number, kg: number): SetLike => ({ reps, load: { kind: 'kg', kg } });
const session = (day: number, sets: SetLike[]): ExerciseSession => ({
  sessionId: `s${day}`,
  at: new Date(2026, 10, day, 17).toISOString(),
  sets,
});

const input = (history: ExerciseSession[]) => ({
  exerciseId: 'bench',
  exerciseName: 'Bench',
  repMin: 6,
  repMax: 8,
  history,
});

describe('stallRule', () => {
  it('flags no progress in 3 sessions', () => {
    const rec = stallRule(
      input([
        session(1, [s(8, 65), s(8, 65)]),
        session(4, [s(8, 65), s(7, 65)]),
        session(8, [s(8, 65), s(8, 65)]),
        session(11, [s(7, 65), s(7, 65)]),
      ]),
      DEFAULT_COACH_CONFIG,
    )!;
    expect(rec).not.toBeNull();
    expect(rec.message).toContain('has not progressed in 3 sessions');
    expect(rec.because.join(' ')).toContain('e1RM');
  });

  it('suggests a deload when strength is dropping', () => {
    const rec = stallRule(
      input([
        session(1, [s(8, 70)]),
        session(4, [s(8, 67.5)]),
        session(8, [s(7, 67.5)]),
        session(11, [s(6, 65)]),
      ]),
      DEFAULT_COACH_CONFIG,
    )!;
    expect(rec.message).toContain('deload');
  });

  it('more reps on the weaker set counts as progress (double progression)', () => {
    expect(
      stallRule(
        input([
          session(1, [s(8, 65), s(6, 65)]),
          session(4, [s(8, 65), s(6, 65)]),
          session(8, [s(8, 65), s(7, 65)]),
          session(11, [s(8, 65), s(7, 65)]),
        ]),
        DEFAULT_COACH_CONFIG,
      ),
    ).toBeNull();
  });

  it('stays quiet when any recent session set a new best', () => {
    expect(
      stallRule(
        input([
          session(1, [s(8, 65)]),
          session(4, [s(8, 65)]),
          session(8, [s(8, 67.5)]),
          session(11, [s(7, 67.5)]),
        ]),
        DEFAULT_COACH_CONFIG,
      ),
    ).toBeNull();
  });

  it('needs more than 3 sessions of history', () => {
    expect(stallRule(input([session(1, [s(8, 65)]), session(4, [s(8, 65)])]), DEFAULT_COACH_CONFIG)).toBeNull();
  });
});
