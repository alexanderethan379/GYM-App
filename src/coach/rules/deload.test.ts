import { describe, expect, it } from 'vitest';
import type { ExerciseSession, SetLike } from '../../domain/strength';
import { DEFAULT_COACH_CONFIG } from '../config';
import { activeDeload, deloadRule, liftTrends, type DeloadInput } from './deload';

const cfg = DEFAULT_COACH_CONFIG;
const now = new Date(2026, 11, 6, 18); // Sun 06/12/2026
const s = (reps: number, kg: number): SetLike => ({ reps, load: { kind: 'kg', kg } });
/** A session `daysAgo` days before now. */
const at = (daysAgo: number, sets: SetLike[]): ExerciseSession => ({
  sessionId: `s${daysAgo}`,
  at: new Date(2026, 11, 6 - daysAgo, 17).toISOString(),
  sets,
});

/** A lift whose best set moved from `before` to `after` (kg × 8). */
const lift = (name: string, before: number, after: number) => ({
  id: name.toLowerCase(),
  name,
  history: [at(30, [s(8, before), s(8, before)]), at(20, [s(8, before), s(8, before)]), at(10, [s(8, after), s(8, after)]), at(3, [s(8, after), s(8, after)])],
});

const input = (over: Partial<DeloadInput> = {}): DeloadInput => ({
  now,
  lifts: [lift('Bench', 70, 70), lift('Squat', 100, 97), lift('Row', 60, 60), lift('OHP', 40, 40), lift('RDL', 90, 92.5)],
  checkIns: [],
  deloads: [],
  ...over,
});

describe('liftTrends', () => {
  it('classifies each lift as up, flat or down', () => {
    const t = liftTrends(input(), cfg);
    expect(Object.fromEntries(t.map((x) => [x.name, x.status]))).toEqual({ Bench: 'flat', Squat: 'down', Row: 'flat', OHP: 'flat', RDL: 'up' });
  });

  it('more reps at the same weight counts as progress (volume up)', () => {
    const l = { id: 'b', name: 'Bench', history: [at(20, [s(8, 70), s(6, 70)]), at(5, [s(8, 70), s(8, 70)])] };
    expect(liftTrends({ now, lifts: [l] }, cfg)[0]!.status).toBe('up');
  });

  it('leaves out lifts with no session in either window', () => {
    const l = { id: 'b', name: 'Bench', history: [at(3, [s(8, 70)])] };
    expect(liftTrends({ now, lifts: [l] }, cfg)).toEqual([]);
  });
});

describe('deloadRule', () => {
  it('flags a deload when most lifts stalled or dropped for 2 weeks', () => {
    const rec = deloadRule(input(), cfg)!;
    expect(rec.id).toBe('deload:suggest');
    expect(rec.message).toContain('4 of 5 lifts have stalled or dropped for 2 weeks');
    expect(rec.message).toContain('90%');
    expect(rec.because[0]).toContain('4 of 5 lifts flat or down');
    expect(rec.because.join(' ')).toContain('Down: Squat −3%');
    expect(rec.action).toEqual({ kind: 'start-deload', days: 7 });
    expect(rec.confidence).toBe('low'); // 5 lifts is thin
  });

  it('stays quiet when most lifts are still progressing', () => {
    const lifts = [lift('Bench', 70, 72.5), lift('Squat', 100, 105), lift('Row', 60, 62.5), lift('OHP', 40, 40), lift('RDL', 90, 92.5)];
    expect(deloadRule(input({ lifts }), cfg)).toBeNull();
  });

  it('needs enough lifts with data', () => {
    expect(deloadRule(input({ lifts: [lift('Bench', 70, 70), lift('Squat', 100, 95)] }), cfg)).toBeNull();
  });

  it('poor sleep raises confidence and is listed in the reasons', () => {
    const lifts = [...input().lifts, lift('Curl', 15, 15), lift('Dip', 20, 20)];
    const checkIns = [5, 6, 5.5].map((h, i) => ({ day: `2026-12-0${4 + i}`, sleepHours: h }));
    const rec = deloadRule(input({ lifts, checkIns }), cfg)!;
    expect(rec.confidence).toBe('high');
    expect(rec.because.join(' ')).toContain('Average sleep 5.5 h');
  });

  it('does not flag again within the cooldown after a deload', () => {
    expect(deloadRule(input({ deloads: [{ start: '2026-11-16', end: '2026-11-22' }] }), cfg)).toBeNull();
    expect(deloadRule(input({ deloads: [{ start: '2026-10-05', end: '2026-10-11' }] }), cfg)?.id).toBe('deload:suggest');
  });

  it('during a deload, says how long is left instead', () => {
    const rec = deloadRule(input({ deloads: [{ start: '2026-12-03', end: '2026-12-09' }] }), cfg)!;
    expect(rec.id).toBe('deload:active');
    expect(rec.message).toContain('Deload until 09/12/2026 (4 days left)');
  });
});

describe('activeDeload', () => {
  it('covers the start and end days inclusive', () => {
    const p = [{ start: '2026-12-06', end: '2026-12-12' }];
    expect(activeDeload(p, now)).toBeDefined();
    expect(activeDeload(p, new Date(2026, 11, 12, 23))).toBeDefined();
    expect(activeDeload(p, new Date(2026, 11, 13, 0, 1))).toBeUndefined();
  });
});
