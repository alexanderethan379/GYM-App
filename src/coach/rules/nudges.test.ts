import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG as config } from '../config';
import { nudgeRules } from './nudges';

const at = (h: number, m = 0): Date => new Date(2026, 11, 4, h, m);

describe('nudgeRules (in-app reminders)', () => {
  it('nudges a weigh-in and check-in in the morning', () => {
    const ids = nudgeRules({ now: at(8, 30), wakeTime: '08:00', weighedInToday: false, reviewUnseen: false }, config).map((r) => r.id);
    expect(ids).toEqual(['nudge:weigh-in', 'nudge:check-in']);
  });

  it('stays quiet before waking, once weighed in and after midday', () => {
    expect(nudgeRules({ now: at(7, 30), wakeTime: '08:00', weighedInToday: false, reviewUnseen: false }, config)).toEqual([]);
    expect(nudgeRules({ now: at(9), wakeTime: '08:00', weighedInToday: true, checkIn: { sleepHours: 7 }, reviewUnseen: false }, config)).toEqual([]);
    const late = nudgeRules({ now: at(13), wakeTime: '08:00', weighedInToday: false, checkIn: { sleepHours: 7 }, reviewUnseen: false }, config);
    expect(late).toEqual([]);
  });

  it('shows the weekly review until it is opened, with its summary', () => {
    const [r] = nudgeRules(
      { now: at(19), wakeTime: '08:00', weighedInToday: true, checkIn: { sleepHours: 7 }, reviewUnseen: true, reviewSummary: '5/6 sessions, 3 PRs, +0.2 kg trend: on target.' },
      config,
    );
    expect(r).toMatchObject({ id: 'nudge:review', message: '5/6 sessions, 3 PRs, +0.2 kg trend: on target.', action: { kind: 'open-review' } });
    expect(r!.because.length).toBeGreaterThan(0);
  });
});
