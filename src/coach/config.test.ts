import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG, mergeConfig, setOverride } from './config';

describe('mergeConfig', () => {
  it('returns defaults with no overrides', () => {
    expect(mergeConfig(undefined)).toBe(DEFAULT_COACH_CONFIG);
  });
  it('deep-merges overrides, including nested ranges, and keeps other defaults', () => {
    const c = mergeConfig({ cardio: { weeklyMinutes: 150, sessionMinutes: { max: 45 } }, meals: { feedsPerDay: { min: 5 } } });
    expect(c.cardio.weeklyMinutes).toBe(150);
    expect(c.cardio.weeklySessions).toBe(3);
    expect(c.cardio.sessionMinutes).toEqual({ min: 20, max: 45 });
    expect(c.meals.feedsPerDay).toEqual({ min: 5, max: 5 });
    expect(c.mealTiming).toEqual(DEFAULT_COACH_CONFIG.mealTiming);
  });
});

describe('setOverride', () => {
  it('sets and clears a value by path without touching the input', () => {
    const a = setOverride(undefined, ['cardio', 'weeklyMinutes'], 150);
    expect(a).toEqual({ cardio: { weeklyMinutes: 150 } });
    const b = setOverride(a, ['cardio', 'sessionMinutes', 'max'], 45);
    expect(b).toEqual({ cardio: { weeklyMinutes: 150, sessionMinutes: { max: 45 } } });
    expect(a).toEqual({ cardio: { weeklyMinutes: 150 } });
    expect(setOverride(b, ['cardio', 'weeklyMinutes'], undefined)).toEqual({ cardio: { sessionMinutes: { max: 45 } } });
  });
});
