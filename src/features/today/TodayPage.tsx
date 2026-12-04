import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts';
import { useCoachConfig, useProfile } from '../../app/hooks';
import { coachFeed } from '../../coach/engine';
import { reviewWeekFor } from '../../coach/review';
import { nudgeRules } from '../../coach/rules/nudges';
import { getReview } from '../../db/reviewRepo';
import { planCardio } from '../../coach/rules/cardio';
import { getCheckIn, saveCheckIn } from '../../db/cardioRepo';
import { db } from '../../db/db';
import { alive, startSession } from '../../db/repo';
import { trendSeries, weeklyRate } from '../../domain/bodyweight';
import { cardioTotals } from '../../domain/cardio';
import { sumMacros } from '../../domain/nutrition';
import { addDays, daysBetween, startOfDay } from '../../lib/dates';
import { dayKey, formatDate, formatNumber, formatSigned, formatWeekday } from '../../lib/format';
import { Button, Card, Input, Label, PageHeader } from '../../ui/kit';
import { CoachCard } from '../coach/CoachCard';
import { useCoach, useMinute, type CoachState } from '../coach/useCoach';
import { MacroBars } from '../nutrition/MacroBars';
import { useDayEntries, useMacroTargets } from '../nutrition/useNutrition';
import { useNextWorkout } from '../workouts/useNextWorkout';

export function TodayPage(): ReactNode {
  const coach = useCoach();
  // The next action is shown on its own card, so the feed starts with the rest.
  const rest = coach ? coach.result.recommendations.filter((r) => r.id !== coach.result.next?.id) : [];
  const feed = coach ? coachFeed({ ...coach.result, recommendations: rest }) : [];
  const more = rest.slice(feed.length);
  return (
    <div className="pb-24">
      <PageHeader title="Today" right={<span className="text-sm text-muted">{formatDate(new Date())}</span>} />
      <div className="space-y-4 px-4">
        <NextActionCard coach={coach} />
        <Nudges />
        <WorkoutCard coach={coach} />
        <TodayMacros />
        <CardioCard coach={coach} />
        <WeightCard />
        <ShortcutRow />
        <CheckInCard />
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Coach</h2>
          {coach && feed.length === 0 && <p className="text-sm text-muted">Nothing else to flag right now.</p>}
          {feed.map((r) => (
            <CoachCard key={r.id} rec={r} />
          ))}
          {more.length > 0 && (
            <details className="text-sm">
              <summary className="min-h-11 cursor-pointer py-2 text-accent">{more.length} more</summary>
              <div className="space-y-2">
                {more.map((r) => (
                  <CoachCard key={r.id} rec={r} />
                ))}
              </div>
            </details>
          )}
          <p className="text-xs text-muted">Guidance based on your data, not medical advice. Tap “Because…” to see why.</p>
        </section>
      </div>
    </div>
  );
}

function NextActionCard({ coach }: { coach: CoachState | undefined }): ReactNode {
  if (!coach) return <Card className="h-28 animate-pulse">{null}</Card>;
  const next = coach.result.next;
  const today = coach.week.find((d) => startOfDay(d.date).getTime() === startOfDay(new Date()).getTime());
  const fallback = coach.input.sessionsToday.length > 0 ? 'Session done. Recover well.' : today?.focus === 'rest' ? 'Rest day' : 'Nothing urgent';
  return (
    <section className="rounded-2xl border-2 border-accent/60 bg-accent/10 p-4" aria-label="Next action">
      <p className="text-xs font-semibold tracking-wide text-accent uppercase">Next action</p>
      <p className="mt-1 text-2xl leading-tight font-bold">{next?.nextAction ?? fallback}</p>
      {next && (
        <div className="mt-2">
          <CoachCard rec={next} />
        </div>
      )}
    </section>
  );
}

function WorkoutCard({ coach }: { coach: CoachState | undefined }): ReactNode {
  const navigate = useNavigate();
  const profile = useProfile();
  const { programme, nextDay, open } = useNextWorkout();
  const todayPlan = coach?.week.find((d) => startOfDay(d.date).getTime() === startOfDay(new Date()).getTime());
  const done = !open && (coach?.input.sessionsToday.length ?? 0) > 0;
  const rest = !open && !done && todayPlan?.focus === 'rest';

  async function start(): Promise<void> {
    const s = await startSession(programme, nextDay, profile?.activeBlockId);
    navigate(`/session/${s.id}`);
  }

  return (
    <Card>
      <p className="text-sm text-muted">{open ? 'Workout in progress' : done ? 'Trained today' : rest ? 'Planned rest day' : "Today's workout"}</p>
      <p className="text-2xl font-bold">{open?.dayName ?? (done ? todayPlan?.name : nextDay?.name) ?? 'Freestyle'}</p>
      {!open && !done && nextDay && (
        <p className="mt-1 text-sm text-muted">
          {rest ? `Next up: ${nextDay.name}. ` : ''}
          {nextDay.exercises.length} exercises · {nextDay.exercises.reduce((n, e) => n + e.sets, 0)} working sets
        </p>
      )}
      {!done && (
        <Button variant={rest ? 'secondary' : 'primary'} className="mt-3 w-full text-lg" onClick={() => (open ? navigate(`/session/${open.id}`) : void start())}>
          {open ? 'Resume' : rest ? `Train ${nextDay?.name ?? ''} anyway` : `Start ${nextDay?.name ?? 'workout'}`}
        </Button>
      )}
      {done && (
        <Link to="/train" className="mt-2 block text-sm text-accent">
          See session ›
        </Link>
      )}
    </Card>
  );
}

