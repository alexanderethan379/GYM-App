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
import { progress, sumMacros } from '../../domain/nutrition';
import { addDays, daysBetween, startOfDay } from '../../lib/dates';
import { dayKey, formatDate, formatNumber, formatSigned, formatThousands, formatWeekday } from '../../lib/format';
import { CHART } from '../../ui/chart';
import { Button, Disclosure, Eyebrow, Input, Label, Meter, PageHeader } from '../../ui/kit';
import { CoachCard } from '../coach/CoachCard';
import { useCoach, useMinute, type CoachState } from '../coach/useCoach';
import { useDayEntries, useMacroTargets } from '../nutrition/useNutrition';
import { useNextWorkout } from '../workouts/useNextWorkout';
import { useSessionTargets } from '../workouts/useSessionTargets';
import { changeTag } from '../../coach/rules/autoProgression';
import { useActiveDeload } from '../../app/hooks';

const isToday = (d: Date): boolean => startOfDay(d).getTime() === startOfDay(new Date()).getTime();

/**
 * Overview: the day at a glance. The workout leads; numbers sit in compact
 * tiles; coach notes and the check-in fold away until you want them.
 */
export function TodayPage(): ReactNode {
  const coach = useCoach();
  return (
    <div className="pb-dock">
      <PageHeader title="Overview" right={<span className="num text-xs text-muted">{formatWeekday(new Date(), true)} {formatDate(new Date())}</span>} />
      <div className="space-y-3 px-4">
        <Nudges />
        <WorkoutHero coach={coach} />
        <MacroTiles />
        <WeekStrip coach={coach} />
        <div className="grid grid-cols-2 gap-2">
          <WeightTile />
          <CardioTile coach={coach} />
        </div>
        <CoachNotes coach={coach} />
        <CheckInCard />
        <p className="px-1 text-xs text-muted">Guidance based on your data, not medical advice.</p>
      </div>
    </div>
  );
}

