import { useLiveQuery } from 'dexie-react-hooks';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts';
import { useCoachConfig, useExercises, useProfile } from '../../app/hooks';
import { countHardSets, volumeRule } from '../../coach/rules/volume';
import { stallRule } from '../../coach/rules/stall';
import type { Recommendation } from '../../coach/types';
import { db } from '../../db/db';
import { alive, exerciseHistory, startSession } from '../../db/repo';
import { trendSeries, weeklyRate } from '../../domain/bodyweight';
import { startOfWeek } from '../../lib/dates';
import { formatDate, formatNumber, formatSigned } from '../../lib/format';
import { Button, Card, PageHeader } from '../../ui/kit';
import { RecommendationCard } from '../../ui/RecommendationCard';
import { MacroBars } from '../nutrition/MacroBars';
import { useDayEntries, useMacroTargets } from '../nutrition/useNutrition';
import { useNextWorkout } from '../workouts/useNextWorkout';
import { sumMacros } from '../../domain/nutrition';

export function TodayPage(): ReactNode {
  const navigate = useNavigate();
  const profile = useProfile();
  const exercises = useExercises();
  const config = useCoachConfig();
  const { programme, nextDay, open } = useNextWorkout();
  const weighIns = useLiveQuery(async () => (await db.weighIns.orderBy('at').toArray()).filter(alive), []);

  const coach = useLiveQuery(async () => {
    if (!profile || !exercises || !programme) return [] as Recommendation[];
    const recs: Recommendation[] = [];
    const slots = programme.days.flatMap((d) => d.exercises);
    for (const slot of slots) {
      const ex = exercises.get(slot.exerciseId);
      if (!ex) continue;
      const r = stallRule(
        { exerciseId: ex.id, exerciseName: ex.name, repMin: slot.repMin, repMax: slot.repMax, history: await exerciseHistory(ex.id) },
        config,
      );
      // The same exercise can sit in more than one day (e.g. lateral raises on push and pull).
      if (r && !recs.some((x) => x.id === r.id)) recs.push(r);
    }
    const weekSets = (await db.sets.where('at').aboveOrEqual(startOfWeek(new Date()).toISOString()).toArray()).filter(alive);
    const byEx = new Map<string, typeof weekSets>();
    for (const s of weekSets) byEx.set(s.exerciseId, [...(byEx.get(s.exerciseId) ?? []), s]);
    const muscleSets = countHardSets(
      [...byEx.entries()].map(([id, sets]) => ({
        muscles: { primary: exercises.get(id)?.primaryMuscles ?? [], secondary: exercises.get(id)?.secondaryMuscles ?? [] },
        sets,
      })),
      config,
    );
    const daysIntoWeek = ((new Date().getDay() + 6) % 7) + 1;
    // Only judge the week's volume once it is nearly over (Saturday onwards).
    if (daysIntoWeek >= 6) {
      recs.push(
        ...volumeRule(muscleSets, profile.priorityMuscles, config, { label: 'this week', confidence: 'medium' }).filter(
          (r) => r.priority <= 2,
        ),
      );
    }
    return recs.sort((a, b) => a.priority - b.priority).slice(0, 5);
  }, [profile, exercises, programme, config]);

  const series = weighIns ? trendSeries(weighIns, config.body.trendWindowDays) : [];
  const rate = weighIns ? weeklyRate(weighIns, config.body.trendWindowDays) : undefined;
  const latest = series.at(-1);

  async function start(): Promise<void> {
    const s = await startSession(programme, nextDay, profile?.activeBlockId);
    navigate(`/session/${s.id}`);
  }

  return (
    <div className="pb-24">
      <PageHeader title="Today" right={<span className="text-sm text-muted">{formatDate(new Date())}</span>} />
      <div className="space-y-4 px-4">
        <Card>
          <p className="text-sm text-muted">{open ? 'Workout in progress' : 'Next workout'}</p>
          <p className="text-2xl font-bold">{open?.dayName ?? nextDay?.name ?? 'Freestyle'}</p>
          {!open && nextDay && (
            <p className="mt-1 text-sm text-muted">
              {nextDay.exercises.length} exercises · {nextDay.exercises.reduce((n, e) => n + e.sets, 0)} working sets
            </p>
          )}
          <Button variant="primary" className="mt-3 w-full text-lg" onClick={() => (open ? navigate(`/session/${open.id}`) : void start())}>
            {open ? 'Resume' : 'Start'}
          </Button>
        </Card>

        <TodayMacros />

        <Link to="/body" className="block">
          <Card>
            <div className="flex items-end justify-between">
              <div>
                <p className="text-sm text-muted">Trend weight</p>
                <p className="text-2xl font-bold">{latest ? `${formatNumber(latest.trend, 1)} kg` : 'Log a weigh-in'}</p>
                {rate && <p className="text-sm text-muted">{formatSigned(rate.kgPerWeek, 2, ' kg')} / week</p>}
                {profile && latest && (
                  <p className="text-xs text-muted">{formatNumber(profile.goalWeightKg - latest.trend, 1)} kg to {profile.goalWeightKg} kg</p>
                )}
              </div>
              {series.length > 2 && (
                <div className="h-16 w-32">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={series.slice(-21)}>
                      <YAxis hide domain={['dataMin - 0.2', 'dataMax + 0.2']} />
                      <Line type="monotone" dataKey="trend" stroke="#34d399" strokeWidth={2} dot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </Card>
        </Link>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Coach</h2>
          {coach?.length === 0 && (
            <p className="text-sm text-muted">Nothing to flag. Progression tips show on each exercise when you train.</p>
          )}
          {coach?.map((r) => <RecommendationCard key={r.id} rec={r} />)}
          <p className="text-xs text-muted">
            Meal timing, cardio and the full coach feed arrive in Phase 3. Guidance only, not medical advice.
          </p>
        </section>
      </div>
    </div>
  );
}

function TodayMacros(): ReactNode {
  const today = new Date();
  const entries = useDayEntries(today);
  const targets = useMacroTargets(today);
  if (!entries || !targets) return null;
  const totals = sumMacros(entries);
  const proteinLeft = Math.round(targets.protein - totals.protein);
  return (
    <Link to="/food" className="block">
      <Card>
        <div className="mb-2 flex items-baseline justify-between">
          <p className="text-sm text-muted">{targets.dayType === 'training' ? 'Training day' : 'Rest day'} macros</p>
          <p className="text-sm text-accent">{entries.length === 0 ? 'Log food ›' : `${entries.length} entries ›`}</p>
        </div>
        <MacroBars totals={totals} targets={targets} compact />
        {proteinLeft > 0 && entries.length > 0 && <p className="mt-2 text-xs text-muted">{proteinLeft} g protein to go today.</p>}
      </Card>
    </Link>
  );
}
