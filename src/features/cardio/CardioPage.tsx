import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCoachConfig, useProfile } from '../../app/hooks';
import { planCardio } from '../../coach/rules/cardio';
import { addCardio, cardioBetween, deleteCardio } from '../../db/cardioRepo';
import { latestBodyweight } from '../../db/repo';
import type { CardioSession } from '../../db/types';
import {
  CARDIO_TYPES,
  cardioTotals,
  estimateCardioKcal,
  hrZones,
  INTENSITY_LABELS,
  intensityFromHr,
  type CardioIntensity,
} from '../../domain/cardio';
import { addDays, startOfWeek } from '../../lib/dates';
import { formatShortDay, formatTime, formatWeekday, toLocalInputValue } from '../../lib/format';
import { Button, Card, Empty, Input, Label, PageHeader } from '../../ui/kit';
import { Sheet } from '../../ui/Sheet';
import { useCoach } from '../coach/useCoach';

export function CardioPage(): ReactNode {
  const config = useCoachConfig();
  const coach = useCoach();
  const [params, setParams] = useSearchParams();
  const logging = params.get('log') === '1';
  const setLogging = (on: boolean): void => setParams(on ? { log: '1' } : {}, { replace: true });
  const now = new Date();
  const weekStart = startOfWeek(now);
  const history = useLiveQuery(() => cardioBetween(addDays(weekStart, -28), addDays(weekStart, 7)), [weekStart.getTime()]);

  if (!history) return <Empty>Loading…</Empty>;
  const thisWeek = history.filter((c) => new Date(c.at) >= weekStart);
  const totals = cardioTotals(thisWeek);
  const c = config.cardio;
  const plan = coach ? planCardio({ now, logged: coach.input.cardio, week: coach.input.week }, config).plan : [];

  return (
    <div className="pb-44">
      <PageHeader title="Cardio" />
      <div className="space-y-4 px-4">
        <Card>
          <p className="text-sm text-muted">This week</p>
          <div className="mt-1 grid grid-cols-2 gap-3">
            <Meter label="Sessions" value={totals.sessions} target={c.weeklySessions} unit="" />
            <Meter label="Minutes" value={totals.minutes} target={c.weeklyMinutes} unit=" min" />
          </div>
          <p className="mt-2 text-xs text-muted">
            {totals.zone2Minutes} min in Zone 2. Target {c.weeklySessions} sessions / {c.weeklyMinutes} min, editable in Settings → Coach.
          </p>
        </Card>

        {plan.length > 0 && (
          <Card>
            <h2 className="font-semibold">Plan for the rest of the week</h2>
            <ul className="mt-2 divide-y divide-line">
              {plan.map((p) => (
                <li key={p.date.toISOString()} className="flex min-h-12 items-center justify-between gap-2 py-2">
                  <span className="w-12 font-medium">{formatWeekday(p.date, true)}</span>
                  <span className="flex-1">
                    {p.minutes} min {p.type}
                    <span className="block text-xs text-muted">{p.slot}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-muted">Rest days and days after upper sessions come first. Only easy walking the day before legs.</p>
          </Card>
        )}

        <section>
          <h2 className="mb-2 text-lg font-semibold">Last 4 weeks</h2>
          {history.length === 0 && <Empty>No cardio logged yet.</Empty>}
          <ul className="space-y-2">
            {[...history].reverse().map((s) => (
              <CardioRow key={s.id} s={s} />
            ))}
          </ul>
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-[var(--dock)] z-10 mx-auto max-w-lg px-4 pb-3">
        <Button className="w-full border-accent/40 text-lg font-semibold !text-accent shadow-lg shadow-black/40" onClick={() => setLogging(true)}>
          Log cardio
        </Button>
      </div>
      {logging && <LogCardioSheet onClose={() => setLogging(false)} />}
    </div>
  );
}

function Meter({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }): ReactNode {
  const pct = target > 0 ? Math.min(1, value / target) : 0;
  return (
    <div>
      <p className="text-2xl font-bold">
        {value}
        <span className="text-base font-normal text-muted">
          {' '}
          / {target}
          {unit}
        </span>
      </p>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={label} aria-valuenow={Math.round(pct * 100)}>
        <div className={`h-full rounded-full ${pct >= 1 ? 'bg-accent' : 'bg-info'}`} style={{ width: `${pct * 100}%` }} />
      </div>
      <p className="mt-0.5 text-xs text-muted">{label}</p>
    </div>
  );
}

function CardioRow({ s }: { s: CardioSession }): ReactNode {
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="flex min-h-14 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-2">
      <div>
        <p className="font-medium">
          {s.minutes} min {s.type}
          <span className="ml-2 text-xs text-muted">{INTENSITY_LABELS[s.intensity]}</span>
        </p>
        <p className="text-sm text-muted">
          {formatShortDay(s.at)} {formatTime(s.at)}
          {s.km !== undefined && ` · ${s.km} km`}
          {s.avgHr !== undefined && ` · ${s.avgHr} bpm`}
          {s.kcal !== undefined && ` · ~${s.kcal} kcal`}
        </p>
      </div>
      <button
        type="button"
        className={`min-h-11 min-w-11 rounded-lg px-2 text-sm ${confirm ? 'bg-danger/15 text-danger' : 'text-muted'}`}
        aria-label={confirm ? 'Tap again to delete' : 'Delete'}
        onClick={() => (confirm ? void deleteCardio(s.id) : setConfirm(true))}
        onBlur={() => setConfirm(false)}
      >
        {confirm ? 'Delete?' : '✕'}
      </button>
    </li>
  );
}

const INTENSITIES: CardioIntensity[] = ['zone2', 'moderate', 'hard'];

function LogCardioSheet({ onClose }: { onClose: () => void }): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  const [type, setType] = useState<string>('incline walk');
  const [minutes, setMinutes] = useState('40');
  const [km, setKm] = useState('');
  const [hr, setHr] = useState('');
  const [intensity, setIntensity] = useState<CardioIntensity>('zone2');
  const [kcal, setKcal] = useState('');
  const [at, setAt] = useState(() => toLocalInputValue(new Date()));
  const latestWeight = useLiveQuery(() => latestBodyweight(), []);

  const num = (s: string): number => Number(s.replace(',', '.'));
  const mins = num(minutes);
  const weight = latestWeight ?? profile?.startWeightKg ?? 72.5;
  const estimate = estimateCardioKcal(type, intensity, mins, weight);
  const zones = profile ? hrZones(profile.age, config.cardio.maxHrBase, config.cardio.zone2PctMaxHr) : undefined;
  const hrValue = num(hr);
  const hrHint = zones && hrValue > 40 ? intensityFromHr(hrValue, zones) : undefined;
  const valid = mins > 0 && mins < 600;

  async function save(): Promise<void> {
    if (!valid) return;
    await addCardio({
      at: new Date(at).toISOString(),
      type,
      minutes: Math.round(mins),
      intensity,
      kcal: kcal.trim() ? Math.round(num(kcal)) : estimate,
      ...(km.trim() && num(km) > 0 && { km: num(km) }),
      ...(hr.trim() && hrValue > 0 && { avgHr: Math.round(hrValue) }),
    });
    onClose();
  }

  return (
    <Sheet title="Log cardio" onClose={onClose}>
      <div className="space-y-3">
        <div>
          <Label>Type</Label>
          <div className="flex flex-wrap gap-2">
            {CARDIO_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={type === t}
                className={`min-h-11 rounded-lg border px-3 text-sm ${type === t ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted'}`}
                onClick={() => setType(t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label>
            <Label>Minutes</Label>
            <Input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </label>
          <label>
            <Label>Distance (km)</Label>
            <Input inputMode="decimal" placeholder="optional" value={km} onChange={(e) => setKm(e.target.value)} />
          </label>
          <label>
            <Label>Avg HR</Label>
            <Input inputMode="numeric" placeholder="optional" value={hr} onChange={(e) => setHr(e.target.value)} />
          </label>
        </div>
        <div>
          <Label>Intensity</Label>
          <div className="grid grid-cols-3 gap-2">
            {INTENSITIES.map((i) => (
              <button
                key={i}
                type="button"
                aria-pressed={intensity === i}
                className={`min-h-11 rounded-lg border text-sm ${intensity === i ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted'}`}
                onClick={() => setIntensity(i)}
              >
                {INTENSITY_LABELS[i]}
              </button>
            ))}
          </div>
          {zones && (
            <p className="mt-1 text-xs text-muted">
              Zone 2 for you is about {zones.zone2.min}–{zones.zone2.max} bpm (max HR ≈ {zones.maxHr}).
              {hrHint && hrHint !== intensity && (
                <>
                  {' '}
                  {hrValue} bpm looks like <strong className="text-warn">{INTENSITY_LABELS[hrHint]}</strong>.{' '}
                  <button type="button" className="text-accent underline" onClick={() => setIntensity(hrHint)}>
                    Use that
                  </button>
                </>
              )}
            </p>
          )}
        </div>
        <div className="grid grid-cols-5 gap-2">
          <label className="col-span-2">
            <Label>kcal (estimate)</Label>
            <Input inputMode="numeric" placeholder={String(estimate)} value={kcal} onChange={(e) => setKcal(e.target.value)} />
          </label>
          <label className="col-span-3">
            <Label>When</Label>
            <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-muted">
          Estimate: ~{estimate} kcal from {Math.round(weight * 10) / 10} kg bodyweight. Watch and machine numbers are often higher; type yours to override.
        </p>
        <Button variant="primary" className="w-full text-lg" disabled={!valid} onClick={() => void save()}>
          Save {valid ? `${Math.round(mins)} min ${type}` : ''}
        </Button>
      </div>
    </Sheet>
  );
}
