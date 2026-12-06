import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { mergeConfig, type CoachConfig } from '../coach/config';
import { activeDeload } from '../coach/rules/deload';
import { db, PROFILE_ID } from '../db/db';
import { alive } from '../db/repo';
import type { Exercise, Profile, Programme } from '../db/types';

export function useProfile(): Profile | undefined {
  return useLiveQuery(() => db.profile.get(PROFILE_ID), []);
}

export function useCoachConfig(): CoachConfig {
  const profile = useProfile();
  const overrides = profile?.coachOverrides;
  // Memoised so hooks that depend on the config don't re-run every render.
  return useMemo(() => mergeConfig(overrides), [overrides]);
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

/** The deload week running today, if any. */
export function useActiveDeload(): { start: string; end: string } | undefined {
  const profile = useProfile();
  return profile?.deloads ? activeDeload(profile.deloads, new Date()) : undefined;
}
