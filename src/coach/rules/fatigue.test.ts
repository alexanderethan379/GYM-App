import { describe, expect, it } from 'vitest';
import type { SetLike } from '../../domain/strength';
import { DEFAULT_COACH_CONFIG as config } from '../config';
import { fatigueRule, repsDropped } from './fatigue';

const sets = (kg: number, ...reps: number[]): SetLike[] => reps.map((r) => ({ reps: r, load: { kind: 'kg', kg } }));

const dropped = [
  { name: 'Incline DB press', sets: sets(26, 7, 6), previous: sets(26, 8, 7) },
  { name: 'Pec deck', sets: sets(55, 7, 6), previous: sets(55, 8, 8) },
  { name: 'Cable lateral raise', sets: sets(7.5, 12, 11), previous: sets(7.5, 11, 10) },
];

describe('repsDropped', () => {
  it('fewer reps at the same weight', () => expect(repsDropped(sets(60, 8, 6), sets(60, 8, 7))).toBe(true));
  it('more weight is never a drop', () => expect(repsDropped(sets(62.5, 6, 5), sets(60, 9, 9))).toBe(false));
  it('less weight is a drop', () => expect(repsDropped(sets(57.5, 9, 9), sets(60, 8, 8))).toBe(true));
  it('same or more reps is fine', () => expect(repsDropped(sets(60, 8, 8), sets(60, 8, 7))).toBe(false));
});

describe('fatigueRule (SPEC 5f)', () => {
  it('reps down on 2+ exercises plus poor sleep → lighter session, high priority', () => {
    const r = fatigueRule({ exercises: dropped, dayName: 'Push', sleepHours: 5.5 }, config)!;
    expect(r.priority).toBe(1);
    expect(r.nextAction).toBe('Lighter session today');
    expect(r.message).toMatch(/^Reps dropped on 2 exercises last session and you slept 5.5 h\. Take a lighter session today/);
    expect(r.because[0]).toBe('Reps dropped vs the previous session on: Incline DB press, Pec deck (Push)');
  });

  it('without sleep data it still flags, at medium confidence', () => {
    const r = fatigueRule({ exercises: dropped, dayName: 'Push' }, config)!;
    expect(r.confidence).toBe('medium');
    expect(r.because).toContain('Sleep not logged last night');
  });

  it('good sleep: lower priority, no lighter session yet', () => {
    const r = fatigueRule({ exercises: dropped, dayName: 'Push', sleepHours: 8 }, config)!;
    expect(r.priority).toBe(3);
    expect(r.nextAction).toBeUndefined();
  });

  it('one exercise down is normal variation', () => {
    expect(fatigueRule({ exercises: dropped.slice(1), dayName: 'Push', sleepHours: 5 }, config)).toBeNull();
  });
});
