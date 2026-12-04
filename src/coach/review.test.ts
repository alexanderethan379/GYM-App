import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG as config } from './config';
import { buildWeeklyReview, reviewWeekFor, type ReviewInput } from './review';
import { countHardSets } from './rules/volume';

// Week under review: Monday 23/11/2026 – Sunday 29/11/2026.
const weekStart = new Date(2026, 10, 23);
const at = (d: number, h = 12, m = 0): string => new Date(2026, 10, d, h, m).toISOString();

/** Daily weigh-ins from 01/11 to 29/11, gaining `perWeek` kg a week from 72.5 kg. */
function weighIns(perWeek: number) {
  return Array.from({ length: 29 }, (_, i) => ({ at: at(i + 1, 7, 30), kg: 72.5 + (i * perWeek) / 7 }));
}

function food(kcal: number) {
  return Array.from({ length: 29 }, (_, i) => ({ at: at(i + 1, 13), kcal, protein: 150, carbs: 400, fat: 80 }));
}

const set = (kg: number, reps: number) => ({ reps, load: { kind: 'kg' as const, kg }, rir: 1 });

function input(overrides: Partial<ReviewInput> = {}): ReviewInput {
  const muscleSets = countHardSets([], config);
  muscleSets['side-delts'] = 6;
  muscleSets.chest = 14;
  muscleSets.quads = 6;
  return {
    weekStart,
    now: new Date(2026, 10, 29, 18, 0),
    profile: {
      sex: 'male',
      age: 19,
      heightCm: 180,
      activityFactor: 1.55,
      startWeightKg: 72.5,
      restDays: [0],
      priorityMuscles: ['side-delts', 'upper-back', 'chest'],
      calorieTargetKcal: 3100,
      calorieTargetSetAt: at(1, 9),
    },
    plannedSessions: 6,
    foodEntries: food(3100),
    weighIns: weighIns(0.2),
    sessions: [23, 24, 25, 26, 27].map((d, i) => ({ id: `s${d}`, at: at(d, 16, 30), finishedAt: at(d, 17, 40), dayName: ['Push', 'Pull', 'Legs', 'Push', 'Pull'][i]! })),
    exercises: [
      {
        id: 'bench',
        name: 'Incline DB press',
        history: [
          { sessionId: 's16', at: at(16, 16, 30), sets: [set(26, 8), set(26, 7)] },
          { sessionId: 's23', at: at(23, 16, 30), sets: [set(28, 7), set(28, 6)] },
          { sessionId: 's24', at: at(24, 16, 30), sets: [set(28, 8), set(28, 7)] },
          { sessionId: 's26', at: at(26, 16, 30), sets: [set(28, 9), set(28, 8)] },
          { sessionId: 's27', at: at(27, 16, 30), sets: [set(28, 8), set(28, 8)] },
        ],
      },
      {
        id: 'pulldown',
        name: 'Wide pulldown',
        history: [
          { sessionId: 's17', at: at(17, 16, 30), sets: [set(60, 8)] },
          { sessionId: 's24', at: at(24, 16, 30), sets: [set(62.5, 7)] },
        ],
      },
      {
        id: 'legext',
        name: 'Leg extension',
        history: [
          { sessionId: 's18', at: at(18, 16, 30), sets: [set(50, 9)] },
          { sessionId: 's25', at: at(25, 16, 30), sets: [set(50, 9)] },
          { sessionId: 's25b', at: at(25, 17, 0), sets: [set(55, 9)] },
        ],
      },
      {
        id: 'curl',
        name: 'Hammer curl',
        history: [
          { sessionId: 's17c', at: at(17, 16, 30), sets: [set(16, 9)] },
          { sessionId: 's24c', at: at(24, 16, 30), sets: [set(16, 8)] },
        ],
      },
    ],
    muscleSets,
    cardio: [
      { at: at(23, 18), type: 'incline walk', minutes: 40, intensity: 'zone2' },
      { at: at(25, 18), type: 'bike', minutes: 40, intensity: 'zone2' },
    ],
    checkIns: Array.from({ length: 7 }, (_, i) => ({ day: `2026-11-${23 + i}`, sleepHours: 7.5, steps: 10_000, energy: 4, creatine: true })),
    ...overrides,
  };
}

