import { describe, expect, it } from 'vitest';
import { weeklyBuckets } from './progress';

const at = (d: number, h = 12): string => new Date(2026, 10, d, h).toISOString();
const now = new Date(2026, 11, 4, 15); // Friday 04/12

describe('weeklyBuckets', () => {
  it('groups intake, hard sets, cardio and trend weight by Monday-start week', () => {
    const b = weeklyBuckets({
      now,
      weeks: 3,
      foodEntries: [
        { at: at(17), kcal: 3000, protein: 150 },
        { at: at(18), kcal: 3200, protein: 160 },
        { at: at(19), kcal: 400, protein: 20 }, // not a logged day
        { at: at(24), kcal: 2900, protein: 140 },
      ],
      sets: [
        { at: at(17), exerciseId: 'bench' },
        { at: at(17), exerciseId: 'squat', rir: 2 },
        { at: at(17), exerciseId: 'squat', rir: 6 }, // easy: not hard
        { at: at(17), exerciseId: 'bench', isWarmup: true },
        { at: new Date(2026, 11, 1, 17).toISOString(), exerciseId: 'crunch' },
      ],
      regionOf: (id) => ({ bench: 'upper' as const, squat: 'lower' as const, crunch: 'core' as const })[id],
      cardio: [{ at: at(25), minutes: 40 }, { at: at(1), minutes: 30 }],
      weighIns: Array.from({ length: 34 }, (_, i) => ({ at: new Date(2026, 10, 1 + i, 7).toISOString(), kg: 72 + i * 0.05 })),
      minLoggedDayKcal: 1000,
      hardSetMaxRir: 4,
    });
    expect(b.map((x) => x.weekStart)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
    expect(b.map((x) => x.label)).toEqual(['16/11', '23/11', '30/11']);
    expect(b[0]).toMatchObject({ loggedDays: 2, avgKcal: 3100, avgProtein: 155, hardSets: 2, upperSets: 1, lowerSets: 1, cardioMinutes: 0 });
    expect(b[1]).toMatchObject({ loggedDays: 1, avgKcal: 2900, cardioMinutes: 40 });
    expect(b[2]).toMatchObject({ hardSets: 1, coreSets: 1, cardioMinutes: 0 });
    expect(b[0]!.trendKg).toBeCloseTo(72 + 18 * 0.05, 2); // 7-day average to Sunday 22/11
    expect(b[2]!.trendKg).toBeCloseTo(72 + 30 * 0.05, 2); // 7-day average to today
  });
});
