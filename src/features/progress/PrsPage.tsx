import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useCoachConfig, useExercises } from '../../app/hooks';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import { trendSeries } from '../../domain/bodyweight';
import { prTable } from '../../domain/projection';
import { formatDate, formatFixed } from '../../lib/format';
import { Empty, Eyebrow, PageHeader } from '../../ui/kit';
import { useLiftHistories } from './useLiftHistories';

export function PrsPage(): ReactNode {
  const config = useCoachConfig();
  const exercises = useExercises();
  const weighIns = useLiveQuery(async () => (await db.weighIns.orderBy('at').toArray()).filter(alive), []);
  const bodyweight = weighIns ? trendSeries(weighIns, config.body.trendWindowDays).at(-1)?.trend : undefined;
  const histories = useLiftHistories(bodyweight);
  const [now] = useState(() => new Date());
  const rows = histories ? prTable(histories, now, config.projection) : [];
  const newCount = rows.filter((r) => r.isNew).length;
  const improved = rows.filter((r) => r.change > 0).length;

  return (
    <div className="pb-dock">
      <PageHeader title="PRs" />
      <div className="space-y-3 px-4">
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line">
          <Stat label="New this week" value={String(newCount)} accent />
          <Stat label={`Up in ${config.projection.prCompareDays} d`} value={String(improved)} />
          <Stat label="Lifts tracked" value={String(rows.length)} />
        </div>
        <Eyebrow className="px-1 pt-1">All-time best estimated 1RM</Eyebrow>
        {histories && rows.length === 0 && <Empty>No lifts logged yet.</Empty>}
        {rows.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="eyebrow grid grid-cols-[1fr_56px_52px_52px] gap-2 border-b border-line px-4 py-2">
              <span>Exercise</span>
              <span className="text-right">e1RM</span>
              <span className="text-right">{config.projection.prCompareDays} d</span>
              <span className="text-right">Date</span>
            </div>
            <ul>
              {rows.map((r) => (
                <li key={r.exerciseId} className="border-b border-line last:border-b-0">
                  <Link to={`/exercise/${r.exerciseId}`} className="grid min-h-12 grid-cols-[1fr_56px_52px_52px] items-center gap-2 px-4 py-1.5 active:bg-surface-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${r.isNew ? 'bg-accent' : 'bg-transparent'}`} aria-hidden />
                      <span className="truncate text-sm font-medium">{exercises?.get(r.exerciseId)?.name ?? 'Exercise'}</span>
                      {r.isNew && <span className="sr-only">(new PR)</span>}
                    </span>
                    <span className="num text-right text-sm font-semibold">{formatFixed(r.bestE1rm)}</span>
                    <span className={`num text-right text-xs ${r.change > 0 ? 'text-accent' : 'text-muted'}`}>{r.change > 0 ? `+${formatFixed(r.change)}` : '–'}</span>
                    <span className="num text-right text-xs text-muted">{formatDate(r.bestAt).slice(0, 5)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="px-1 text-xs text-muted">Lime dot = new PR this week. kg · dumbbells per hand · e1RM uses Epley. Tap a lift for its history.</p>
      </div>
    </div>
  );
}

function Stat({ label, value, accent = false }: { label: string; value: string; accent?: boolean }): ReactNode {
  return (
    <div className="bg-surface px-3 py-2.5">
      <p className="eyebrow">{label}</p>
      <p className={`num mt-0.5 text-xl font-semibold ${accent ? 'text-accent' : ''}`}>{value}</p>
    </div>
  );
}
