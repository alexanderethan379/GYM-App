import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import type { Session } from '../../db/types';
import { liftPoints, type LiftPoint } from '../../domain/projection';
import type { ExerciseSession } from '../../domain/strength';

/** Best estimated 1RM per session, per exercise, from every logged working set. */
export function useLiftHistories(bodyweightKg: number | undefined): Map<string, LiftPoint[]> | undefined {
  return useLiveQuery(async () => {
    const [sets, sessions] = await Promise.all([db.sets.toArray(), db.sessions.toArray()]);
    const sessionById = new Map(sessions.filter(alive).map((s): [string, Session] => [s.id, s]));
    const byExercise = new Map<string, Map<string, ExerciseSession>>();
    for (const set of sets) {
      if (!alive(set)) continue;
      const session = sessionById.get(set.sessionId);
      if (!session) continue;
      const perSession = byExercise.get(set.exerciseId) ?? new Map<string, ExerciseSession>();
      const entry = perSession.get(session.id) ?? { sessionId: session.id, at: session.at, sets: [] };
      entry.sets.push(set);
      perSession.set(session.id, entry);
      byExercise.set(set.exerciseId, perSession);
    }
    const out = new Map<string, LiftPoint[]>();
    for (const [exerciseId, perSession] of byExercise) {
      const pts = liftPoints([...perSession.values()], bodyweightKg);
      if (pts.length) out.set(exerciseId, pts);
    }
    return out;
  }, [bodyweightKg]);
}