function TodayMacros(): ReactNode {
  const today = new Date();
  const entries = useDayEntries(today);
  const targets = useMacroTargets(today);
  if (!entries || !targets) return null;
  const totals = sumMacros(entries);
  return (
    <Link to="/food" className="block">
      <Card>
        <div className="mb-2 flex items-baseline justify-between">
          <p className="text-sm text-muted">{targets.dayType === 'training' ? 'Training day' : 'Rest day'} macros</p>
          <p className="text-sm text-accent">{entries.length === 0 ? 'Log food ›' : `${entries.length} entries ›`}</p>
        </div>
        <MacroBars totals={totals} targets={targets} compact />
      </Card>
    </Link>
  );
}

function CardioCard({ coach }: { coach: CoachState | undefined }): ReactNode {
  const config = useCoachConfig();
  if (!coach) return null;
  const t = cardioTotals(coach.input.cardio);
  const c = config.cardio;
  const { plan } = planCardio({ now: coach.input.now, logged: coach.input.cardio, week: coach.input.week }, config);
  const nextPlanned = plan[0];
  const pct = c.weeklyMinutes > 0 ? Math.min(1, t.minutes / c.weeklyMinutes) : 0;
  const isToday = nextPlanned && startOfDay(nextPlanned.date).getTime() === startOfDay(coach.input.now).getTime();
  return (
    <Link to="/cardio" className="block">
      <Card>
        <div className="flex items-baseline justify-between">
          <p className="text-sm text-muted">Cardio this week</p>
          <p className="text-sm text-accent">Log ›</p>
        </div>
        <p className="text-xl font-bold">
          {t.sessions}/{c.weeklySessions} sessions · {t.minutes}/{c.weeklyMinutes} min
        </p>
        <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2">
          <div className={`h-full rounded-full ${pct >= 1 ? 'bg-accent' : 'bg-sky-400'}`} style={{ width: `${pct * 100}%` }} />
        </div>
        {nextPlanned && (
          <p className="mt-2 text-sm text-muted">
            Next: {isToday ? 'today' : formatWeekday(nextPlanned.date)}, {nextPlanned.minutes} min {nextPlanned.type} {nextPlanned.slot}
          </p>
        )}
      </Card>
    </Link>
  );
}

