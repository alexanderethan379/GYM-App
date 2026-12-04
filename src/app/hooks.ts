import { useLiveQuery } from 'dexie-react-hooks';
import { mergeConfig, type CoachConfig } from '../coach/config';
import { db, PROFILE_ID } from '../db/db';
import { alive } from '../db/repo';
import type { Exercise, Profile, Programme } from '../db/types';

export function useProfile(): Profile | undefined {
  return useLiveQuery(() => db.profile.get(PROFILE_ID), []);
}

export function useCoachConfig(): CoachConfig {
  const profile = useProfile();
  return mergeConfig(profile?.coachOverrides);
}

export function useActiveProgramme(): Programme | undefined {
  const profile = useProfile();
  return useLiveQuery(
    async () => (profile?.activeProgrammeId ? db.programmes.get(profile.activeProgrammeId) : undefined),
    [profile?.activeProgrammeId],
  );
}

export function useExercises(): Map<string, Exercise> | undefined {
  return useLiveQuery(async () => {
    const all = await db.exercises.toArray();
    return new Map(all.filter(alive).map((e) => [e.id, e]));
  }, []);
}
