import { describe, expect, it } from 'vitest';
import { defaultEntryTime, parseDayKey } from './dates';

describe('parseDayKey', () => {
  it('parses local days and rejects junk', () => {
    expect(parseDayKey('2026-12-04')?.getDate()).toBe(4);
    expect(parseDayKey('04/12/2026')).toBeUndefined();
    expect(parseDayKey(null)).toBeUndefined();
  });
});

describe('defaultEntryTime', () => {
  const now = new Date(2026, 11, 4, 14, 37);
  it('is now for today', () => {
    expect(defaultEntryTime(new Date(2026, 11, 4), now).getTime()).toBe(now.getTime());
  });
  it('is the same clock time on a past day', () => {
    const d = defaultEntryTime(new Date(2026, 11, 2), now);
    expect([d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2, 14, 37]);
  });
});
