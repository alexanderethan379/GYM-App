import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useCoachConfig, useExercises, useProfile } from '../../app/hooks';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import { trendSeries } from '../../domain/bodyweight';
import { MUSCLE_REGION } from '../../domain/muscles';
import { weeklyBuckets, type Region } from '../../domain/progress';
import { addDays, startOfWeek } from '../../lib/dates';
import { formatShortDay } from '../../lib/format';
import { Card, Empty, PageHeader } from '../../ui/kit';
import { CHART } from '../../ui/chart';
import { useMacroTargets } from '../nutrition/useNutrition';

const RANGES = [8, 12, 26] as const;

export function ProgressPage(): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  const exercises = useExercises();
  const target = useMacroTargets(new Date());
  const [weeks, setWeeks] = useState<(typeof RANGES)[number]>(8);
  const from = addDays(startOfWeek(new Date()), -7 * (weeks - 1)).toISOString();
  const data = useLiveQuery(async () => {
    const [weighIns, food, sets, cardio, measurements] = await Promise.all([
      db.weighIns.orderBy('at').toArray(),
      db.foodEntries.where('at').aboveOrEqual(from).toArray(),
      db.sets.where('at').aboveOrEqual(from).toArray(),
      db.cardio.where('at').aboveOrEqual(from).toArray(),
      db.measurements.orderBy('at').toArray(),
    ]);
    return {
      weighIns: weighIns.filter(alive),
      food: food.filter(alive),
      sets: sets.filter(alive),
      cardio: cardio.filter(alive),
      measurements: measurements.filter(alive),
    };
  }, [from]);

  if (!data || !exercises || !profile) return <Empty>Loading…</Empty>;

  const regionOf = (id: string): Region | undefined => {
    const m = exercises.get(id)?.primaryMuscles[0];
    return m ? MUSCLE_REGION[m] : undefined;
  };
  const buckets = weeklyBuckets({
    now: new Date(),
    weeks,
    foodEntries: data.food,
    sets: data.sets,
    regionOf,
    cardio: data.cardio,
    weighIns: data.weighIns,
    minLoggedDayKcal: config.adaptive.minLoggedDayKcal,
    hardSetMaxRir: config.training.hardSetMaxRir,
    trendWindowDays: config.body.trendWindowDays,
  });
  const weight = trendSeries(data.weighIns, config.body.trendWindowDays)
    .filter((p) => p.date.toISOString() >= from)
    .map((p) => ({ day: formatShortDay(p.date), raw: p.raw, trend: Math.round(p.trend * 100) / 100 }));
  const trendAll = trendSeries(data.weighIns, config.body.trendWindowDays);
  const waist = data.measurements
    .filter((m) => m.waistCm !== undefined)
    .map((m) => {
      const t = [...trendAll].reverse().find((p) => p.date <= new Date(m.at));
      return { day: formatShortDay(m.at), waist: m.waistCm, weight: t ? Math.round(t.trend * 10) / 10 : undefined };
    });

  return (
    <div className="pb-dock">
      <PageHeader title="Charts" />
      <div className="space-y-4 px-4">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface p-1" role="tablist" aria-label="Range">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={weeks === r}
              className={`min-h-11 rounded-lg text-sm font-semibold ${weeks === r ? 'bg-accent text-accent-ink' : 'text-muted'}`}
              onClick={() => setWeeks(r)}
            >
              {r} weeks
            </button>
          ))}
        </div>

        <ChartCard title="Bodyweight" note={`Dots = weigh-ins, line = ${config.body.trendWindowDays}-day average, dashed = goal ${profile.goalWeightKg} kg`} empty={weight.length < 2}>
          <ComposedChart data={weight} margin={CHART.margin}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="day" tick={CHART.tick} interval="preserveStartEnd" />
            <YAxis domain={['dataMin - 0.5', 'dataMax + 0.5']} tick={CHART.tick} tickFormatter={(v: number) => v.toFixed(1)} />
            <Tooltip {...CHART.tooltip} />
            <Scatter dataKey="raw" name="Weigh-in" fill={CHART.muted} />
            <Line type="monotone" dataKey="trend" name="Trend" stroke={CHART.accent} strokeWidth={2.5} dot={false} />
            <ReferenceLine y={profile.goalWeightKg} stroke={CHART.amber} strokeDasharray="4 4" ifOverflow="hidden" />
          </ComposedChart>
        </ChartCard>

        <ChartCard
          title="Average daily calories"
          note={target ? `Weekly average of logged days. Dashed = today's target (${Math.round(target.kcal)} kcal).` : 'Weekly average of logged days.'}
          empty={!buckets.some((b) => b.avgKcal)}
        >
          <BarChart data={buckets} margin={CHART.margin}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="label" tick={CHART.tick} />
            <YAxis tick={CHART.tick} domain={[0, 'dataMax + 300']} />
            <Tooltip {...CHART.tooltip} />
            <Bar dataKey="avgKcal" name="kcal" fill={CHART.amber} radius={[4, 4, 0, 0]} />
            {target && <ReferenceLine y={target.kcal} stroke={CHART.accent} strokeDasharray="4 4" />}
          </BarChart>
        </ChartCard>

        <ChartCard title="Average daily protein (g)" note={target ? `Dashed = target ${target.protein} g.` : undefined} empty={!buckets.some((b) => b.avgProtein)}>
          <BarChart data={buckets} margin={CHART.margin}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="label" tick={CHART.tick} />
            <YAxis tick={CHART.tick} />
            <Tooltip {...CHART.tooltip} />
            <Bar dataKey="avgProtein" name="Protein" fill={CHART.sky} radius={[4, 4, 0, 0]} />
            {target && <ReferenceLine y={target.protein} stroke={CHART.accent} strokeDasharray="4 4" />}
          </BarChart>
        </ChartCard>

        <ChartCard title="Hard sets per week" note="Split by the main muscle of each exercise." empty={!buckets.some((b) => b.hardSets)}>
          <BarChart data={buckets} margin={CHART.margin}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="label" tick={CHART.tick} />
            <YAxis tick={CHART.tick} />
            <Tooltip {...CHART.tooltip} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="upperSets" name="Upper" stackId="s" fill={CHART.accent} />
            <Bar dataKey="lowerSets" name="Lower" stackId="s" fill={CHART.violet} />
            <Bar dataKey="coreSets" name="Core" stackId="s" fill={CHART.muted} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ChartCard>

        <ChartCard title="Cardio minutes per week" note={`Dashed = target ${config.cardio.weeklyMinutes} min.`} empty={!buckets.some((b) => b.cardioMinutes)}>
          <BarChart data={buckets} margin={CHART.margin}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="label" tick={CHART.tick} />
            <YAxis tick={CHART.tick} />
            <Tooltip {...CHART.tooltip} />
            <Bar dataKey="cardioMinutes" name="Minutes" fill={CHART.sky} radius={[4, 4, 0, 0]} />
            <ReferenceLine y={config.cardio.weeklyMinutes} stroke={CHART.accent} strokeDasharray="4 4" />
          </BarChart>
        </ChartCard>

        <ChartCard title="Waist vs weight" note="If the waist line climbs faster than weight, the surplus is probably too big." empty={waist.length < 2}>
          <LineChart data={waist} margin={{ ...CHART.margin, right: -12 }}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="day" tick={CHART.tick} />
            <YAxis yAxisId="cm" tick={CHART.tick} domain={['dataMin - 1', 'dataMax + 1']} />
            <YAxis yAxisId="kg" orientation="right" tick={CHART.tick} domain={['dataMin - 1', 'dataMax + 1']} />
            <Tooltip {...CHART.tooltip} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line yAxisId="cm" dataKey="waist" name="Waist (cm)" stroke={CHART.rose} strokeWidth={2} />
            <Line yAxisId="kg" dataKey="weight" name="Trend weight (kg)" stroke={CHART.accent} strokeWidth={2} />
          </LineChart>
        </ChartCard>
        <p className="text-xs text-muted">Per-exercise e1RM charts are under Train → Exercises &amp; PRs.</p>
      </div>
    </div>
  );
}

function ChartCard({ title, note, empty, children }: { title: string; note?: string | undefined; empty: boolean; children: ReactNode }): ReactNode {
  return (
    <Card>
      <h2 className="font-semibold">{title}</h2>
      {note && <p className="mb-2 text-xs text-muted">{note}</p>}
      {empty ? (
        <p className="py-6 text-center text-sm text-muted">Not enough data yet.</p>
      ) : (
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            {children as React.ReactElement}
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
