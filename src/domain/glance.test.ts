import { describe, expect, it } from 'vitest';
import { badgeCount, todayTodos, type TodayStatus } from './glance';

const base: TodayStatus = { weighedIn: false, trainingPlanned: true, trained: false, proteinLeftG: 145, proteinToleranceG: 15, checkedIn: false };

describe('todayTodos and badgeCount', () => {
  it('fresh training-day morning: four open to-dos', () => {
    expect(badgeCount(base)).toBe(4);
    expect(todayTodos(base).find((t) => t.id === 'protein')?.label).toBe('Protein: 145 g to go');
  });
  it('rest day leaves training off the list', () => {
    expect(todayTodos({ ...base, trainingPlanned: false }).map((t) => t.id)).toEqual(['weigh-in', 'check-in', 'protein']);
  });
  it('training on a rest day still shows as done', () => {
    expect(todayTodos({ ...base, trainingPlanned: false, trained: true }).find((t) => t.id === 'train')?.done).toBe(true);
  });
  it('protein within tolerance counts as hit; everything done clears the badge', () => {
    expect(badgeCount({ weighedIn: true, trainingPlanned: true, trained: true, proteinLeftG: 10, proteinToleranceG: 15, checkedIn: true })).toBe(0);
  });
});
