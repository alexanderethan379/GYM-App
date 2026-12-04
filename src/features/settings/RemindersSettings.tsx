import { useState, type ReactNode } from 'react';
import { useCoachConfig, useProfile } from '../../app/hooks';
import { downloadText } from '../../lib/download';
import { buildIcs, reminderPlan, REMINDER_LABELS, type ReminderKind } from '../../domain/reminders';
import { Button, Card } from '../../ui/kit';

const KINDS: ReminderKind[] = ['weigh-in', 'check-in', 'creatine', 'meals', 'review'];

/**
 * What is realistic for an installed PWA: no push server in v1, so
 * reminders are in-app nudges plus a calendar file whose repeating events
 * alert from the phone's own calendar.
 */
export function RemindersSettings(): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  const [kinds, setKinds] = useState<ReminderKind[]>(['weigh-in', 'check-in', 'review']);
  if (!profile) return null;
  const plan = reminderPlan(profile, config.meals, kinds);
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Reminders</h2>
      <p className="text-sm text-muted">
        Inside the app, the Today screen nudges you to weigh in, check in and open the Sunday review. For alerts when the app is closed, add these as repeating events to your phone's calendar.
      </p>
      <ul className="space-y-1">
        {KINDS.map((k) => {
          const on = kinds.includes(k);
          const times = plan.filter((e) => e.uid.includes(k === 'meals' ? 'meal' : k === 'review' ? 'review' : k)).map((e) => e.time);
          return (
            <li key={k}>
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="h-5 w-5 accent-emerald-400" checked={on} onChange={() => setKinds(on ? kinds.filter((x) => x !== k) : [...kinds, k])} />
                <span className="flex-1">{REMINDER_LABELS[k]}</span>
                <span className="text-sm text-muted">{on ? (k === 'review' ? 'Sun 19:00' : times.join(', ')) : ''}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <Button
        variant="primary"
        className="w-full"
        disabled={kinds.length === 0}
        onClick={() => downloadText('lean80-reminders.ics', buildIcs(plan, new Date()), 'text/calendar')}
      >
        Add to calendar (.ics)
      </Button>
      <p className="text-xs text-muted">
        Times come from your wake time ({profile.wakeTime}) and bedtime ({profile.bedTime}). iPhone: open the file and tap “Add all”. Android: open it with Google Calendar. Changed your
        times? Delete the old events and add the file again. Training windows change daily, so they stay in the app.
      </p>
    </Card>
  );
}
