import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useActiveDeload, useProfile } from '../../app/hooks';
import { changeTag } from '../../coach/rules/autoProgression';
import { startSession } from '../../db/repo';
import { todayTodos } from '../../domain/glance';
import { progress, sumMacros } from '../../domain/nutrition';
import { formatDate, formatNumber, formatThousands, formatTime, formatWeekday } from '../../lib/format';
import { Button, Eyebrow, Meter, PageHeader } from '../../ui/kit';
import { useCoach } from '../coach/useCoach';
import { useDayEntries, useMacroTargets } from '../nutrition/useNutrition';
import { useNextWorkout } from '../workouts/useNextWorkout';
import { useSessionTargets } from '../workouts/useSessionTargets';
import { useTodayStatus } from './useTodayStatus';

/**
 * Glance: the closest a web app gets to a home screen widget. Big numbers for
 * what's left today, the next session with its targets, and the day's to-dos.
 * Reachable from the app icon's shortcuts (Android) or as its own home screen icon.
 */
export function GlancePage(): ReactNode {
  const now = new Date();
  return (
    <div className="pb-dock">
      <PageHeader title="Glance" right={<span className="num text-xs text-muted">{formatWeekday(now, true)} {formatDate(now).slice(0, 5)} · {formatTime(now)}</span>} />
      <div className="space-y-3 px-4">
        <MacrosLeft />
        <NextSession />
        <Todos />
        <p className="px-1 text-xs text-muted">
          Tip: add this page to your home screen for a one-tap check. On Android, long-press the Lean 80 icon for shortcuts. <Link to="/settings" className="text-accent">Badge setting ›</Link>
        </p>
      </div>
    </div>
  );
}

function MacrosLeft(): ReactNode {
  const today = new Date();
  const entries = useDayEntries(today);
  const targets = useMacroTargets(today);
  if (!entries || !targets) return <div className="h-48 animate-pulse rounded-2xl bg-surface" />;
  const t = sumMacros(entries);
  const kcal = progress(t.kcal, targets.kcal);
  const rows = [
    { label: 'Protein', left: targets.protein - t.protein, pct: progress(t.protein, targets.protein).pct },
    { label: 'Carbs', left: targets.carbs - t.carbs, pct: progress(t.carbs, targets.carbs).pct },
    { label: 'Fat', left: targets.fat - t.fat, pct: progress(t.fat, targets.fat).pct },
  ];
  return (
    <Link to="/food" className="block rounded-2xl border border-line bg-surface p-4 active:bg-surface-2" aria-label="Macros left today. Open food diary">
      <Eyebrow>{kcal.over ? 'Kcal over' : 'Kcal left'} · {targets.dayType === 'training' ? 'training day' : 'rest day'}</Eyebrow>
      <p className={`num mt-1 text-6xl leading-none font-bold tracking-tight ${kcal.over ? 'text-warn' : 'text-accent'}`}>{formatThousands(Math.abs(Math.round(kcal.remaining)))}</p>
      <p className="num mt-1 text-xs text-muted">
        {formatThousands(Math.round(t.kcal))} of {formatThousands(targets.kcal)} kcal eaten
      </p>
      <Meter value={kcal.pct} tone={kcal.over ? 'warn' : 'accent'} className="mt-3" />
      <div className="mt-4 grid grid-cols-3 gap-3">
        {rows.map((r) => (
          <div key={r.label}>
            <p className="eyebrow">{r.label}</p>
            <p className="num text-2xl font-semibold">
              {formatNumber(Math.max(0, r.left), 0)}
              <span className="text-xs font-normal text-muted"> g</span>
            </p>
            <p className="text-[11px] text-muted">{r.left <= 0 ? 'hit' : 'to go'}</p>
            <Meter value={r.pct} tone="ink" className="mt-1.5" />
          </div>
        ))}
      </div>
    </Link>
  );
}

function NextSession(): ReactNode {
  const navigate = useNavigate();
  const profile = useProfile();
  const coach = useCoach();
  const deload = useActiveDeload();
  const { programme, nextDay, open } = useNextWorkout();
  const day = open ? programme?.days.find((d) => d.id === open.dayId) : nextDay;
  const targets = useSessionTargets(day, open?.id);
  const next = coach?.result.next?.nextAction;

  async function start(): Promise<void> {
    const s = await startSession(programme, nextDay, profile?.activeBlockId);
    navigate(`/session/${s.id}`);
  }

  return (
    <section className="rounded-2xl border border-accent/25 bg-[#171c12] p-4" aria-label="Next session">
      {next && (
        <p className="mb-3 rounded-lg bg-accent/10 px-3 py-2 text-sm font-semibold text-accent">
          <span className="eyebrow mr-2 !text-accent-soft">Next</span>
          {next}
        </p>
      )}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <Eyebrow className="!text-accent-soft">{open ? 'In progress' : deload ? 'Next session · deload' : 'Next session'}</Eyebrow>
          <p className="truncate font-display text-2xl font-bold">{open?.dayName ?? nextDay?.name ?? 'Freestyle'}</p>
        </div>
        <Button variant="primary" className="shrink-0" onClick={() => (open ? navigate(`/session/${open.id}`) : void start())}>
          {open ? 'Resume' : 'Start'}
        </Button>
      </div>
      {targets && targets.length > 0 && (
        <ul className="mt-3 divide-y divide-accent/10 border-t border-accent/15">
          {targets.map((t) => {
            const tag = t.target && changeTag(t.target);
            return (
              <li key={t.exerciseId} className="flex min-h-11 items-center justify-between gap-2 py-1.5">
                <span className="min-w-0 truncate text-sm">{t.name}</span>
                <span className="num shrink-0 text-right text-sm font-semibold">
                  {t.target ? t.target.label : <span className="font-normal text-muted">first time</span>}
                  {tag && <span className={`ml-2 rounded px-1 text-[11px] ${t.target!.changeKg < 0 ? 'bg-info/15 text-info' : 'bg-accent/15 text-accent'}`}>{tag}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Todos(): ReactNode {
  const status = useTodayStatus();
  if (!status) return null;
  const todos = todayTodos(status);
  const links: Record<string, string> = { 'weigh-in': '/body', 'check-in': '/', train: '/train', protein: '/food/add' };
  return (
    <section className="rounded-2xl border border-line bg-surface p-4" aria-label="Today's to-dos">
      <p className="eyebrow flex justify-between">
        <span>Today</span>
        <span className="num normal-case tracking-normal">
          {todos.filter((t) => t.done).length}/{todos.length} done
        </span>
      </p>
      <ul className="mt-2 grid grid-cols-2 gap-2">
        {todos.map((t) => (
          <li key={t.id}>
            <Link
              to={links[t.id]!}
              className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 text-sm ${t.done ? 'border-line text-muted' : 'border-line bg-surface-2 font-medium active:bg-line'}`}
            >
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${t.done ? 'bg-accent text-accent-ink' : 'border border-muted'}`} aria-hidden>
                {t.done ? '✓' : ''}
              </span>
              <span className={t.done ? 'line-through decoration-muted/60' : ''}>{t.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
