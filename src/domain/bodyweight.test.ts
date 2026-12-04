import { describe, expect, it } from 'vitest';
import { dailyAverages, trendSeries, weeklyRate } from './bodyweight';

const at = (day: number, hour = 7): string => new Date(2026, 10, day, hour, 0).toISOString();

describe('dailyAverages', () => {
  it('averages several weigh-ins on the same day', () => {
    const out = dailyAverages([
      { at: at(1, 7), kg: 72 },
      { at: at(1, 20), kg: 73 },
      { at: at(2), kg: 72.4 },
    ]);
    expect(out.map((d) => d.kg)).toEqual([72.5, 72.4]);
  });
});

describe('trendSeries', () => {
  it('is a trailing 7-day average', () => {
    const weighIns = Array.from({ length: 10 }, (_, i) => ({ at: at(i + 1), kg: 72 + i * 0.1 }));
    const series = trendSeries(weighIns, 7);
    expect(series).toHaveLength(10);
    // Day 7: mean of 72.0..72.6 = 72.3
    expect(series[6]!.trend).toBeCloseTo(72.3, 5);
    // Day 10: mean of 72.3..72.9 = 72.6
    expect(series[9]!.trend).toBeCloseTo(72.6, 5);
  });

  it('fills days without a weigh-in using the readings in the window', () => {
    const series = trendSeries([
      { at: at(1), kg: 72 },
      { at: at(3), kg: 73 },
    ]);
    expect(series.map((p) => p.raw)).toEqual([72, undefined, 73]);
    expect(series[1]!.trend).toBe(72);
  });
});

describe('weeklyRate', () => {
  it('needs at least 8 days of trend', () => {
    expect(weeklyRate([{ at: at(1), kg: 72 }])).toBeUndefined();
  });
  it('measures a steady 0.2 kg/week gain', () => {
    const perDay = 0.2 / 7;
    const weighIns = Array.from({ length: 21 }, (_, i) => ({ at: at(i + 1), kg: 72.5 + i * perDay }));
    const r = weeklyRate(weighIns)!;
    expect(r.kgPerWeek).toBeCloseTo(0.2, 5);
    expect(r.pctPerWeek).toBeCloseTo((0.2 / r.comparedTrend) * 100, 5);
  });
});
