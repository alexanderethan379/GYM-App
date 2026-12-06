import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG } from '../coach/config';
import { liftPoints, liftTrend, prTable, projectGoal, type LiftPoint } from './projection';

const S = DEFAULT_COACH_CONFIG.projection;
const now = new Date('2026-12-06T12:00:00Z');
const daysAgo = (d: number): Date => new Date(now.getTime() - d * 86_400_000);
const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

describe('projectGoal', () => {
  it('gives the date 73 kg reaches 80 kg at +0.34 kg/week (about 21 weeks, late April)', () => {
    const p = projectGoal({ currentKg: 73, goalKg: 80, kgPerWeek: 0.34, now }, S);
    expect(p.status).toBe('on-track');
    if (p.status !== 'on-track') return;
    expect(p.weeks).toBeCloseTo(20.59, 1);
    expect(dayKey(p.date)).toBe('2027-04-29');
    expect(p.earliest.getTime()).toBeLessThan(p.date.getTime());
    expect(p.latest.getTime()).toBeGreaterThan(p.date.getTime());
  });

  it('works for a cut too (losing towards a lower goal)', () => {
    const p = projectGoal({ currentKg: 85, goalKg: 80, kgPerWeek: -0.5, now }, S);
    expect(p.status).toBe('on-track');
    if (p.status === 'on-track') expect(p.weeks).toBeCloseTo(10, 5);
  });

  it('says flat when the rate is tiny', () => {
    expect(projectGoal({ currentKg: 73, goalKg: 80, kgPerWeek: 0.02, now }, S).status).toBe('flat');
  });

  it('says away when moving the wrong way', () => {
    expect(projectGoal({ currentKg: 73, goalKg: 80, kgPerWeek: -0.3, now }, S).status).toBe('away');
  });

  it('says reached at the goal', () => {
    expect(projectGoal({ currentKg: 80.02, goalKg: 80, kgPerWeek: 0.3, now }, S).status).toBe('reached');
  });
});

describe('liftTrend', () => {
  // Bench e1RM rising 0.8 kg a week, one session a week for 8 weeks.
  const bench: LiftPoint[] = Array.from({ length: 8 }, (_, i) => ({ at: daysAgo(49 - i * 7), e1rm: 90.4 + 0.8 * i }));

  it('fits the weekly gain and projects 12 weeks ahead', () => {
    const t = liftTrend(bench, now, S);
    expect(t).toBeDefined();
    expect(t!.kgPerWeek).toBeCloseTo(0.8, 5);
    expect(t!.current).toBeCloseTo(96, 5);
    expect(t!.projected).toBeCloseTo(96 + 0.8 * 12, 5);
    expect(t!.confidence).toBe('high');
  });

  it('names the next round-number milestone and when', () => {
    const t = liftTrend(bench, now, S)!;
    expect(t.milestone?.kg).toBe(100);
    // 4 kg at 0.8 kg a week = 5 weeks.
    expect(dayKey(t.milestone!.date)).toBe(dayKey(new Date(now.getTime() + 35 * 86_400_000)));
  });

  it('skips a milestone that is less than a week away', () => {
    // Rising 1 kg a week, fitted 99.5 now: 100 is days away, so the next milestone is 105.
    const pts = Array.from({ length: 6 }, (_, i) => ({ at: daysAgo(35 - i * 7), e1rm: 94.5 + i }));
    const t = liftTrend(pts, now, S)!;
    expect(t.milestone?.kg).toBe(105);
  });

  it('ignores sessions older than the window', () => {
    const old = [{ at: daysAgo(200), e1rm: 50 }, ...bench];
    expect(liftTrend(old, now, S)!.kgPerWeek).toBeCloseTo(0.8, 5);
  });

  it('returns nothing with too few sessions or too short a span', () => {
    expect(liftTrend(bench.slice(-2), now, S)).toBeUndefined();
    expect(liftTrend([{ at: daysAgo(6), e1rm: 90 }, { at: daysAgo(3), e1rm: 91 }, { at: daysAgo(1), e1rm: 92 }], now, S)).toBeUndefined();
  });

  it('is low confidence on thin data and has no milestone when stalled', () => {
    const flat = [{ at: daysAgo(21), e1rm: 91 }, { at: daysAgo(14), e1rm: 91 }, { at: daysAgo(1), e1rm: 91 }];
    const t = liftTrend(flat, now, S)!;
    expect(t.confidence).toBe('low');
    expect(t.kgPerWeek).toBeCloseTo(0, 5);
    expect(t.milestone).toBeUndefined();
  });
});

describe('liftPoints', () => {
  it('turns sessions into best e1RM per session (Epley)', () => {
    const pts = liftPoints([
      { sessionId: 'a', at: daysAgo(7).toISOString(), sets: [{ reps: 8, load: { kind: 'kg', kg: 80 } }, { reps: 6, load: { kind: 'kg', kg: 80 } }] },
    ]);
    expect(pts).toHaveLength(1);
    expect(pts[0]!.e1rm).toBeCloseTo(80 * (1 + 8 / 30), 5);
  });
});

describe('prTable', () => {
  it('lists the all-time best, the 4-week change and flags new PRs', () => {
    const rows = prTable(
      new Map([
        ['incline', [{ at: daysAgo(35), e1rm: 39 }, { at: daysAgo(14), e1rm: 40 }, { at: daysAgo(1), e1rm: 41.6 }]],
        ['squat', [{ at: daysAgo(40), e1rm: 120 }, { at: daysAgo(5), e1rm: 118 }]],
      ]),
      now,
      S,
    );
    expect(rows.map((r) => r.exerciseId)).toEqual(['incline', 'squat']);
    expect(rows[0]!.isNew).toBe(true);
    expect(rows[0]!.change).toBeCloseTo(2.6, 5);
    expect(rows[1]!.isNew).toBe(false);
    expect(rows[1]!.change).toBe(0);
  });

  it('does not call a first-ever session a PR', () => {
    const rows = prTable(new Map([['row', [{ at: daysAgo(2), e1rm: 60 }]]]), now, S);
    expect(rows[0]!.isNew).toBe(false);
  });
});
