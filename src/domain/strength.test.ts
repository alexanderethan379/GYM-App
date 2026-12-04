import { describe, expect, it } from 'vitest';
import { bestE1RM, effectiveKg, epley1RM, summariseHistory, topSet, volumeLoad, type SetLike } from './strength';

const s = (reps: number, kg: number, extra: Partial<SetLike> = {}): SetLike => ({
  reps,
  load: { kind: 'kg', kg },
  ...extra,
});

describe('epley1RM', () => {
  it('uses w × (1 + r/30)', () => {
    expect(epley1RM(100, 10)).toBeCloseTo(133.33, 2);
    expect(epley1RM(65, 8)).toBeCloseTo(82.33, 2);
  });
  it('returns the weight for a single and 0 for nothing', () => {
    expect(epley1RM(140, 1)).toBe(140);
    expect(epley1RM(0, 5)).toBe(0);
  });
});

describe('effectiveKg', () => {
  it('adds bodyweight for bodyweight sets', () => {
    expect(effectiveKg({ kind: 'bodyweight' }, 72.5)).toBe(72.5);
    expect(effectiveKg({ kind: 'bodyweight-plus', addedKg: 10 }, 72.5)).toBe(82.5);
    expect(effectiveKg({ kind: 'bodyweight' })).toBe(0);
  });
});

describe('set summaries', () => {
  const sets = [s(10, 20, { isWarmup: true }), s(8, 65), s(7, 65), s(6, 65)];
  it('ignores warm-ups', () => {
    expect(topSet(sets)).toEqual(s(8, 65));
    expect(volumeLoad(sets)).toBe(65 * 21);
    expect(bestE1RM(sets)).toBeCloseTo(epley1RM(65, 8));
  });
});

describe('summariseHistory', () => {
  it('marks PRs only when a session beats every earlier one', () => {
    const out = summariseHistory([
      { sessionId: 'b', at: '2026-11-08T10:00:00Z', sets: [s(8, 65), s(8, 65)] },
      { sessionId: 'a', at: '2026-11-01T10:00:00Z', sets: [s(8, 62.5), s(7, 62.5)] },
      { sessionId: 'c', at: '2026-11-15T10:00:00Z', sets: [s(6, 65), s(6, 65)] },
    ]);
    expect(out.map((o) => o.sessionId)).toEqual(['a', 'b', 'c']);
    expect(out[0]!.prs).toEqual([]);
    expect(out[1]!.prs).toEqual(['e1rm', 'weight', 'volume']);
    expect(out[2]!.prs).toEqual([]);
  });
});
