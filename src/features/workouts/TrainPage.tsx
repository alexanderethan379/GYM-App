import { useLiveQuery } from 'dexie-react-hooks';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useProfile } from '../../app/hooks';
import { db } from '../../db/db';
import { alive, startSession } from '../../db/repo';
import { formatShortDay, formatTime } from '../../lib/format';
import { Button, Card, Empty, PageHeader } from '../../ui/kit';
import { useNextWorkout } from './useNextWorkout';

export function TrainPage(): ReactNode {
  const navigate = useNavigate();
  const profile = useProfile();
  const { programme, nextDay, open } = useNextWorkout();
  const recent = useLiveQuery(async () => {
    const sessions = (await db.sessions.orderBy('at').reverse().limit(30).toArray()).filter(alive);
    const counts = await Promise.all(
      sessions.map(async (s) => (await db.sets.where('sessionId').equals(s.id).toArray()).filter((x) => alive(x) && !x.isWarmup).length),
    );
    return sessions.map((s, i) => ({ session: s, sets: counts[i] ?? 0 }));
  }, []);

  async function start(dayId?: string): Promise<void> {
    const day = programme?.days.find((d) => d.id === dayId) ?? nextDay;
    const s = await startSession(programme, day, profile?.activeBlockId);
    navigate(`/session/${s.id}`);
  }

  return (
    <div className="pb-dock">
      <PageHeader title="Train" />
      <div className="space-y-4 px-4">
        <Card>
          {open ? (
            <>
              <p className="text-sm text-muted">In progress</p>
              <p className="text-xl font-semibold">{open.dayName}</p>
              <Button variant="primary" className="mt-3 w-full" onClick={() => navigate(`/session/${open.id}`)}>
                Resume workout
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">Next in rotation · {programme?.name ?? 'No programme'}</p>
              <p className="text-xl font-semibold">{nextDay?.name ?? 'Freestyle'}</p>
              <Button variant="primary" className="mt-3 w-full" onClick={() => void start()}>
                Start {nextDay?.name ?? 'workout'}
              </Button>
              {programme && programme.days.length > 1 && (
                <div className="mt-2 flex gap-2">
                  {programme.days
                    .filter((d) => d.id !== nextDay?.id)
                    .map((d) => (
                      <Button key={d.id} className="flex-1 text-sm" onClick={() => void start(d.id)}>
                        {d.name} instead
                      </Button>
                    ))}
                </div>
              )}
            </>
          )}
        </Card>

        <nav className="grid grid-cols-2 gap-2 [&>*:last-child:nth-child(odd)]:col-span-2">
          {[
            ['/programme', 'Programme'],
            ['/volume', 'Weekly volume'],
            ['/exercises', 'Exercises & PRs'],
            ['/plates', 'Plate calculator'],
            ['/cardio', 'Cardio'],
            ['/blocks', 'Blocks'],
          ].map(([to, label]) => (
            <Link
              key={to}
              to={to!}
              className="flex min-h-14 items-center justify-center rounded-xl border border-line bg-surface text-center font-medium active:bg-surface-2"
            >
              {label}
            </Link>
          ))}
        </nav>

        <section>
          <h2 className="mb-2 text-lg font-semibold">History</h2>
          {recent?.length === 0 && <Empty>No workouts yet. Start one above, or load demo data in Settings.</Empty>}
          <ul className="space-y-2">
            {recent?.map(({ session, sets }) => (
              <li key={session.id}>
                <Link
                  to={`/session/${session.id}`}
                  className="flex min-h-14 items-center justify-between rounded-xl border border-line bg-surface px-4 active:bg-surface-2"
                >
                  <span>
                    <span className="font-medium">{session.dayName}</span>
                    {!session.finishedAt && <span className="ml-2 text-sm text-warn">in progress</span>}
                  </span>
                  <span className="text-sm text-muted">
                    {formatShortDay(session.at)} {formatTime(session.at)} · {sets} sets
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
