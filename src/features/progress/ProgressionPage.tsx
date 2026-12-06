import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { useActiveProgramme, useCoachConfig, useExercises, useProfile } from '../../app/hooks';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import { trendSeries, weeklyRate } from '../../domain/bodyweight';
import { liftTrend, projectGoal, type GoalProjection, type LiftTrend } from '../../domain/projection';
import { formatDate, formatFixed, formatNumber, formatSigned } from '../../lib/format';
import { CHART } from '../../ui/chart';
import { Badge, Card, Empty, Eyebrow, PageHeader } from '../../ui/kit';
import { useLiftHistories } from './useLiftHistories';

const WEEK_MS = 7 * 86_400_000;

export function ProgressionPage(): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  const exercises = useExercises();
  const programme = useActiveProgramme();
  const weighIns = useLiveQuery(async () => (await db.weighIns.orderBy('at').toArray()).filter(alive), []);
  const [now] = useState(() => new Date());
  const series = weighIns ? trendSeries(weighIns, config.body.trendWindowDays) : [];
  const latest = series.at(-1);
  const rate = weighIns ? weeklyRate(weighIns, config.body.trendWindowDays) : undefined;
  const histories = useLiftHistories(latest?.trend);

  const goal = profile && latest && rate ? projectGoal({ currentKg: latest.trend, goalKg: profile.goalWeightKg, kgPerWeek: rate.kgPerWeek, now }, config.projection) : undefined;

  const order = new Map<string, number>();
  programme?.days.forEach((d) => d.exercises.forEach((e) => order.has(e.exerciseId) || order.set(e.exerciseId, order.size)));
  const lifts: { id: string; name: string; trend: LiftTrend }[] = [];
  for (const [id, pts] of histories ?? []) {
    const trend = liftTrend(pts, now, config.projection);
    if (trend) lifts.push({ id, name: exercises?.get(id)?.name ?? 'Exercise', trend });
  }
  lifts.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999) || b.trend.sessions - a.trend.sessions);
  const nextMilestone = lifts
    .filter((l) => l.trend.milestone)
    .sort((a, b) => a.trend.milestone!.date.getTime() - b.trend.milestone!.date.getTime())[0];

  return (
    <div className="pb-dock">
      <PageHeader title="Progression" />
      <div className="space-y-3 px-4">
        <WeightProjection goal={goal} goalKg={profile?.goalWeightKg} series={series} weighInsUsed={rate?.weighInsUsed ?? 0} now={now} />

        {nextMilestone && (
          <Card className="flex items-center gap-3 py-3">
            <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />
            <p className="text-sm text-soft">
              Next milestone: <strong className="text-ink">{nextMilestone.trend.milestone!.kg} kg {nextMilestone.name.toLowerCase()}</strong> estimated 1RM, expected around{' '}
              <span className="num">{formatDate(nextMilestone.trend.milestone!.date)}</span>
            </p>
          </Card>
        )}

        <Eyebrow className="px-1 pt-2">Key lifts · estimated 1RM in {config.projection.horizonWeeks} weeks</Eyebrow>
        {histories && lifts.length === 0 && (
          <Empty>
            Log at least {config.projection.minLiftSessions} sessions of a lift over {config.projection.minLiftSpanDays}+ days to see its projection.
          </Empty>
        )}
        {lifts.length > 0 && (
          <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
            {lifts.map((l) => (
              <LiftRow key={l.id} id={l.id} name={l.name} trend={l.trend} />
            ))}
          </ul>
        )}
        <p className="px-1 text-xs text-muted">
          Straight-line projections from your last {config.projection.liftWindowWeeks} weeks. Progress usually slows over time, so treat these as a guide, not a promise.
        </p>
      </div>
    </div>
  );
}

function confidenceLabel(c: 'low' | 'medium' | 'high'): string {
  return `${c[0]!.toUpperCase()}${c.slice(1)} confidence`;
}

