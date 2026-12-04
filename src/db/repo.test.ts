import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { progressionRule } from '../coach/rules/progression';
import { stallRule } from '../coach/rules/stall';
import { DEFAULT_COACH_CONFIG } from '../coach/config';
import { weeklyRate } from '../domain/bodyweight';
import { Lean80DB } from './db';
import { generateDemoData, loadDemoData } from './demo';
import { addSets, ensureSeeded, exerciseHistory, finishSession, getProfile, lastCompletedDayId, startSession } from './repo';

let database: Lean80DB;

beforeEach(async () => {
  database = new Lean80DB(`test-${crypto.randomUUID()}`);
  await ensureSeeded(database);
});

describe('repository', () => {
  it('seeds the profile and programme once', async () => {
    await ensureSeeded(database);
    const profile = await getProfile(database);
    expect(profile.startWeightKg).toBe(72.5);
    expect(await database.programmes.count()).toBe(2);
    expect(await database.exercises.count()).toBeGreaterThan(20);
  });

  it('logs sets into a session and reads them back as history', async () => {
    const programme = (await database.programmes.get('prog-ppl'))!;
    const session = await startSession(programme, programme.days[0], 'block-current', database);
    await addSets(
      session.id,
      'ex-incline-db-press',
      [
        { reps: 8, load: { kind: 'kg', kg: 26 } },
        { reps: 7, load: { kind: 'kg', kg: 26 } },
      ],
      database,
    );
    await finishSession(session.id, database);
    const history = await exerciseHistory('ex-incline-db-press', database);
    expect(history).toHaveLength(1);
    expect(history[0]!.sets.map((s) => s.reps)).toEqual([8, 7]);
    expect(await lastCompletedDayId(programme.id, database)).toBe('day-push');
  });
});

describe('demo data', () => {
  const now = new Date(2026, 11, 4, 12);

  it('is deterministic and covers ~3 weeks', () => {
    const a = generateDemoData(now);
    const b = generateDemoData(now);
    expect(a.sets.map((s) => s.reps)).toEqual(b.sets.map((s) => s.reps));
    expect(a.sessions.length).toBe(18);
    expect(a.weighIns.length).toBeGreaterThan(15);
  });

  it('gives the coach something to say', async () => {
    await loadDemoData(database, now);
    const decline = await exerciseHistory('ex-decline-press', database);
    expect(
      stallRule({ exerciseId: 'x', exerciseName: 'Decline', repMin: 5, repMax: 9, history: decline }, DEFAULT_COACH_CONFIG),
    ).not.toBeNull();
    const incline = await exerciseHistory('ex-incline-db-press', database);
    const rec = progressionRule({
      exerciseId: 'x',
      exerciseName: 'Incline',
      repMin: 5,
      repMax: 9,
      plannedSets: 2,
      incrementKg: 2,
      last: incline[incline.length - 1],
    });
    expect(rec).not.toBeNull();
    const weighIns = await database.weighIns.toArray();
    const rate = weeklyRate(weighIns, 7, now)!;
    expect(rate.kgPerWeek).toBeGreaterThan(0);
  });
});
