import { describe, expect, it } from 'vitest';
import { addDays } from '../lib/dates';
import { DEFAULT_COACH_CONFIG as config } from './config';
import { applyGuardrails, coachFeed, mergeStalls, runCoach, sortRecommendations, type CoachInput } from './engine';
import type { DayFocus, Recommendation } from './types';

const now = new Date(2026, 11, 2, 12, 30); // Wednesday 02/12/2026
const monday = new Date(2026, 10, 30);
const foci: DayFocus[] = ['push', 'pull', 'push', 'legs', 'pull', 'push', 'legs'];

function input(over: Partial<CoachInput> = {}): CoachInput {
  return {
    now,
    profile: {
      sex: 'male',
      age: 19,
      heightCm: 180,
      activityFactor: 1.55,
      wakeTime: '08:00',
      bedTime: '23:00',
      unavailable: [{ day: 4, start: '14:00', end: '20:00' }],
      priorityMuscles: ['side-delts'],
      dailyStepTarget: 10000,
      startWeightKg: 72.5,
    },
    foodEntries: [
      { id: 'b', name: 'Breakfast', at: new Date(2026, 11, 2, 8, 0).toISOString(), kcal: 700, protein: 45, carbs: 90, fat: 15 },
      { id: 'l', name: 'Lunch', at: new Date(2026, 11, 2, 12, 0).toISOString(), kcal: 650, protein: 40, carbs: 85, fat: 12 },
    ],
    weighIns: [],
    sessionsToday: [],
    todayWorkout: { name: 'Push' },
    week: foci.map((focus, i) => ({ date: addDays(monday, i), focus, name: focus })),
    cardio: [],
    checkIns: [],
    exercises: [],
    ...over,
  };
}

const rec = (id: string, priority: number, confidence: Recommendation['confidence']): Recommendation => ({
  id,
  priority,
  confidence,
  category: 'training',
  title: id,
  message: id,
  because: [],
});

describe('runCoach', () => {
  it('is deterministic and puts the training window first as the next action', () => {
    const a = runCoach(input(), config);
    const b = runCoach(input(), config);
    expect(a).toEqual(b);
    expect(a.next?.id).toBe('training-window');
    expect(a.next?.nextAction).toBe('Train 14:00–15:00');
  });

  it('every recommendation has a because list', () => {
    for (const r of runCoach(input(), config).recommendations) expect(r.because.length).toBeGreaterThan(0);
  });

  it('with no weigh-ins it uses the profile weight and is low confidence on targets', () => {
    const r = runCoach(input(), config);
    expect(r.weightKg).toBe(72.5);
    expect(r.targets.confidence).toBe('low');
    expect(r.recommendations.find((x) => x.id === 'adaptive-calories')?.confidence).toBe('low');
  });

  it('after training, the post-workout meal takes over', () => {
    const r = runCoach(
      input({ now: new Date(2026, 11, 2, 16, 45), sessionsToday: [{ at: new Date(2026, 11, 2, 15, 20).toISOString(), finishedAt: new Date(2026, 11, 2, 16, 30).toISOString() }] }),
      config,
    );
    expect(r.recommendations.find((x) => x.id === 'training-window')).toBeUndefined();
    expect(r.next?.id).toBe('post-workout');
    expect(r.targets.dayType).toBe('training');
  });

  it('includes the cardio catch-up plan', () => {
    const r = runCoach(input(), config);
    expect(r.recommendations.find((x) => x.id === 'cardio-plan')?.message).toMatch(/^No cardio Monday or Tuesday/);
  });

  it('uses the stored calorie target as the base', () => {
    const r = runCoach(input({ profile: { ...input().profile, calorieTargetKcal: 2800 } }), config);
    expect(r.targets.because).toContain('Adjusted base target 2800 kcal');
  });
});

describe('applyGuardrails (final pass, SPEC 5g)', () => {
  it('raises a proposed calorie target below BMR / max deficit', () => {
    const r: Recommendation = {
      ...rec('adaptive-calories', 2, 'high'),
      category: 'nutrition',
      action: { kind: 'set-calorie-target', fromKcal: 2400, kcal: 2100, maintenanceKcal: 2750 },
    };
    const [out] = applyGuardrails([r], { bmr: 1760, maintenance: 2728, weightKg: 72.5 }, config);
    expect(out!.action).toEqual({ kind: 'set-calorie-target', fromKcal: 2400, kcal: 2250, maintenanceKcal: 2750 });
    expect(out!.because).toContain('Raised to 2250 kcal: deficit capped at 500 kcal/day');
  });

  it('leaves everything else alone', () => {
    const r = rec('x', 1, 'high');
    expect(applyGuardrails([r], { bmr: 1760, maintenance: 2728, weightKg: 72.5 }, config)[0]).toBe(r);
  });
});

describe('sortRecommendations / coachFeed', () => {
  it('priority first, then confidence', () => {
    const sorted = sortRecommendations([rec('c', 2, 'low'), rec('a', 1, 'medium'), rec('b', 2, 'high')]);
    expect(sorted.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
  it('feed shows at most 5', () => {
    const recs = Array.from({ length: 8 }, (_, i) => rec(`r${i}`, i, 'high'));
    expect(coachFeed({ recommendations: recs, targets: runCoach(input(), config).targets, weightKg: 72 })).toHaveLength(5);
  });
});

describe('mergeStalls', () => {
  it('folds several stalls into one card that keeps each reason', () => {
    const stalls = ['Bench', 'Row', 'Curl'].map((n) => ({ ...rec(`stall:${n}`, 2, 'high'), title: `${n}: stalled`, because: ['before', `${n} flat`] }));
    const m = mergeStalls(stalls);
    expect(m.title).toBe('3 exercises stalled');
    expect(m.message).toMatch(/^Bench, Row, Curl have not progressed in 3 sessions/);
    expect(m.because).toEqual(['Bench: Bench flat', 'Row: Row flat', 'Curl: Curl flat']);
  });
});