function WeightProjection({
  goal,
  goalKg,
  series,
  weighInsUsed,
  now,
}: {
  goal: GoalProjection | undefined;
  goalKg: number | undefined;
  series: { date: Date; trend: number }[];
  weighInsUsed: number;
  now: Date;
}): ReactNode {
  if (!goal || goalKg === undefined || series.length < 2) {
    return (
      <Card>
        <Eyebrow>Bodyweight goal</Eyebrow>
        <p className="mt-2 text-sm text-muted">
          Log a week or more of weigh-ins to see when you'll reach your goal. <Link to="/body" className="text-accent">Log weight ›</Link>
        </p>
      </Card>
    );
  }
  const recent = series.filter((p) => p.date.getTime() >= now.getTime() - 8 * WEEK_MS);
  const last = recent.at(-1)!;
  const end = goal.status === 'on-track' ? goal.date : new Date(now.getTime() + 12 * WEEK_MS);
  const endKg = goal.status === 'on-track' ? goalKg : last.trend + ('kgPerWeek' in goal ? goal.kgPerWeek * 12 : 0);
  const data = [
    ...recent.map((p) => ({ t: p.date.getTime(), trend: Math.round(p.trend * 10) / 10 })),
    { t: last.date.getTime(), proj: Math.round(last.trend * 10) / 10 },
    { t: end.getTime(), proj: Math.round(endKg * 10) / 10 },
  ];
  const confidence = weighInsUsed >= 10 ? 'high' : weighInsUsed >= 6 ? 'medium' : 'low';

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <Eyebrow>Bodyweight to {goalKg} kg</Eyebrow>
          {goal.status === 'on-track' && (
            <>
              <p className="num mt-1 text-2xl font-semibold">{formatDate(goal.date)}</p>
              <p className="mt-0.5 text-xs text-soft">
                Expected date at <span className="num">{formatSigned(goal.kgPerWeek, 2, ' kg')}</span> / week · about {Math.round(goal.weeks)} weeks
              </p>
            </>
          )}
          {goal.status === 'reached' && <p className="mt-1 text-2xl font-semibold">Goal reached</p>}
          {goal.status === 'flat' && (
            <>
              <p className="mt-1 text-2xl font-semibold">Holding steady</p>
              <p className="mt-0.5 text-xs text-soft">Your trend is flat, so there's no date yet. {formatNumber(Math.abs(goal.remainingKg), 1)} kg to go.</p>
            </>
          )}
          {goal.status === 'away' && (
            <>
              <p className="mt-1 text-2xl font-semibold">Moving away</p>
              <p className="mt-0.5 text-xs text-soft">
                Trend is <span className="num">{formatSigned(goal.kgPerWeek, 2, ' kg')}</span> / week, away from your goal.
              </p>
            </>
          )}
        </div>
        <Badge tone={confidence === 'low' ? 'warn' : 'accent'}>{confidenceLabel(confidence)}</Badge>
      </div>
      <div className="mt-3 h-36" aria-label="Trend weight so far and projected path" role="img">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={CHART.margin}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} ticks={[data[0]!.t, end.getTime()]} tick={CHART.tick} tickFormatter={(t: number) => formatDate(new Date(t)).slice(0, 5)} />
            <YAxis domain={['dataMin - 0.5', 'dataMax + 0.5']} tick={CHART.tick} tickFormatter={(v: number) => v.toFixed(0)} />
            <ReferenceLine y={goalKg} stroke={CHART.muted} strokeDasharray="3 3" ifOverflow="extendDomain" />
            <Line dataKey="trend" stroke="#e9eeea" strokeWidth={2.5} dot={false} isAnimationActive={false} connectNulls />
            <Line dataKey="proj" stroke={CHART.accent} strokeWidth={2.5} strokeDasharray="6 5" dot={false} isAnimationActive={false} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {goal.status === 'on-track' && (
        <p className="num mt-2 text-xs text-muted">
          Range {formatDate(goal.earliest)} – {formatDate(goal.latest)}
        </p>
      )}
    </Card>
  );
}

function LiftRow({ id, name, trend }: { id: string; name: string; trend: LiftTrend }): ReactNode {
  const stalled = trend.kgPerWeek <= 0.05;
  return (
    <li className="border-b border-line last:border-b-0">
      <Link to={`/exercise/${id}`} className="grid min-h-14 grid-cols-[1fr_auto_auto] items-center gap-3 px-4 py-2 active:bg-surface-2">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{name}</span>
          <span className="num block text-xs text-muted">
            {stalled ? 'Flat' : `${formatSigned(trend.kgPerWeek, 2, ' kg')} / wk`} · {trend.confidence}
          </span>
        </span>
        <span className="num text-sm text-soft">{formatFixed(trend.current)}</span>
        <span className={`num w-14 text-right text-[15px] font-semibold ${stalled ? 'text-warn' : 'text-accent-soft'}`}>{formatFixed(trend.projected)}</span>
      </Link>
    </li>
  );
}
