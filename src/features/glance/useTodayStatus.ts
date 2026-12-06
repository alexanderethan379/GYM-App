import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { useCoachConfig, useProfile } from '../../app/hooks';
import { getCheckIn } from '../../db/cardioRepo';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import type { Weekday } from '../../db/types';
import { badgeCount, type TodayStatus } from '../../domain/glance';
import { sumMacros } from '../../domain/nutrition';
import { addDays, startOfDay } from '../../lib/dates';
import { dayKey } from '../../lib/format';
import { useMinute } from '../coach/useCoach';
import { useDayEntries, useMacroTargets } from '../nutrition/useNutrition';

/** Live to-do state for today: weigh-in, check-in, training and protein. */
export function useTodayStatus(): TodayStatus | undefined {
  const profile = useProfile();
  const config = useCoachConfig();
  const minute = useMinute();
  const today = startOfDay(new Date(minute * 60_000));
  const entries = useDayEntries(today);
  const targets = useMacroTargets(today);
  const data = useLiveQuery(async () => {
    const from = today.toISOString();
    const to = addDays(today, 1).toISOString();
    const [weighIns, sessions, checkIn] = await Promise.all([
      db.weighIns.where('at').between(from, to).toArray(),
      db.sessions.where('at').between(from, to).toArray(),
      getCheckIn(dayKey(today)),
    ]);
    return { weighedIn: weighIns.some(alive), trained: sessions.some((s) => alive(s) && !!s.finishedAt), started: sessions.some(alive), checkedIn: checkIn?.sleepHours !== undefined };
  }, [today.getTime()]);
  if (!profile || !entries || !targets || !data) return undefined;
  const restDays = profile.restDays ?? [0];
  return {
    weighedIn: data.weighedIn,
    trained: data.trained,
    checkedIn: data.checkedIn,
    trainingPlanned: data.started || !restDays.includes(today.getDay() as Weekday),
    proteinLeftG: targets.protein - sumMacros(entries).protein,
    proteinToleranceG: config.meals.proteinShortfallMinG,
  };
}

interface BadgeNavigator {
  setAppBadge?: (n?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}

/** Whether this browser can put a number on the app icon (installed app only). */
export function badgeSupported(): boolean {
  return typeof navigator !== 'undefined' && 'setAppBadge' in navigator;
}

/** Keeps the app icon badge in step with today's open to-dos while the app is open. */
export function BadgeSync(): null {
  const status = useTodayStatus();
  const n = status ? badgeCount(status) : undefined;
  useEffect(() => {
    const nav = navigator as Navigator & BadgeNavigator;
    if (n === undefined || !nav.setAppBadge) return;
    void (n > 0 ? nav.setAppBadge(n) : (nav.clearAppBadge?.() ?? nav.setAppBadge(0))).catch(() => undefined);
  }, [n]);
  return null;
}

/** Clears the badge when the setting is turned off. */
export function clearBadge(): void {
  const nav = navigator as Navigator & BadgeNavigator;
  void nav.clearAppBadge?.().catch(() => undefined);
}