function WeightCard(): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  const weighIns = useLiveQuery(async () => (await db.weighIns.orderBy('at').toArray()).filter(alive), []);
  const series = weighIns ? trendSeries(weighIns, config.body.trendWindowDays) : [];
  const rate = weighIns ? weeklyRate(weighIns, config.body.trendWindowDays) : undefined;
  const latest = series.at(-1);
  return (
    <Link to="/body" className="block">
      <Card>
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm text-muted">Trend weight</p>
            <p className="text-2xl font-bold">{latest ? `${formatNumber(latest.trend, 1)} kg` : 'Log a weigh-in'}</p>
            {rate && <p className="text-sm text-muted">{formatSigned(rate.kgPerWeek, 2, ' kg')} / week</p>}
            {profile && latest && (
              <p className="text-xs text-muted">
                {formatNumber(profile.goalWeightKg - latest.trend, 1)} kg to {profile.goalWeightKg} kg
              </p>
            )}
          </div>
          {series.length > 2 && (
            <div className="h-16 w-32" aria-hidden>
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
  );
}

/**
 * Daily check-in (SPEC extras): last night's sleep, energy 1–5, water and
 * creatine for today, plus yesterday's steps (a full day's count).
 */
function CheckInCard(): ReactNode {
  const profile = useProfile();
  const todayKey = dayKey(new Date());
  const yesterdayKey = dayKey(addDays(new Date(), -1));
  const data = useLiveQuery(async () => ({ today: await getCheckIn(todayKey), yesterday: await getCheckIn(yesterdayKey) }), [todayKey, yesterdayKey]);
  const [sleep, setSleep] = useState('');
  const [steps, setSteps] = useState('');
  const [water, setWater] = useState('');
  useEffect(() => {
    if (!data) return;
    setSleep(data.today?.sleepHours !== undefined ? String(data.today.sleepHours) : '');
    setWater(data.today?.waterL !== undefined ? String(data.today.waterL) : '');
    setSteps(data.yesterday?.steps !== undefined ? String(data.yesterday.steps) : '');
  }, [data]);
  if (!data) return null;
  const num = (s: string): number | undefined => {
    const n = Number(s.replace(',', '.'));
    return s.trim() && Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  const energy = data.today?.energy;
  const creatine = data.today?.creatine ?? false;
  return (
    <Card>
      <p className="mb-2 text-sm text-muted">Daily check-in</p>
      <div className="grid grid-cols-2 gap-2">
        <label>
          <Label>Sleep last night (h)</Label>
          <Input inputMode="decimal" placeholder="e.g. 7.5" value={sleep} onChange={(e) => setSleep(e.target.value)} onBlur={() => void saveCheckIn(todayKey, { sleepHours: num(sleep) })} />
        </label>
        <label>
          <Label>Steps yesterday</Label>
          <Input
            inputMode="numeric"
            placeholder={profile ? `target ${profile.dailyStepTarget.toLocaleString('en-GB')}` : ''}
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
            onBlur={() => {
              const n = num(steps);
              void saveCheckIn(yesterdayKey, { steps: n === undefined ? undefined : Math.round(n) });
            }}
          />
        </label>
      </div>
      <div className="mt-3">
        <Label>Energy today</Label>
        <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label="Energy 1 to 5">
          {([1, 2, 3, 4, 5] as const).map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={energy === n}
              className={`min-h-12 rounded-xl border text-lg font-semibold ${energy === n ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted'}`}
              onClick={() => void saveCheckIn(todayKey, { energy: energy === n ? undefined : n })}
            >
              {n}
            </button>
          ))}
        </div>
        <p className="mt-1 flex justify-between text-xs text-muted">
          <span>1 = drained</span>
          <span>5 = great</span>
        </p>
      </div>
      <div className="mt-2 grid grid-cols-2 items-end gap-2">
        <label>
          <Label>Water today (L)</Label>
          <Input inputMode="decimal" placeholder="e.g. 3" value={water} onChange={(e) => setWater(e.target.value)} onBlur={() => void saveCheckIn(todayKey, { waterL: num(water) })} />
        </label>
        <button
          type="button"
          aria-pressed={creatine}
          className={`min-h-12 rounded-xl border font-semibold ${creatine ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted'}`}
          onClick={() => void saveCheckIn(todayKey, { creatine: !creatine })}
        >
          {creatine ? '✓ Creatine taken' : 'Creatine'}
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">Sleep feeds the fatigue check; steps are compared with your daily target; the weekly review averages all of it.</p>
    </Card>
  );
}

/** In-app reminders: weigh-in, check-in and the Sunday review, each gone once done. */
function Nudges(): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  const minute = useMinute();
  const data = useLiveQuery(async () => {
    const now = new Date(minute * 60_000);
    const today = startOfDay(now);
    const weighIns = await db.weighIns.where('at').aboveOrEqual(today.toISOString()).toArray();
    const checkIn = await getCheckIn(dayKey(now));
    const week = reviewWeekFor(now, config);
    const record = await getReview(dayKey(week));
    return { now, weighedInToday: weighIns.some(alive), checkIn, week, record };
  }, [minute, config]);
  if (!profile || !data) return null;
  const sunday = addDays(data.week, 6);
  const reviewFresh = daysBetween(sunday, data.now) <= 1;
  const recs = nudgeRules(
    {
      now: data.now,
      wakeTime: profile.wakeTime,
      weighedInToday: data.weighedInToday,
      ...(data.checkIn && { checkIn: data.checkIn }),
      reviewUnseen: reviewFresh && !data.record?.seenAt,
      ...(data.record && { reviewSummary: data.record.summary }),
    },
    config,
  );
  if (recs.length === 0) return null;
  return (
    <section className="space-y-2" aria-label="Reminders">
      {recs.map((r) => (
        <CoachCard key={r.id} rec={r} />
      ))}
    </section>
  );
}

function ShortcutRow(): ReactNode {
  return (
    <nav className="grid grid-cols-3 gap-2" aria-label="Shortcuts">
      {[
        ['/review', 'Weekly review'],
        ['/progress', 'Charts'],
        ['/body/measurements', 'Measure'],
      ].map(([to, label]) => (
        <Link key={to} to={to!} className="flex min-h-12 items-center justify-center rounded-xl border border-line bg-surface text-sm font-medium active:bg-surface-2">
          {label}
        </Link>
      ))}
    </nav>
  );
}
