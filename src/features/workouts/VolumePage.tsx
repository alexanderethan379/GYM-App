import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useActiveProgramme, useCoachConfig, useExercises, useProfile } from '../../app/hooks';
import { countHardSets, plannedWeeklySets, regionTotals, volumeRule, volumeTable, type MuscleSets } from '../../coach/rules/volume';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import { heatFor, type Heat } from '../../domain/heatmap';
import { MUSCLE_LABELS, type Muscle } from '../../domain/muscles';
import { startOfWeek } from '../../lib/dates';
import { formatNumber } from '../../lib/format';
import { BodyMap, HeatLegend } from '../../ui/BodyMap';
import { Card, Empty, PageHeader } from '../../ui/kit';
import { RecommendationCard } from '../../ui/RecommendationCard';

export function VolumePage(): ReactNode {
  const profile = useProfile();
  const programme = useActiveProgramme();
  const exercises = useExercises();
  const config = useCoachConfig();
  const [mode, setMode] = useState<'week' | 'plan'>('week');
  const [selected, setSelected] = useState<Muscle | undefined>();

  const weekSets = useLiveQuery(async () => {
    const from = startOfWeek(new Date()).toISOString();
    return (await db.sets.where('at').aboveOrEqual(from).toArray()).filter(alive);
  }, []);

  if (!profile || !exercises || !weekSets) return <Empty>Loading…</Empty>;

  const muscles = (id: string) => {
    const e = exercises.get(id);
    return { primary: e?.primaryMuscles ?? [], secondary: e?.secondaryMuscles ?? [] };
  };

  let sets: MuscleSets;
  if (mode === 'week') {
    const byExercise = new Map<string, typeof weekSets>();
    for (const s of weekSets) byExercise.set(s.exerciseId, [...(byExercise.get(s.exerciseId) ?? []), s]);
    sets = countHardSets([...byExercise.entries()].map(([id, list]) => ({ muscles: muscles(id), sets: list })), config);
  } else {
    const timesPerWeek = programme ? programme.daysPerWeek / Math.max(1, programme.days.length) : 0;
    sets = plannedWeeklySets(
      (programme?.days ?? []).map((d) => ({
        timesPerWeek,
        exercises: d.exercises.map((e) => ({ muscles: muscles(e.exerciseId), sets: e.sets })),
      })),
      config,
    );
  }

  const daysIntoWeek = ((new Date().getDay() + 6) % 7) + 1;
  const label = mode === 'week' ? 'this week' : 'planned per week';
  const recs = volumeRule(sets, profile.priorityMuscles, config, {
    label,
    confidence: mode === 'plan' ? 'high' : daysIntoWeek >= 6 ? 'medium' : 'low',
  });
  const regions = regionTotals(sets);
  const table = volumeTable(sets, profile.priorityMuscles, config);
  const heat = Object.fromEntries(table.map((r) => [r.muscle, heatFor(r.sets, r.target)])) as Record<Muscle, Heat>;
  const sel = selected ? table.find((r) => r.muscle === selected) : undefined;
  const onTarget = table.filter((r) => r.target.min > 0 && heat[r.muscle].status === 'in-range').length;
  const targeted = table.filter((r) => r.target.min > 0).length;
  const rows = table.filter((r) => r.sets > 0 || r.target.min > 0);
  const scaleMax = Math.max(22, ...rows.map((r) => r.sets));

  return (
    <div className="pb-dock">
      <PageHeader title="Weekly volume" />
      <div className="space-y-4 px-4">
        <div className="grid grid-cols-2 rounded-xl border border-line p-1">
          {(['week', 'plan'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`min-h-11 rounded-lg ${mode === m ? 'bg-surface-2 font-semibold' : 'text-muted'}`}
            >
              {m === 'week' ? 'This week (logged)' : 'Programme (planned)'}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">
          Hard sets per muscle. Primary muscle = 1 set, secondary = {config.training.secondaryMuscleWeight}. Shaded band = target.
          {mode === 'week' && daysIntoWeek < 6 && ' The week is not over yet, so low numbers are expected.'}
        </p>
        <Card className="space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="eyebrow">Muscle map</span>
            <span className="num text-xs text-muted">
              {onTarget} of {targeted} on target
            </span>
          </div>
          <BodyMap heat={heat} {...(selected && { selected })} onSelect={(m) => setSelected((cur) => (cur === m ? undefined : m))} />
          <HeatLegend />
          <div className="min-h-12 rounded-xl bg-surface-2 px-3 py-2 text-sm" aria-live="polite">
            {sel ? (
              <>
                <p className="flex justify-between font-semibold">
                  <span>
                    {MUSCLE_LABELS[sel.muscle]}
                    {sel.priority && <span className="text-accent"> ★ priority</span>}
                  </span>
                  <span className="num">
                    {formatNumber(sel.sets)} <span className="font-normal text-muted">/ {sel.target.min}–{sel.target.max}</span>
                  </span>
                </p>
                <p className="text-xs text-muted">
                  {heat[sel.muscle].status === 'above'
                    ? `${formatNumber(sel.sets - sel.target.max)} sets over the top of the target`
                    : heat[sel.muscle].setsToMin > 0
                      ? `${formatNumber(heat[sel.muscle].setsToMin)} more hard sets to reach the minimum`
                      : sel.target.min === 0 && sel.sets === 0
                        ? 'No minimum: indirect work covers it'
                        : 'On target'}
                </p>
              </>
            ) : (
              <p className="pt-1.5 text-center text-xs text-muted">Tap a muscle for its sets and target.</p>
            )}
          </div>
        </Card>
        <Card>
          <div className="mb-3 flex justify-between text-sm">
            <span>Upper {formatNumber(regions.upper)}</span>
            <span>Lower {formatNumber(regions.lower)}</span>
            <span>Core {formatNumber(regions.core)}</span>
          </div>
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.muscle}>
                <div className="flex justify-between text-sm">
                  <span className={r.priority ? 'font-semibold text-accent' : ''}>
                    {MUSCLE_LABELS[r.muscle]}
                    {r.priority && ' ★'}
                  </span>
                  <span className={r.status === 'below' ? 'text-warn' : r.status === 'above' ? 'text-danger' : 'text-muted'}>
                    {formatNumber(r.sets)} / {r.target.min}–{r.target.max}
                  </span>
                </div>
                <div className="relative mt-1 h-2.5 rounded-full bg-surface-2">
                  <div
                    className="absolute inset-y-0 rounded-full bg-accent/20"
                    style={{ left: `${(r.target.min / scaleMax) * 100}%`, width: `${((r.target.max - r.target.min) / scaleMax) * 100}%` }}
                  />
                  <div
                    className={`absolute inset-y-0 left-0 rounded-full ${r.status === 'below' ? 'bg-warn' : r.status === 'above' ? 'bg-danger' : 'bg-accent'}`}
                    style={{ width: `${Math.min(100, (r.sets / scaleMax) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>
        {recs.map((r) => (
          <RecommendationCard key={r.id} rec={r} />
        ))}
      </div>
    </div>
  );
}
