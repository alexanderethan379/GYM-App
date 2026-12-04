import { useState, type ReactNode } from 'react';
import { useProfile } from '../../app/hooks';
import { loadDemoData, resetAllData } from '../../db/demo';
import { ensureSeeded, updateProfile } from '../../db/repo';
import type { Equipment, Profile } from '../../db/types';
import { Button, Card, Empty, Input, Label, PageHeader } from '../../ui/kit';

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
    <div className="pb-24">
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
          <p className="text-xs text-muted">
            Unavailable: {profile.unavailable.map((u) => `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][u.day]} ${u.start}–${u.end}`).join(', ')}.
            Editing these comes with the coach in Phase 3.
          </p>
        </Card>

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

        <Card className="space-y-3">
          <h2 className="font-semibold">Data</h2>
          <p className="text-sm text-muted">Everything is stored on this device only.</p>
          {confirm === 'demo' ? (
            <Button
              variant="danger"
              className="w-full"
              onClick={() =>
                void loadDemoData().then((d) => {
                  setConfirm(null);
                  setStatus(`Loaded ${d.sessions.length} workouts and ${d.weighIns.length} weigh-ins.`);
                })
              }
            >
              Replace my workouts and weigh-ins with demo data
            </Button>
          ) : (
            <Button className="w-full" onClick={() => setConfirm('demo')}>
              Load demo data (3 weeks)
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
