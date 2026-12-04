import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useExercises, useProfile } from '../../app/hooks';
import { db } from '../../db/db';
import { alive, deleteSession, finishSession } from '../../db/repo';
import { formatDate } from '../../lib/format';
import { Button, Empty, PageHeader } from '../../ui/kit';
import { ExerciseLogCard } from './ExerciseLogCard';

export function SessionPage(): ReactNode {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const profile = useProfile();
  const exercises = useExercises();
  const session = useLiveQuery(() => db.sessions.get(id), [id]);
  const programme = useLiveQuery(
    async () => (session?.programmeId ? db.programmes.get(session.programmeId) : undefined),
    [session?.programmeId],
  );
  const sets = useLiveQuery(
    async () => (await db.sets.where('sessionId').equals(id).toArray()).filter(alive).sort((a, b) => a.at.localeCompare(b.at)),
    [id],
  );
  const [extra, setExtra] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  if (session === undefined || !profile || !exercises || !sets) return <Empty>Loading…</Empty>;
  if (session === null || !session) return <Empty>Session not found.</Empty>;

  const day = programme?.days.find((d) => d.id === session.dayId);
  const slotIds = day?.exercises.map((e) => e.exerciseId) ?? [];
  const loggedIds = [...new Set(sets.map((s) => s.exerciseId))];
  const order = [...slotIds, ...loggedIds.filter((x) => !slotIds.includes(x)), ...extra.filter((x) => !slotIds.includes(x) && !loggedIds.includes(x))];
  const finished = !!session.finishedAt;
  const elapsed = ((session.finishedAt ? new Date(session.finishedAt).getTime() : now) - new Date(session.at).getTime()) / 1000;

  return (
    <div className="pb-40">
      <PageHeader
        title={session.dayName}
        right={
          <span className="text-sm text-muted">
            {formatDate(session.at)} · {Math.round(elapsed / 60)} min
          </span>
        }
      />
      <div className="space-y-3 px-4">
        {order.map((exId) => {
          const ex = exercises.get(exId);
          if (!ex) return null;
          const slot = day?.exercises.find((e) => e.exerciseId === exId);
          return (
            <ExerciseLogCard
              key={exId}
              sessionId={session.id}
              exercise={ex}
              {...(slot && { slot })}
              sets={sets.filter((s) => s.exerciseId === exId)}
              profile={profile}
            />
          );
        })}

        {adding ? (
          <select
            className="min-h-12 w-full rounded-xl border border-line bg-surface-2 px-3"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) setExtra((x) => [...x, e.target.value]);
              setAdding(false);
            }}
          >
            <option value="">Choose an exercise…</option>
            {[...exercises.values()]
              .filter((e) => !order.includes(e.id))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
        ) : (
          <Button className="w-full" onClick={() => setAdding(true)}>
            + Add exercise
          </Button>
        )}

        <div className="flex gap-2 pt-2">
          {!finished && (
            <Button
              variant="primary"
              className="flex-1"
              onClick={() => void finishSession(session.id).then(() => navigate('/train'))}
            >
              Finish workout
            </Button>
          )}
          {confirmDelete ? (
            <Button variant="danger" onClick={() => void deleteSession(session.id).then(() => navigate('/train'))}>
              Tap again to delete
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
