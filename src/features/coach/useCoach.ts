import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useActiveProgramme, useCoachConfig, useExercises, useProfile } from '../../app/hooks';
import { runCoach, type CoachResult } from '../../coach/engine';
import type { CoachInput } from '../../coach/engine';
import { loadCoachInput } from '../../db/coachRepo';
import type { WeekPlanDay } from '../../domain/rotation';

export interface CoachState {
  result: CoachResult;
  input: CoachInput;
  week: WeekPlanDay[];
}

/** The current minute, refreshed every 30 s, so time-based advice stays current while the app is open. */
export function useMinute(): number {
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => {
    const id = window.setInterval(() => setMinute(Math.floor(Date.now() / 60_000)), 30_000);
    const onVisible = (): void => setMinute(Math.floor(Date.now() / 60_000));
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return minute;
}

/** Runs the coach engine over live data. Re-runs when any table it reads changes, and every minute. */
export function useCoach(): CoachState | undefined {
  const profile = useProfile();
  const programme = useActiveProgramme();
  const exercises = useExercises();
  const config = useCoachConfig();
  const minute = useMinute();
  return useLiveQuery(async () => {
    if (!profile || !exercises) return undefined;
    const now = new Date(minute * 60_000);
    const { input, week } = await loadCoachInput(profile, programme, exercises, config, now);
    return { input, week, result: runCoach(input, config) };
  }, [profile, programme, exercises, config, minute]);
}
