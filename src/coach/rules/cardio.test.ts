import { describe, expect, it } from 'vitest';
import { addDays } from '../../lib/dates';
import { DEFAULT_COACH_CONFIG as config } from '../config';
import type { DayFocus, PlannedDay } from '../types';
import { cardioRule, planCardio } from './cardio';

const monday = new Date(2026, 10, 30); // Mon 30/11/2026
const week = (foci: DayFocus[]): PlannedDay[] => foci.map((focus, i) => ({ date: addDays(monday, i), focus, name: focus }));
const wednesday = new Date(2026, 11, 2, 9, 0);

describe('cardioRule (SPEC 5e)', () => {
  it('SPEC example: none Mon/Tue → Wed incline walk after upper, Fri Zone 2 bike, Sat walk, still 120 min', () => {
    const r = cardioRule({ now: wednesday, logged: [], week: week(['push', 'pull', 'push', 'legs', 'pull', 'push', 'legs']) }, config)!;
    expect(r.message).toBe(
      'No cardio Monday or Tuesday. Plan: Wed 40 min incline walk after upper, Fri 40 min Zone 2 bike after upper, Sat 40 min walk after upper. That still hits 120 min.',
    );
    expect(r.nextAction).toBe('Cardio: 40 min incline walk');
    expect(r.priority).toBe(2);
  });

  it('prefers rest days and avoids leg days', () => {
    const { plan } = planCardio({ now: wednesday, logged: [], week: week(['push', 'pull', 'legs', 'push', 'pull', 'legs', 'rest']) }, config);
    expect(plan.map((p) => p.date.getDay())).toEqual([4, 5, 0]); // Thu, Fri, Sun
    expect(plan.find((p) => p.date.getDay() === 5)!.type).toBe('incline walk'); // Fri is the day before legs: walking only
  });

  it('max one session a day, and longer sessions when days run out', () => {
    const saturday = new Date(2026, 11, 5, 9, 0);
    const { plan } = planCardio({ now: saturday, logged: [], week: week(['push', 'pull', 'legs', 'push', 'pull', 'legs', 'rest']) }, config);
    expect(plan).toHaveLength(2);
    expect(plan.every((p) => p.minutes === 60)).toBe(true);
  });

  it('counts what is already done', () => {
    const logged = [{ at: addDays(monday, 0).toISOString(), type: 'walk', minutes: 45, intensity: 'zone2' as const }];
    const r = cardioRule({ now: wednesday, logged, week: week(['push', 'pull', 'push', 'legs', 'pull', 'push', 'rest']) }, config)!;
    expect(r.message).toMatch(/^Done so far: 1 session, 45 min\. Plan: /);
    expect(r.message).toMatch(/40 min/);
  });

  it('target hit', () => {
    const logged = [0, 2, 4].map((d) => ({ at: addDays(monday, d).toISOString(), type: 'bike', minutes: 40, intensity: 'zone2' as const }));
    const r = cardioRule({ now: new Date(2026, 11, 5), logged, week: week(['push', 'pull', 'legs', 'push', 'pull', 'legs', 'rest']) }, config)!;
    expect(r.title).toBe('Cardio target hit');
  });

  it('respects an edited weekly target', () => {
    const custom = { ...config, cardio: { ...config.cardio, weeklySessions: 2, weeklyMinutes: 60 } };
    const { plan } = planCardio({ now: wednesday, logged: [], week: week(['push', 'pull', 'push', 'legs', 'pull', 'push', 'rest']) }, custom);
    expect(plan).toHaveLength(2);
    expect(plan[0]!.minutes).toBe(30);
  });
});
