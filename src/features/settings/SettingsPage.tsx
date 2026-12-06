import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { badgeSupported, clearBadge } from '../glance/useTodayStatus';
import { useCoachConfig, useProfile } from '../../app/hooks';
import { loadDemoData, resetAllData } from '../../db/demo';
import { ensureSeeded, updateProfile } from '../../db/repo';
import type { Equipment, Profile, TimeWindow, Weekday } from '../../db/types';
import { Button, Card, Empty, Input, Label, PageHeader } from '../../ui/kit';
import { DataSettings } from './DataSettings';
import { RemindersSettings } from './RemindersSettings';

type NumKey = 'age' | 'heightCm' | 'startWeightKg' | 'goalWeightKg' | 'activityFactor' | 'dailyStepTarget' | 'barKg' | 'defaultRestSec';

const NUMBER_FIELDS: [NumKey, string][] = [
  ['age', 'Age'],
  ['heightCm', 'Height (cm)'],
  ['startWeightKg', 'Start weight (kg)'],
  ['goalWeightKg', 'Goal weight (kg)'],
  ['activityFactor', 'Activity factor'],
  ['dailyStepTarget', 'Daily steps target'],
  ['barKg', 'Bar (kg)'],
  ['defaultRestSec', 'Default rest (s)'],
];

const INCREMENTS: Equipment[] = ['barbell', 'dumbbell', 'machine', 'cable', 'kettlebell', 'bodyweight'];

