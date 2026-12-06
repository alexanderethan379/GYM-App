import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG as config } from '../coach/config';
import { runCoach } from '../coach/engine';
import { addCardio, cardioThisWeek, getCheckIn, saveCheckIn } from './cardioRepo';
import { clearCalorieTarget, endDeload, loadCoachInput, setCalorieTarget, startDeload } from './coachRepo';
import { Lean80DB } from './db';
import { loadDemoData } from './demo';
import { ensureSeeded, getProfile } from './repo';

let database: Lean80DB;

beforeEach(async () => {
  database = new Lean80DB(`test-${crypto.randomUUID()}`);
  await ensureSeeded(database);
});

async function coachAt(now: Date) {
  const profile = await getProfile(database);
  const programme = await database.programmes.get(profile.activeProgrammeId!);
  const exercises = new Map((await database.exercises.toArray()).map((e) => [e.id, e]));
  const { input, week } = await loadCoachInput(profile, programme, exercises, config, now, database);
  return { input, week, result: runCoach(input, config) };
}

describe('cardio and check-in repository', () => {
  it('adds cardio and reads this week back', async () => {
    const now = new Date(2026, 11, 2, 18, 0);
    await addCardio({ at: now.toISOString(), type: 'incline walk', minutes: 40, intensity: 'zone2', kcal: 290 }, database);
    await addCardio({ at: new Date(2026, 10, 28).toISOString(), type: 'walk', minutes: 30, intensity: 'zone2' }, database);
    const week = await cardioThisWeek(now, database);
    expect(week).toHaveLength(1);
    expect(week[0]!.type).toBe('incline walk');
  });

  it('upserts one check-in per day', async () => {
    await saveCheckIn('2026-12-02', { sleepHours: 7 }, database);
    await saveCheckIn('2026-12-02', { steps: 9000 }, database);
    const c = await getCheckIn('2026-12-02', database);
    expect(c).toMatchObject({ sleepHours: 7, steps: 9000 });
    await saveCheckIn('2026-12-02', { sleepHours: undefined }, database);
    expect((await getCheckIn('2026-12-02', database))?.sleepHours).toBeUndefined();
    expect(await database.checkIns.count()).toBe(1);
  });

  it('records calorie target changes', async () => {
    await setCalorieTarget(3000, 3100, 'test', database);
    let p = await getProfile(database);
    expect(p.calorieTargetKcal).toBe(3000);
    expect(p.calorieHistory).toHaveLength(1);
    await clearCalorieTarget(database);
    p = await getProfile(database);
    expect(p.calorieTargetKcal).toBeUndefined();
    expect(p.calorieHistory).toHaveLength(1);
  });
});

describe('coach on demo data', () => {
  it('gives a full feed with reasons, from 3 weeks of demo data', async () => {
    const now = new Date(2026, 11, 2, 12, 40); // Wednesday lunchtime
    await loadDemoData(database, now);
    const { result, week } = await coachAt(now);
    expect(week).toHaveLength(7);
    const ids = result.recommendations.map((r) => r.id);
    expect(ids).toContain('cardio-plan');
    expect(ids).toContain('adaptive-calories');
    expect(ids).toContain('fatigue');
    expect(result.next).toBeDefined();
    for (const r of result.recommendations) expect(r.because.length).toBeGreaterThan(0);
  });
});

describe('deload weeks', () => {
  it('starts a deload, shows it in the coach, pauses stall flags, and ends early', async () => {
    const now = new Date(2026, 11, 2, 18, 0);
    await startDeload(7, now, database);
    expect((await getProfile(database)).deloads).toEqual([{ start: '2026-12-02', end: '2026-12-08' }]);
    const { input, result } = await coachAt(now);
    expect(input.deloads).toHaveLength(1);
    expect(result.recommendations.find((r) => r.id === 'deload:active')?.message).toContain('7 days left');
    expect(result.recommendations.some((r) => r.id.startsWith('stall:'))).toBe(false);

    await endDeload(new Date(2026, 11, 5, 9), database);
    expect((await getProfile(database)).deloads).toEqual([{ start: '2026-12-02', end: '2026-12-04' }]);
  });

  it('ending on the first day removes it', async () => {
    const now = new Date(2026, 11, 2, 18, 0);
    await startDeload(7, now, database);
    await endDeload(now, database);
    expect((await getProfile(database)).deloads).toEqual([]);
  });
});