describe('buildWeeklyReview (SPEC 7)', () => {
  it('writes the one-line summary from the SPEC example', () => {
    const r = buildWeeklyReview(input(), config);
    expect(r.summary).toBe('5/6 sessions, 3 PRs, +0.2 kg trend: on target.');
    expect(r.weekStart).toBe('2026-11-23');
    expect(r.weekEnd).toBe('2026-11-29');
    expect(r.complete).toBe(true);
    expect(r.confidence).toBe('high');
  });

  it('reports intake vs target, weight change vs target, cardio and check-ins', () => {
    const r = buildWeeklyReview(input(), config);
    expect(r.intake.loggedDays).toBe(7);
    expect(r.intake.avgKcal).toBe(3100);
    expect(r.intake.targetKcal).toBeGreaterThan(3000);
    expect(r.weight.changeKg).toBeCloseTo(0.2, 5);
    expect(r.weight.targetKg).toBeCloseTo(0.18, 1);
    expect(r.weight.status).toBe('on-target');
    expect(r.cardio).toMatchObject({ sessions: 2, minutes: 80, targetMinutes: 120 });
    expect(r.checkIns).toMatchObject({ days: 7, avgSleep: 7.5, avgSteps: 10_000, creatineDays: 7 });
    // One PR per exercise (its best that week); no PR for the curl that went backwards.
    expect(r.prs.map((p) => p.detail)).toEqual([
      'Wide pulldown: 62.5 kg × 7 (e1RM 77.1 kg)',
      'Leg extension: 55 kg × 9 (e1RM 71.5 kg)',
      'Incline DB press: 28 kg × 9 (e1RM 36.4 kg)',
    ]);
  });

  it('lists sets per muscle and flags low priority muscles and the upper/lower balance', () => {
    const r = buildWeeklyReview(input(), config);
    expect(r.volume.rows.find((x) => x.muscle === 'side-delts')).toMatchObject({ sets: 6, status: 'below', priority: true });
    expect(r.notes).toContain('Side delts: 6 hard sets vs a 12–20 target (priority muscle).');
    expect(r.notes.some((n) => n.startsWith('Upper body 20 sets vs lower body 6'))).toBe(true);
    expect(r.notes).toContain('Cardio 80 of 120 min.');
  });

  it('keeps calories when the trend is on target', () => {
    const r = buildWeeklyReview(input(), config);
    expect(r.calories.changed).toBe(false);
    expect(r.calories.toKcal).toBe(3100);
    expect(r.calories.text).toContain('Keep the daily target at 3,100 kcal');
  });

  it('lowers next week\'s calories when gaining too fast (SPEC 5d example)', () => {
    const r = buildWeeklyReview(input({ weighIns: weighIns(0.3) }), config);
    expect(r.summary).toBe('5/6 sessions, 3 PRs, +0.3 kg trend: above target.');
    expect(r.calories).toMatchObject({ fromKcal: 3100, toKcal: 3000, changed: true });
    expect(r.calories.text).toBe('Trend +0.6 kg in 2 weeks (target +0.37 kg). Lower the daily target from 3,100 to 3,000 kcal.');
    expect(r.calories.recommendation!.because.length).toBeGreaterThan(2);
  });

  it('waits after a recent calorie change', () => {
    const r = buildWeeklyReview(input({ weighIns: weighIns(0.3), profile: { ...input().profile, calorieTargetSetAt: at(26, 9) } }), config);
    expect(r.calories.changed).toBe(false);
    expect(r.calories.text).toMatch(/^No change: the target was changed on 26\/11\/2026/);
  });

  it('flags thin data with low confidence and an unknown trend', () => {
    const r = buildWeeklyReview(input({ weighIns: weighIns(0.2).slice(0, 23), foodEntries: food(3100).slice(0, 24) }), config);
    expect(r.weight.status).toBe('unknown');
    expect(r.summary).toBe('5/6 sessions, 3 PRs, not enough weigh-ins.');
    expect(r.confidence).toBe('low');
    expect(r.notes).toContain('Food logged on 2 of 7 days, so intake numbers are rough.');
  });

  it('mid-week, only counts whole days so far', () => {
    const r = buildWeeklyReview(input({ now: new Date(2026, 10, 25, 10) }), config);
    expect(r.complete).toBe(false);
    expect(r.intake.daysInRange).toBe(2);
    expect(r.intake.loggedDays).toBe(2);
  });
});

describe('reviewWeekFor', () => {
  it('shows this week from Sunday midday, otherwise last week', () => {
    expect(reviewWeekFor(new Date(2026, 10, 29, 18), config)).toEqual(new Date(2026, 10, 23));
    expect(reviewWeekFor(new Date(2026, 10, 29, 9), config)).toEqual(new Date(2026, 10, 16));
    expect(reviewWeekFor(new Date(2026, 11, 2, 9), config)).toEqual(new Date(2026, 10, 23));
  });
});