export function SettingsPage(): ReactNode {
  const profile = useProfile();
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState<'demo' | 'reset' | null>(null);

  if (!profile) return <Empty>Loading…</Empty>;

  const setNum = (key: NumKey, v: string): void => {
    const n = Number(v.replace(',', '.'));
    if (Number.isFinite(n)) void updateProfile({ [key]: n } as Partial<Profile>);
  };

  return (
    <div className="pb-dock">
      <PageHeader title="Settings" />
      <div className="space-y-4 px-4">
        <Card className="space-y-3">
          <h2 className="font-semibold">Profile</h2>
          <div className="grid grid-cols-2 gap-2">
            {NUMBER_FIELDS.map(([key, label]) => (
              <label key={key}>
                <Label>{label}</Label>
                <Input inputMode="decimal" defaultValue={profile[key]} onBlur={(e) => setNum(key, e.target.value)} />
              </label>
            ))}
            <label>
              <Label>Wake time</Label>
              <Input type="time" defaultValue={profile.wakeTime} onBlur={(e) => void updateProfile({ wakeTime: e.target.value })} />
            </label>
            <label>
              <Label>Bed time</Label>
              <Input type="time" defaultValue={profile.bedTime} onBlur={(e) => void updateProfile({ bedTime: e.target.value })} />
            </label>
          </div>
        </Card>

        <UnavailableSettings />

        <Link
          to="/settings/coach"
          className="flex min-h-14 items-center justify-between rounded-2xl border border-line bg-surface px-4 font-semibold active:bg-surface-2"
        >
          <span>
            Coach settings
            <span className="block text-xs font-normal text-muted">Calorie target, meal timing, cardio target and every other threshold</span>
          </span>
          <span className="text-accent">›</span>
        </Link>

        <NutritionSettings />

        <Card className="space-y-3">
          <h2 className="font-semibold">Progression increments (kg)</h2>
          <p className="text-xs text-muted">Dumbbell weights are logged per dumbbell.</p>
          <div className="grid grid-cols-3 gap-2">
            {INCREMENTS.map((eq) => (
              <label key={eq}>
                <Label>{eq}</Label>
                <Input
                  inputMode="decimal"
                  defaultValue={profile.incrementKg[eq]}
                  onBlur={(e) => {
                    const n = Number(e.target.value.replace(',', '.'));
                    if (n > 0) void updateProfile({ incrementKg: { ...profile.incrementKg, [eq]: n } });
                  }}
                />
              </label>
            ))}
          </div>
        </Card>

        <Card className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">App icon badge</h2>
              <p className="text-xs text-muted">Shows today’s open to-dos (weigh-in, check-in, training, protein) as a number on the installed app’s icon.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!!profile.appBadge}
              aria-label="App icon badge"
              disabled={!badgeSupported()}
              onClick={() => {
                const on = !profile.appBadge;
                if (on && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
                if (!on) clearBadge();
                void updateProfile({ appBadge: on });
              }}
              className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-40 ${profile.appBadge ? 'bg-accent' : 'bg-line'}`}
            >
              <span className={`absolute top-1 h-6 w-6 rounded-full bg-ink transition-[left] ${profile.appBadge ? 'left-7 !bg-accent-ink' : 'left-1'}`} />
            </button>
          </div>
          <p className="text-xs text-muted">
            {badgeSupported()
              ? 'Updates whenever you open the app (there is no server to push updates). On iPhone, allow notifications when asked or the badge stays hidden.'
              : 'This browser can’t badge the icon. Install Lean 80 to the home screen and open it from there.'}{' '}
            <Link to="/glance" className="text-accent">Open Glance ›</Link>
          </p>
        </Card>

        <RemindersSettings />

        <DataSettings />

        <Card className="space-y-3">
          <h2 className="font-semibold">Demo and reset</h2>
          {confirm === 'demo' ? (
            <Button
              variant="danger"
              className="w-full"
              onClick={() =>
                void loadDemoData().then((d) => {
                  setConfirm(null);
                  setStatus(`Loaded ${d.sessions.length} workouts in ${d.blocks.length} blocks, ${d.weighIns.length} weigh-ins, ${d.foodEntries.length} food entries and ${d.measurements.length} measurements.`);
                })
              }
            >
              Replace my workouts, weigh-ins, food diary, cardio, check-ins, measurements and blocks with demo data
            </Button>
          ) : (
            <Button className="w-full" onClick={() => setConfirm('demo')}>
              Load demo data (6 weeks)
            </Button>
          )}
          {confirm === 'reset' ? (
            <Button
              variant="danger"
              className="w-full"
              onClick={() =>
                void resetAllData()
                  .then(() => ensureSeeded())
                  .then(() => window.location.reload())
              }
            >
              Tap again to erase everything
            </Button>
          ) : (
            <Button variant="ghost" className="w-full" onClick={() => setConfirm('reset')}>
              Reset all data
            </Button>
          )}
          {status && <p className="text-sm text-accent">{status}</p>}
        </Card>
        <p className="pb-4 text-center text-xs text-muted">Lean 80 gives training guidance, not medical advice.</p>
      </div>
    </div>
  );
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

type NutritionKey = 'proteinGPerKg' | 'fatMinGPerKg' | 'surplusKcal' | 'trainingDayExtraCarbsG' | 'restDayCarbReductionG';

const NUTRITION_FIELDS: [NutritionKey, string][] = [
  ['proteinGPerKg', 'Protein (g/kg)'],
  ['fatMinGPerKg', 'Min fat (g/kg)'],
  ['surplusKcal', 'Surplus (kcal)'],
  ['trainingDayExtraCarbsG', 'Training day carbs +g'],
  ['restDayCarbReductionG', 'Rest day carbs −g'],
];

function NutritionSettings(): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  if (!profile) return null;
  const restDays = profile.restDays ?? [0];
  const setNutrition = (key: NutritionKey, v: string): void => {
    const n = Number(v.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return;
    const o = profile.coachOverrides ?? {};
    void updateProfile({ coachOverrides: { ...o, nutrition: { ...o.nutrition, [key]: n } } });
  };
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Nutrition targets</h2>
      <div className="grid grid-cols-2 gap-2">
        {NUTRITION_FIELDS.map(([key, label]) => (
          <label key={key}>
            <Label>{label}</Label>
            <Input inputMode="decimal" defaultValue={config.nutrition[key]} onBlur={(e) => setNutrition(key, e.target.value)} />
          </label>
        ))}
      </div>
      <div>
        <Label>Planned rest days (lower carbs)</Label>
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((d, i) => {
            const on = restDays.includes(i as Weekday);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                className={`min-h-11 rounded-lg border text-xs ${on ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted'}`}
                onClick={() =>
                  void updateProfile({
                    restDays: on ? restDays.filter((x) => x !== i) : ([...restDays, i].sort() as Weekday[]),
                  })
                }
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-muted">
        Ranges from the spec: protein 1.8–2.2 g/kg, fat at least 0.8 g/kg. Calories can never be set below your BMR. A day with a logged workout always
        counts as a training day.
      </p>
    </Card>
  );
}

/** Times the coach never plans training in (e.g. work). */
function UnavailableSettings(): ReactNode {
  const profile = useProfile();
  if (!profile) return null;
  const rows = profile.unavailable;
  const save = (next: TimeWindow[]): void => void updateProfile({ unavailable: next });
  const update = (i: number, patch: Partial<TimeWindow>): void => save(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Unavailable times</h2>
      <p className="text-xs text-muted">The coach won't suggest training during these (e.g. work).</p>
      {rows.map((r, i) => (
        <div key={`${i}-${r.day}-${r.start}-${r.end}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
          <select
            className="min-h-12 min-w-0 rounded-xl border border-line bg-surface-2 px-2 text-ink"
            aria-label="Day"
            value={r.day}
            onChange={(e) => update(i, { day: Number(e.target.value) as Weekday })}
          >
            {WEEKDAYS.map((d, n) => (
              <option key={d} value={n}>
                {d}
              </option>
            ))}
          </select>
          <Input type="time" className="min-w-0 px-2" aria-label="From" defaultValue={r.start} onBlur={(e) => e.target.value && update(i, { start: e.target.value })} />
          <Input type="time" className="min-w-0 px-2" aria-label="To" defaultValue={r.end} onBlur={(e) => e.target.value && update(i, { end: e.target.value })} />
          <button type="button" className="min-h-11 min-w-11 text-muted" aria-label="Remove" onClick={() => save(rows.filter((_, j) => j !== i))}>
            ✕
          </button>
        </div>
      ))}
      <Button className="w-full" onClick={() => save([...rows, { day: 1, start: '09:00', end: '17:00' }])}>
        Add a time
      </Button>
    </Card>
  );
}
