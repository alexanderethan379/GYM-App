import { useLiveQuery } from 'dexie-react-hooks';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useActiveProgramme, useCoachConfig, useExercises, useProfile } from '../../app/hooks';
import { progressionRule } from '../../coach/rules/progression';
import { stallRule } from '../../coach/rules/stall';
import { exerciseHistory, latestBodyweight } from '../../db/repo';
import { MUSCLE_LABELS } from '../../domain/muscles';
import { summariseHistory, type PrKind } from '../../domain/strength';
import { formatNumber, formatShortDay } from '../../lib/format';
import { Badge, Card, Empty, PageHeader } from '../../ui/kit';
import { RecommendationCard } from '../../ui/RecommendationCard';
import { setsText, setText } from './format';

const PR_LABEL: Record<PrKind, string> = { e1rm: 'e1RM PR', weight: 'Weight PR', volume: 'Volume PR' };

export function ExercisePage(): ReactNode {
  const { id = '' } = useParams();
  const exercises = useExercises();
  const profile = useProfile();
  const programme = useActiveProgramme();
  const config = useCoachConfig();
  const data = useLiveQuery(async () => ({ history: await exerciseHistory(id), bw: await latestBodyweight() }), [id]);

  const exercise = exercises?.get(id);
  if (!exercise || !data || !profile) return <Empty>Loading…</Empty>;

  const slot = programme?.days.flatMap((d) => d.exercises).find((e) => e.exerciseId === id);
  const repMin = slot?.repMin ?? 5;
  const repMax = slot?.repMax ?? 9;
  const summaries = summariseHistory(data.history, data.bw);
  const best = summaries.reduce((m, s) => Math.max(m, s.e1rm), 0);
  const recs = [
    stallRule({ exerciseId: id, exerciseName: exercise.name, repMin, repMax, history: data.history, ...(data.bw && { bodyweightKg: data.bw }) }, config),
    progressionRule({
      exerciseId: id,
      exerciseName: exercise.name,
      repMin,
      repMax,
      plannedSets: slot?.sets ?? 2,
      incrementKg: profile.incrementKg[exercise.equipment],
      last: data.history.at(-1),
    }),
  ].filter((r) => r !== null);
  const chart = summaries.map((s) => ({ day: formatShortDay(s.at), e1rm: Math.round(s.e1rm * 10) / 10 }));

  return (
    <div className="pb-24">
      <PageHeader title={exercise.name} />
      <div className="space-y-4 px-4">
        <p className="text-sm text-muted">
          {[...exercise.primaryMuscles.map((m) => MUSCLE_LABELS[m]), ...exercise.secondaryMuscles.map((m) => `${MUSCLE_LABELS[m]} (secondary)`)].join(' · ')}
        </p>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Best e1RM" value={best ? `${formatNumber(best)} kg` : '–'} />
          <Stat label="Sessions" value={String(summaries.length)} />
          <Stat label="Range" value={`${repMin}–${repMax}`} />
        </div>
        {recs.map((r) => (
          <RecommendationCard key={r.id} rec={r} />
        ))}
        {chart.length > 1 && (
          <Card>
            <p className="mb-2 text-sm text-muted">Estimated 1RM (Epley), kg</p>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart} margin={{ left: -20, right: 8, top: 4, bottom: 0 }}>
                  <CartesianGrid stroke="#263142" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: '#8b98aa', fontSize: 11 }} interval="preserveStartEnd" />
                  <YAxis domain={['auto', 'auto']} tick={{ fill: '#8b98aa', fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: '#1a2230', border: '1px solid #263142', borderRadius: 8 }} />
                  <Line type="monotone" dataKey="e1rm" stroke="#34d399" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}
        <section>
          <h2 className="mb-2 text-lg font-semibold">History</h2>
          {summaries.length === 0 && <Empty>Not logged yet.</Empty>}
          <ul className="space-y-2">
            {[...summaries].reverse().map((s) => {
              const sets = data.history.find((h) => h.sessionId === s.sessionId)?.sets.filter((x) => !x.isWarmup) ?? [];
              return (
                <li key={s.sessionId} className="rounded-xl border border-line bg-surface p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{formatShortDay(s.at)}</span>
                    <span className="flex gap-1">
                      {s.prs.map((p) => (
                        <Badge key={p}>{PR_LABEL[p]}</Badge>
                      ))}
                    </span>
                  </div>
                  <p className="text-sm">{setsText(sets)}</p>
                  <p className="text-xs text-muted">
                    Top set {s.topSet ? setText(s.topSet) : '–'} · e1RM {formatNumber(s.e1rm)} kg · volume {formatNumber(s.volume, 0)} kg
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <div className="rounded-xl border border-line bg-surface p-2">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );
}

export function ExercisesPage(): ReactNode {
  const exercises = useExercises();
  const stats = useLiveQuery(async () => {
    if (!exercises) return undefined;
    const out = new Map<string, { sessions: number; best: number; lastPr: boolean }>();
    for (const ex of exercises.values()) {
      const s = summariseHistory(await exerciseHistory(ex.id));
      if (s.length) out.set(ex.id, { sessions: s.length, best: Math.max(...s.map((x) => x.e1rm)), lastPr: (s.at(-1)?.prs.length ?? 0) > 0 });
    }
    return out;
  }, [exercises]);
  if (!exercises) return <Empty>Loading…</Empty>;
  const list = [...exercises.values()].sort((a, b) => (stats?.get(b.id)?.sessions ?? 0) - (stats?.get(a.id)?.sessions ?? 0) || a.name.localeCompare(b.name));
  return (
    <div className="pb-24">
      <PageHeader title="Exercises" />
      <ul className="space-y-2 px-4">
        {list.map((ex) => {
          const st = stats?.get(ex.id);
          return (
            <li key={ex.id}>
              <Link to={`/exercise/${ex.id}`} className="flex min-h-14 items-center justify-between rounded-xl border border-line bg-surface px-4 active:bg-surface-2">
                <span className="font-medium">{ex.name}</span>
                <span className="flex items-center gap-2 text-sm text-muted">
                  {st?.lastPr && <Badge>PR</Badge>}
                  {st ? `e1RM ${formatNumber(st.best)} kg` : 'not logged'}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
