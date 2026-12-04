import { describe, expect, it } from 'vitest';
import { blockRange, blockVerdict, compareBlocks, slope, type BlockSetLike, type BlockSessionLike } from './blocks';

const now = new Date(2026, 11, 4, 12);
const blocks = [
  { id: 'low', name: 'Low volume', startDate: '2026-10-12', endDate: '2026-11-01' },
  { id: 'high', name: 'High volume', startDate: '2026-11-02' },
];

/** Sessions every 2 days through a block, e1RM rising linearly by `perWeek` kg on two exercises. */
function block(id: string, from: Date, days: number, startKg: number, perWeekKg: number, sets: number) {
  const sessions: BlockSessionLike[] = [];
  const rows: BlockSetLike[] = [];
  for (let d = 0; d < days; d += 2) {
    const at = new Date(from.getFullYear(), from.getMonth(), from.getDate() + d, 17);
    const sid = `${id}-${d}`;
    sessions.push({ id: sid, at: at.toISOString(), blockId: id });
    for (const ex of ['a', 'b', 'c']) {
      // reps = 0 → Epley gives the weight itself only at 1 rep, so use 1 rep for a clean e1RM.
      for (let k = 0; k < sets; k++) rows.push({ sessionId: sid, exerciseId: ex, reps: 1, load: { kind: 'kg', kg: startKg + (perWeekKg * d) / 7 }, rir: 1 });
    }
  }
  return { sessions, rows };
}

describe('blocks', () => {
  it('slope is the least-squares gradient', () => {
    expect(slope([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }])).toBe(2);
    expect(slope([{ x: 0, y: 1 }])).toBe(0);
  });

  it('open blocks run until the next block starts, the last until today', () => {
    expect(blockRange(blocks[0]!, blocks, now)).toEqual({ start: new Date(2026, 9, 12), end: new Date(2026, 10, 2) });
    expect(blockRange(blocks[1]!, blocks, now)).toEqual({ start: new Date(2026, 10, 2), end: new Date(2026, 11, 5) });
  });

  it('compares blocks by e1RM gain per week, weight change and volume', () => {
    const low = block('low', new Date(2026, 9, 12), 21, 100, 1, 2);
    const high = block('high', new Date(2026, 10, 2), 32, 103, 2, 4);
    const weighIns = Array.from({ length: 54 }, (_, i) => ({ at: new Date(2026, 9, 12 + i, 7).toISOString(), kg: 72 + i * 0.04 }));
    const stats = compareBlocks({ blocks, sessions: [...low.sessions, ...high.sessions], sets: [...low.rows, ...high.rows], weighIns, now });
    expect(stats.map((s) => s.name)).toEqual(['Low volume', 'High volume']);
    const [a, b] = stats as [(typeof stats)[0], (typeof stats)[0]];
    expect(a.weeks).toBe(3);
    expect(a.sessions).toBe(11);
    expect(a.e1rmGainPctPerWeek).toBeCloseTo(1, 5); // 1 kg/week on 100 kg
    expect(b.e1rmGainPctPerWeek).toBeCloseTo((2 / 103) * 100, 5);
    expect(a.hardSetsPerWeek).toBeCloseTo((11 * 3 * 2) / 3, 5);
    // 0.28 kg/week of raw gain; the 7-day average lags at the very first weigh-in.
    expect(a.weightChangeKgPerWeek).toBeCloseTo(0.227, 2);
    expect(a.confidence).toBe('medium');
    expect(b.confidence).toBe('high');
    expect(blockVerdict(stats)).toMatch(/^High volume gained strength faster: Low volume \+1% vs High volume \+1\.9% e1RM per week/);
  });

  it('puts untagged sessions in the block whose dates contain them', () => {
    const s = [{ id: 'x', at: new Date(2026, 9, 20, 17).toISOString() }];
    const stats = compareBlocks({ blocks, sessions: s, sets: [], weighIns: [], now });
    expect(stats[0]!.sessions).toBe(1);
    expect(stats[0]!.confidence).toBe('low');
    expect(stats[0]!.weightChangeKg).toBeUndefined();
    expect(blockVerdict(stats)).toBeUndefined();
  });
});