function WorkoutHero({ coach }: { coach: CoachState | undefined }): ReactNode {
  const navigate = useNavigate();
  const profile = useProfile();
  const { programme, nextDay, open } = useNextWorkout();
  const todayPlan = coach?.week.find((d) => isToday(d.date));
  const done = !open && (coach?.input.sessionsToday.length ?? 0) > 0;
  const rest = !open && !done && todayPlan?.focus === 'rest';

  async function start(): Promise<void> {
    const s = await startSession(programme, nextDay, profile?.activeBlockId);
    navigate(`/session/${s.id}`);
  }

  const sets = nextDay?.exercises.reduce((n, e) => n + e.sets, 0) ?? 0;
  const targets = useSessionTargets(!open && !done ? nextDay : undefined);
  const deload = useActiveDeload();
  const up = targets?.filter((t) => t.target?.kind === 'add-weight') ?? [];
  const shown = [...up, ...(targets?.filter((t) => t.target && t.target.kind !== 'add-weight') ?? [])].slice(0, 3);
  return (
    <section className="rounded-2xl border border-accent/25 bg-[#171c12] p-4" aria-label="Workout">
      <Eyebrow className="!text-accent-soft">{open ? 'In progress' : done ? 'Trained today' : rest ? 'Rest day · next up' : 'Next session'}</Eyebrow>
      <div className="mt-1 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-display text-2xl font-bold">{open?.dayName ?? (done ? todayPlan?.name : nextDay?.name) ?? 'Freestyle'}</p>
          {!open && !done && nextDay && (
            <p className="num text-xs text-soft">
              {nextDay.exercises.length} exercises · {sets} sets
            </p>
          )}
          {done && (
            <Link to="/train" className="text-sm text-accent">
              See session ›
            </Link>
          )}
        </div>
        {!done && (
          <Button variant={rest ? 'secondary' : 'primary'} className="shrink-0" onClick={() => (open ? navigate(`/session/${open.id}`) : void start())}>
            {open ? 'Resume' : rest ? 'Train anyway' : 'Start'}
          </Button>
        )}
      </div>
      {shown.length > 0 && (
        <div className="mt-3 border-t border-accent/15 pt-2.5">
          <p className="eyebrow flex justify-between">
            <span>{deload ? 'Deload targets' : up.length > 0 ? `${up.length} lift${up.length === 1 ? '' : 's'} ready for more weight` : 'Targets'}</span>
            <Link to="/glance" className="normal-case tracking-normal text-accent">
              All ›
            </Link>
          </p>
          <ul className="mt-1.5 space-y-1">
            {shown.map((t) => {
              const tag = t.target && changeTag(t.target);
              return (
                <li key={t.exerciseId} className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate">{t.name}</span>
                  <span className="num shrink-0 text-xs">
                    {t.target?.label}
                    {tag && <span className={`ml-1.5 ${t.target!.changeKg < 0 ? 'text-info' : 'text-accent'}`}>{tag}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function MacroTiles(): ReactNode {
  const today = new Date();
  const entries = useDayEntries(today);
  const targets = useMacroTargets(today);
  if (!entries || !targets) return <div className="h-[86px] animate-pulse rounded-2xl bg-surface" />;
  const totals = sumMacros(entries);
  const kcal = progress(totals.kcal, targets.kcal);
  const protein = progress(totals.protein, targets.protein);
  const carbs = progress(totals.carbs, targets.carbs);
  const tiles = [
    { label: kcal.over ? 'Kcal over' : 'Kcal left', value: formatThousands(Math.abs(Math.round(kcal.remaining))), unit: '', pct: kcal.pct, tone: kcal.over ? ('warn' as const) : ('accent' as const) },
    { label: 'Protein', value: formatNumber(totals.protein, 0), unit: ` /${formatNumber(targets.protein, 0)} g`, pct: protein.pct, tone: 'ink' as const },
    { label: 'Carbs', value: formatNumber(totals.carbs, 0), unit: ` /${formatNumber(targets.carbs, 0)} g`, pct: carbs.pct, tone: 'ink' as const },
  ];
  return (
    <Link to="/food" className="grid grid-cols-3 gap-2" aria-label={`${targets.dayType === 'training' ? 'Training day' : 'Rest day'} macros. Open food diary`}>
      {tiles.map((t) => (
        <div key={t.label} className="rounded-2xl border border-line bg-surface p-3 active:bg-surface-2">
          <p className="eyebrow">{t.label}</p>
          <p className="num mt-1 truncate text-lg font-semibold">
            {t.value}
            <span className="text-[11px] font-normal text-muted">{t.unit}</span>
          </p>
          <Meter value={t.pct} tone={t.tone} className="mt-2" />
        </div>
      ))}
    </Link>
  );
}

function WeekStrip({ coach }: { coach: CoachState | undefined }): ReactNode {
  if (!coach) return null;
  const training = coach.week.filter((d) => d.focus !== 'rest');
  const logged = coach.week.filter((d) => d.logged).length;
  return (
    <Link to="/train" className="block rounded-2xl border border-line bg-surface px-4 py-3 active:bg-surface-2" aria-label="This week's training">
      <div className="flex items-baseline justify-between">
        <span className="eyebrow">This week</span>
        <span className="num text-xs text-muted">
          {logged} of {training.length} sessions
        </span>
      </div>
      <ol className="mt-2 grid grid-cols-7 gap-1.5 text-center">
        {coach.week.map((d) => {
          const today = isToday(d.date);
          const words = d.name.split(/\s+/);
          const short = d.focus === 'rest' ? 'Rest' : words.length === 1 ? d.name.slice(0, 4) : words.map((w) => w[0]).join('').slice(0, 3);
          const cls = d.logged
            ? 'bg-accent text-accent-ink font-semibold'
            : today
              ? 'border border-dashed border-accent text-accent-soft font-semibold'
              : d.focus === 'rest'
                ? 'bg-surface-2 text-muted'
                : 'bg-surface-2 text-soft';
          return (
            <li key={d.date.toISOString()}>
              <span className={`block text-[11px] ${today ? 'font-bold text-ink' : 'text-muted'}`}>{formatWeekday(d.date, true).slice(0, 1)}</span>
              <span className={`mt-1 block h-7 truncate rounded-lg text-[11px] leading-7 ${cls}`} title={d.name}>
                {short}
              </span>
            </li>
          );
        })}
      </ol>
    </Link>
  );
}

function WeightTile(): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  const weighIns = useLiveQuery(async () => (await db.weighIns.orderBy('at').toArray()).filter(alive), []);
  const series = weighIns ? trendSeries(weighIns, config.body.trendWindowDays) : [];
  const rate = weighIns ? weeklyRate(weighIns, config.body.trendWindowDays) : undefined;
  const latest = series.at(-1);
  return (
    <Link to="/progression" className="block rounded-2xl border border-line bg-surface p-3.5 active:bg-surface-2">
      <p className="eyebrow">Trend weight</p>
      <p className="num mt-1 text-xl font-semibold">
        {latest ? formatNumber(latest.trend, 1) : '–'}
        <span className="text-xs font-normal text-muted"> kg</span>
      </p>
      <p className="num text-xs text-accent-soft">{rate ? `${formatSigned(rate.kgPerWeek, 2, ' kg')} / wk` : 'Log a weigh-in'}</p>
      {profile && latest && <p className="num text-[11px] text-muted">{formatNumber(Math.abs(profile.goalWeightKg - latest.trend), 1)} kg to {profile.goalWeightKg}</p>}
      {series.length > 2 && (
        <div className="mt-1 h-9" aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series.slice(-21)}>
              <YAxis hide domain={['dataMin - 0.2', 'dataMax + 0.2']} />
              <Line type="monotone" dataKey="trend" stroke={CHART.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Link>
  );
}

function CardioTile({ coach }: { coach: CoachState | undefined }): ReactNode {
  const config = useCoachConfig();
  if (!coach) return <div className="animate-pulse rounded-2xl bg-surface" />;
  const t = cardioTotals(coach.input.cardio);
  const c = config.cardio;
  const { plan } = planCardio({ now: coach.input.now, logged: coach.input.cardio, week: coach.input.week }, config);
  const next = plan[0];
  return (
    <Link to="/cardio" className="flex flex-col rounded-2xl border border-line bg-surface p-3.5 active:bg-surface-2">
      <p className="eyebrow">Cardio</p>
      <p className="num mt-1 text-xl font-semibold">
        {t.sessions}
        <span className="text-xs font-normal text-muted"> / {c.weeklySessions} sessions</span>
      </p>
      <p className="num text-xs text-muted">
        {t.minutes} of {c.weeklyMinutes} min
      </p>
      {next && (
        <p className="mt-1 text-[11px] text-soft">
          Next: {isToday(next.date) ? 'today' : formatWeekday(next.date, true)}, {next.minutes} min
        </p>
      )}
      <Meter value={c.weeklyMinutes > 0 ? t.minutes / c.weeklyMinutes : 0} tone="info" className="mt-auto" />
    </Link>
  );
}

function CoachNotes({ coach }: { coach: CoachState | undefined }): ReactNode {
  if (!coach) return null;
  const next = coach.result.next;
  const rest = coach.result.recommendations.filter((r) => r.id !== next?.id);
  const feed = coachFeed({ ...coach.result, recommendations: rest });
  const more = rest.slice(feed.length);
  const count = (next ? 1 : 0) + rest.length;
  const urgent = coach.result.recommendations.some((r) => r.priority <= 2);
  return (
    <Disclosure
      title={count === 0 ? 'Coach' : `${count} coach note${count === 1 ? '' : 's'}`}
      summary={next?.nextAction ?? (count === 0 ? 'Nothing to flag' : undefined)}
      {...(count > 0 && { dot: urgent ? ('warn' as const) : ('accent' as const) })}
    >
      <div className="space-y-2">
        {next && <CoachCard rec={next} />}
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
        <p className="text-xs text-muted">
          Tap “Because…” to see why. <Link to="/review" className="text-accent">Weekly review ›</Link>
        </p>
      </div>
    </Disclosure>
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
  const done = [data.today?.sleepHours !== undefined, data.yesterday?.steps !== undefined, energy !== undefined, data.today?.waterL !== undefined, creatine].filter(Boolean).length;
  return (
    <Disclosure title="Daily check-in" summary={<span className="num">{done} of 5 done</span>} {...(done < 5 && { dot: 'info' as const })}>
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
    </Disclosure>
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
