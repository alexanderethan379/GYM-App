import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCoachConfig, useProfile } from '../../app/hooks';
import { reviewWeekFor, type WeeklyReview } from '../../coach/review';
import { generateReview, markReviewSeen } from '../../db/reviewRepo';
import { MUSCLE_LABELS } from '../../domain/muscles';
import { addDays, parseDayKey, startOfWeek } from '../../lib/dates';
import { dayKey, formatDate, formatNumber, formatSigned, formatThousands } from '../../lib/format';
import { Badge, Card, PageHeader } from '../../ui/kit';
import { CoachCard } from '../coach/CoachCard';

const STATUS: Record<WeeklyReview['weight']['status'], { text: string; tone: 'accent' | 'warn' | 'muted' }> = {
  'on-target': { text: 'On target', tone: 'accent' },
  below: { text: 'Below target', tone: 'warn' },
  above: { text: 'Above target', tone: 'warn' },
  unknown: { text: 'Not enough weigh-ins', tone: 'muted' },
};

export function ReviewPage(): ReactNode {
  const { week } = useParams();
  const navigate = useNavigate();
  const config = useCoachConfig();
  const profile = useProfile();
  const now = new Date();
  const defaultWeek = reviewWeekFor(now, config);
  const weekStart = startOfWeek(parseDayKey(week) ?? defaultWeek);
  const key = dayKey(weekStart);
  const thisWeek = startOfWeek(now);

  const [data, setData] = useState<{ key: string; review: WeeklyReview } | undefined>();
  const hasProfile = !!profile;
  // Generating saves finished weeks, so it runs as an effect rather than a live (read-only) query.
  // It re-runs when the calorie target changes (Apply), so open weeks stay current.
  useEffect(() => {
    if (!hasProfile) return;
    let cancelled = false;
    void generateReview(parseDayKey(key)!, new Date(), config).then(({ review, record }) => {
      if (cancelled) return;
      setData({ key, review });
      if (record && !record.seenAt) void markReviewSeen(key);
    });
    return () => {
      cancelled = true;
    };
  }, [key, config, hasProfile, profile?.calorieTargetKcal, profile?.calorieTargetSetAt]);

  const go = (d: Date): void => {
    void navigate(`/review/${dayKey(d)}`, { replace: true });
  };
  const canNext = addDays(weekStart, 7) <= thisWeek;

  return (
    <div className="pb-24">
      <PageHeader title="Weekly review" />
      <div className="space-y-4 px-4">
        <div className="flex items-center justify-between">
          <button type="button" className="min-h-12 min-w-12 rounded-xl text-2xl text-accent active:bg-surface-2" aria-label="Previous week" onClick={() => go(addDays(weekStart, -7))}>
            ‹
          </button>
          <p className="text-center font-semibold">
            {formatDate(weekStart).slice(0, 5)} – {formatDate(addDays(weekStart, 6))}
            {key === dayKey(thisWeek) && <span className="block text-xs font-normal text-muted">This week</span>}
          </p>
          <button
            type="button"
            className="min-h-12 min-w-12 rounded-xl text-2xl text-accent active:bg-surface-2 disabled:opacity-30"
            aria-label="Next week"
            disabled={!canNext}
            onClick={() => go(addDays(weekStart, 7))}
          >
            ›
          </button>
        </div>
        {data && data.key === key ? <ReviewBody review={data.review} /> : <Card className="h-40 animate-pulse">{null}</Card>}
        <Link to="/progress" className="flex min-h-14 items-center justify-between rounded-2xl border border-line bg-surface px-4 font-semibold active:bg-surface-2">
          Progress charts <span className="text-accent">›</span>
        </Link>
        <p className="text-xs text-muted">Guidance based on your data, not medical advice.</p>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }): ReactNode {
  return (
    <Card className="p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-xl font-bold">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </Card>
  );
}

