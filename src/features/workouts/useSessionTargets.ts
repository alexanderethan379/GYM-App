import { useLiveQuery } from 'dexie-react-hooks';
import { useActiveDeload, useCoachConfig, useExercises, useProfile } from '../../app/hooks';
import { nextTarget, type NextTarget } from '../../coach/rules/autoProgression';
import { exerciseHistory } from '../../db/repo';
import type { ProgrammeDay } from '../../db/types';

export interface SlotTarget {
  exerciseId: string;
  name: string;
  target?: NextTarget;
}

/** Auto-progression targets for every exercise in a programme day, in order. */
export function useSessionTargets(day: ProgrammeDay | undefined, excludeSessionId?: string): SlotTarget[] | undefined {
  const profile = useProfile();
  const exercises = useExercises();
  const config = useCoachConfig();
  const deload = !!useActiveDeload();
  return useLiveQuery(async () => {
    if (!day || !profile || !exercises) return undefined;
    return Promise.all(
      day.exercises.map(async (slot): Promise<SlotTarget> => {
        const ex = exercises.get(slot.exerciseId);
        const last = (await exerciseHistory(slot.exerciseId)).filter((h) => h.sessionId !== excludeSessionId && h.sets.some((s) => !s.isWarmup)).at(-1);
        const target = ex
          ? nextTarget({ repMin: slot.repMin, repMax: slot.repMax, plannedSets: slot.sets, incrementKg: profile.incrementKg[ex.equipment], last, deload }, config)
          : undefined;
        return { exerciseId: slot.exerciseId, name: ex?.name ?? 'Exercise', ...(target && { target }) };
      }),
    );
  }, [day, excludeSessionId, profile, exercises, config, deload]);
}
