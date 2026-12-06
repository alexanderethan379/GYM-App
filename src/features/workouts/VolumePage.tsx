import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useActiveProgramme, useCoachConfig, useExercises, useProfile } from '../../app/hooks';
import { countHardSets, plannedWeeklySets, regionTotals, volumeRule, volumeTable, type MuscleSets } from '../../coach/rules/volume';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import { MUSCLE_LABELS } from '../../domain/muscles';
import { startOfWeek } from '../../lib/dates';
import { formatNumber } from '../../lib/format';
import { Card, Empty, PageHeader } from '../../ui/kit';
import { RecommendationCard } from '../../ui/RecommendationCard';

export function VolumePage(): ReactNode {
  const profile = useProfile();
  const programme = useActiveProgramme();
  const exercises = useExercises();
  const config = useCoachConfig();
  const [mode, setMode] = useState<'week' | 'plan'>('week');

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
  const rows = volumeTable(sets, profile.priorityMuscles, config).filter((r) => r.sets > 0 || r.target.min > 0);
  const regions = regionTotals(sets);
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