function ReviewBody({ review: r }: { review: WeeklyReview }): ReactNode {
  const status = STATUS[r.weight.status];
  const priority = r.volume.rows.filter((x) => x.priority || x.sets > 0 || x.target.min > 0);
  return (
    <>
      <section className="rounded-2xl border-2 border-accent/60 bg-accent/10 p-4" aria-label="Summary">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold tracking-wide text-accent uppercase">{r.complete ? 'Week summary' : 'Week so far'}</p>
          {r.confidence === 'low' && <Badge tone="warn">Low confidence</Badge>}
        </div>
        <p className="mt-1 text-xl leading-tight font-bold">{r.summary}</p>
        {!r.complete && <p className="mt-1 text-sm text-muted">The full review is generated on Sunday.</p>}
      </section>

      <div className="grid grid-cols-2 gap-2">
        <Stat label="Sessions" value={`${r.sessions.done}/${r.sessions.planned}`} sub={r.sessions.names.join(', ') || 'None logged'} />
        <Stat label="PRs" value={String(r.prs.length)} sub={r.prs.length ? 'See below' : 'None this week'} />
        <Stat
          label="Average intake"
          value={r.intake.avgKcal !== undefined ? `${formatThousands(r.intake.avgKcal)} kcal` : '–'}
          sub={`Target ${formatThousands(r.intake.targetKcal)} · ${r.intake.loggedDays}/${r.intake.daysInRange} days logged`}
        />
        <Stat
          label="Average protein"
          value={r.intake.avgProtein !== undefined ? `${r.intake.avgProtein} g` : '–'}
          sub={`Target ${r.intake.targetProtein} g`}
        />
        <Card className="col-span-2 p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted">Trend weight</p>
            <Badge tone={status.tone}>{status.text}</Badge>
          </div>
          <p className="text-xl font-bold">
            {r.weight.changeKg !== undefined ? formatSigned(r.weight.changeKg, 2, ' kg') : '–'}
            <span className="ml-2 text-sm font-normal text-muted">target {formatSigned(r.weight.targetKg, 2, ' kg')}/week</span>
          </p>
          <p className="text-xs text-muted">
            {r.weight.startTrend !== undefined && r.weight.endTrend !== undefined
              ? `${formatNumber(r.weight.startTrend, 2)} → ${formatNumber(r.weight.endTrend, 2)} kg (7-day average), ${r.weight.weighIns} weigh-ins`
              : `${r.weight.weighIns} weigh-ins this week`}
          </p>
        </Card>
        <Stat
          label="Cardio"
          value={`${r.cardio.minutes}/${r.cardio.targetMinutes} min`}
          sub={`${r.cardio.sessions}/${r.cardio.targetSessions} sessions · ${r.cardio.zone2Minutes} min Zone 2`}
        />
        <Stat
          label="Check-ins"
          value={r.checkIns.avgSleep !== undefined ? `${formatNumber(r.checkIns.avgSleep, 1)} h sleep` : '–'}
          sub={[
            r.checkIns.avgSteps !== undefined ? `${formatThousands(r.checkIns.avgSteps)} steps` : '',
            r.checkIns.avgEnergy !== undefined ? `energy ${formatNumber(r.checkIns.avgEnergy, 1)}/5` : '',
            `creatine ${r.checkIns.creatineDays}/7`,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Next week's calories</h2>
        {r.calories.recommendation ? (
          <CoachCard rec={{ ...r.calories.recommendation, message: r.calories.text }} />
        ) : (
          <Card className="text-sm">{r.calories.text}</Card>
        )}
      </section>

      {r.notes.length > 0 && (
        <Card>
          <h2 className="mb-1 font-semibold">Worth fixing</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {r.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Card>
      )}

      {r.prs.length > 0 && (
        <Card>
          <h2 className="mb-1 font-semibold">PRs</h2>
          <ul className="space-y-1 text-sm">
            {r.prs.map((p) => (
              <li key={p.exercise} className="flex justify-between gap-2">
                <span>{p.detail}</span>
                <span className="shrink-0 text-muted">{formatDate(p.at).slice(0, 5)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="mb-2 font-semibold">Hard sets per muscle</h2>
        <ul className="space-y-1.5 text-sm">
          {priority.map((row) => {
            const tone = row.status === 'in-range' ? 'bg-accent' : row.status === 'below' ? 'bg-warn' : 'bg-sky-400';
            const max = Math.max(22, row.sets);
            return (
              <li key={row.muscle}>
                <div className="flex justify-between">
                  <span className={row.priority ? 'font-semibold' : ''}>
                    {MUSCLE_LABELS[row.muscle]}
                    {row.priority && <span className="ml-1 text-xs text-accent">priority</span>}
                  </span>
                  <span className="text-muted">
                    <strong className="text-white">{formatNumber(row.sets, 1)}</strong> / {row.target.min}–{row.target.max}
                  </span>
                </div>
                <div className="relative mt-0.5 h-2 overflow-hidden rounded-full bg-surface-2">
                  <div className="absolute inset-y-0 bg-white/10" style={{ left: `${(row.target.min / max) * 100}%`, width: `${((row.target.max - row.target.min) / max) * 100}%` }} />
                  <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, (row.sets / max) * 100)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-muted">
          Upper {formatNumber(r.volume.upper, 1)} · lower {formatNumber(r.volume.lower, 1)} · core {formatNumber(r.volume.core, 1)} sets. Shaded band = target.
        </p>
      </Card>
    </>
  );
}
