import { describe, expect, it } from 'vitest';
import { nextDayIndex, planWeek, type RotationDay } from './rotation';

const days: RotationDay[] = [
  { id: 'push', name: 'Push', focus: 'push' },
  { id: 'pull', name: 'Pull', focus: 'pull' },
  { id: 'legs', name: 'Legs', focus: 'legs' },
];
const monday = new Date(2026, 10, 30);

describe('nextDayIndex', () => {
  it('wraps around', () => {
    expect(nextDayIndex(['a', 'b'], 'b')).toBe(0);
    expect(nextDayIndex(['a', 'b'], undefined)).toBe(0);
  });
});

describe('planWeek', () => {
  it('logged days, then the rotation carried forward with Sunday off', () => {
    const plan = planWeek({
      weekStart: monday,
      today: new Date(2026, 11, 2, 9),
      days,
      nextIndex: 2,
      restDays: [0],
      sessions: [
        { at: new Date(2026, 10, 30, 16).toISOString(), dayId: 'push', dayName: 'Push' },
        { at: new Date(2026, 11, 1, 16).toISOString(), dayId: 'pull', dayName: 'Pull' },
      ],
    });
    expect(plan.map((d) => d.name)).toEqual(['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs', 'Rest']);
    expect(plan.map((d) => d.logged)).toEqual([true, true, false, false, false, false, false]);
  });

  it('a missed past day counts as rest', () => {
    const plan = planWeek({ weekStart: monday, today: new Date(2026, 11, 1, 9), days, nextIndex: 0, restDays: [0], sessions: [] });
    expect(plan[0]!.focus).toBe('rest');
    expect(plan[1]!.name).toBe('Push');
  });
});
