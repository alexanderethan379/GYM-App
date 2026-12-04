import { useLiveQuery } from 'dexie-react-hooks';
import { useCoachConfig, useProfile } from '../../app/hooks';
import { dayTypeFor, macroTargets, type MacroTargets } from '../../coach/rules/macroTargets';
import { db } from '../../db/db';
import { entriesForDay } from '../../db/nutritionRepo';
import { alive } from '../../db/repo';
import type { FoodEntry } from '../../db/types';
import { trendSeries } from '../../domain/bodyweight';
import { addDays, startOfDay } from '../../lib/dates';

export function useDayEntries(day: Date): FoodEntry[] | undefined {
  const key = startOfDay(day).getTime();
  return useLiveQuery(() => entriesForDay(new Date(key)), [key]);
}

/**
 * Today's targets: trend weight (or latest / profile weight), training vs
 * rest day, the coach config, and the adaptive calorie target if one is set.
 */
export function useMacroTargets(day: Date): MacroTargets | undefined {
  const profile = useProfile();
  const config = useCoachConfig();
  const key = startOfDay(day).getTime();
  const data = useLiveQuery(async () => {
    const start = new Date(key);
    const end = addDays(start, 1);
    const weighIns = (await db.weighIns.where('at').below(end.toISOString()).toArray()).filter(alive);
    const sessions = (await db.sessions.where('at').between(start.toISOString(), end.toISOString()).toArray()).filter(alive);
    return { weighIns, hasSession: sessions.length > 0 };
  }, [key]);
  if (!profile || !data) return undefined;

  const series = trendSeries(data.weighIns, config.body.trendWindowDays);
  const trend = series.at(-1)?.trend;
  const weightKg = trend ?? profile.startWeightKg;
  const source = trend !== undefined ? (data.weighIns.length >= 3 ? 'trend' : 'latest weigh-in') : 'profile';
  return macroTargets(
    {
      stats: { sex: profile.sex, age: profile.age, heightCm: profile.heightCm, activityFactor: profile.activityFactor, weightKg },
      weightSource: source,
      dayType: dayTypeFor(new Date(key), data.hasSession, profile.restDays ?? [0]),
      ...(profile.calorieTargetKcal !== undefined && { baseKcal: profile.calorieTargetKcal }),
    },
    config,
  );
}
