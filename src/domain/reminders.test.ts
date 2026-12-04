import { describe, expect, it } from 'vitest';
import { buildIcs, feedTimes, firstOccurrence, foldLine, reminderPlan } from './reminders';

const meals = { feedsPerDay: { min: 4, max: 5 }, feedGapHours: { min: 3, max: 5 } };

describe('reminders', () => {
  it('spaces 4–5 protein feeds 3–5 h apart between waking and bed', () => {
    expect(feedTimes('08:00', '23:00', meals.feedsPerDay, meals.feedGapHours)).toEqual(['08:30', '12:00', '15:15', '18:45', '22:00']);
    // Shorter day: only 4 fit with ≥ 3 h gaps.
    expect(feedTimes('08:00', '21:00', meals.feedsPerDay, meals.feedGapHours)).toEqual(['08:30', '12:15', '16:15', '20:00']);
    // Bedtime after midnight.
    expect(feedTimes('09:00', '00:30', meals.feedsPerDay, meals.feedGapHours)).toHaveLength(5);
  });

  it('plans daily reminders from wake time and the review on Sunday evening', () => {
    const plan = reminderPlan({ wakeTime: '08:00', bedTime: '23:00' }, meals, ['weigh-in', 'check-in', 'review']);
    expect(plan.map((e) => [e.uid, e.time, e.repeat])).toEqual([
      ['lean80-weigh-in', '08:05', 'daily'],
      ['lean80-check-in', '08:15', 'daily'],
      ['lean80-weekly-review', '19:00', [0]],
    ]);
  });

  it('starts each event at its next occurrence', () => {
    const now = new Date(2026, 11, 4, 15, 0); // Friday
    const [weigh, , review] = reminderPlan({ wakeTime: '08:00', bedTime: '23:00' }, meals, ['weigh-in', 'check-in', 'review']);
    expect(firstOccurrence(weigh!, now)).toEqual(new Date(2026, 11, 5, 8, 5));
    expect(firstOccurrence(review!, now)).toEqual(new Date(2026, 11, 6, 19, 0));
  });

  it('builds a valid iCalendar file with alarms and escaped text', () => {
    const now = new Date(2026, 11, 4, 15, 0);
    const ics = buildIcs(reminderPlan({ wakeTime: '08:00', bedTime: '23:00' }, meals, ['weigh-in', 'review']), now);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART:20261205T080500\r\n');
    expect(ics).toContain('RRULE:FREQ=DAILY\r\n');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=SU\r\n');
    expect(ics).toContain('TRIGGER:PT0M');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    // Commas escaped, long lines folded.
    expect(ics).toContain('after the toilet\\, before food');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it('folds long lines without splitting characters', () => {
    const line = `DESCRIPTION:${'–'.repeat(40)}`;
    const folded = foldLine(line);
    expect(folded.split('\r\n ').join('')).toBe(line);
    for (const part of folded.split('\r\n')) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
  });
});
