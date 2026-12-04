import { useLiveQuery } from 'dexie-react-hooks';
import { useActiveProgramme } from '../../app/hooks';
import { lastCompletedDayId, openSession } from '../../db/repo';
import type { Programme, ProgrammeDay, Session } from '../../db/types';
import { nextDayIndex } from '../../domain/rotation';

export interface NextWorkout {
  programme?: Programme;
  nextDay?: ProgrammeDay;
  open?: Session;
  loading: boolean;
}

export function useNextWorkout(): NextWorkout {
  const programme = useActiveProgramme();
  const data = useLiveQuery(async () => {
    const open = await openSession();
    const lastDay = programme ? await lastCompletedDayId(programme.id) : undefined;
    return { open, lastDay };
  }, [programme?.id]);
  if (!data) return { loading: true };
  const idx = programme ? nextDayIndex(programme.days.map((d) => d.id), data.lastDay) : -1;
  return {
    loading: false,
    ...(programme && { programme }),
    ...(idx >= 0 && programme && { nextDay: programme.days[idx] }),
    ...(data.open && { open: data.open }),
  };
}
