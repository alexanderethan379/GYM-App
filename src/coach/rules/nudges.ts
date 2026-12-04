import { atClock } from '../../lib/dates';
import type { CoachConfig } from '../config';
import type { Recommendation } from '../types';

export interface NudgeInput {
  now: Date;
  wakeTime: string;
  weighedInToday: boolean;
  /** Today's check-in (it holds last night's sleep). */
  checkIn?: { sleepHours?: number; energy?: number; creatine?: boolean };
  /** The weekly review for `reviewWeek` is ready and has not been opened. */
  reviewUnseen: boolean;
  reviewSummary?: string;
}

/**
 * In-app reminders (the agreed v1 plan, no push server): shown on the Today
 * screen while the app is open. Each one disappears once done.
 */
export function nudgeRules(input: NudgeInput, config: CoachConfig): Recommendation[] {
  const { now } = input;
  const out: Recommendation[] = [];
  const wake = atClock(now, input.wakeTime, false);
  const awake = now >= wake;

  if (input.reviewUnseen) {
    out.push({
      id: 'nudge:review',
      category: 'training',
      priority: 2,
      confidence: 'high',
      title: 'Weekly review ready',
      message: input.reviewSummary ?? "This week's numbers and next week's calorie target are ready.",
      because: ['Generated on Sunday from your logged sessions, food, weigh-ins and cardio'],
      action: { kind: 'open-review' },
    });
  }
  if (awake && !input.weighedInToday && now.getHours() < config.nudges.weighInUntilHour) {
    out.push({
      id: 'nudge:weigh-in',
      category: 'body',
      priority: 3,
      confidence: 'high',
      title: 'Morning weigh-in',
      message: 'Weigh in after the toilet, before food or drink, so the 7-day trend stays accurate.',
      because: ['No weigh-in logged today', `Shown from ${input.wakeTime} until ${String(config.nudges.weighInUntilHour).padStart(2, '0')}:00`],
      action: { kind: 'weigh-in' },
    });
  }
  if (awake && input.checkIn?.sleepHours === undefined) {
    out.push({
      id: 'nudge:check-in',
      category: 'recovery',
      priority: 4,
      confidence: 'high',
      title: 'Daily check-in',
      message: "Log last night's sleep and your energy. The fatigue check uses them.",
      because: ["No sleep logged for last night"],
    });
  }
  return out;
}
