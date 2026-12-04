import { cardioTotals, type CardioLike, type CardioWeek } from '../domain/cardio';
import { trendSeries, type WeighInLike } from '../domain/bodyweight';
import { MUSCLE_LABELS, type Muscle } from '../domain/muscles';
import type { TimedEntry } from '../domain/nutrition';
import { effectiveKg, summariseHistory, type ExerciseSession, type PrKind } from '../domain/strength';
import { addDays, startOfDay, startOfWeek } from '../lib/dates';
import { dayKey, formatDate, formatNumber, formatSigned, formatThousands } from '../lib/format';
import type { CoachConfig } from './config';
import { applyGuardrails, currentWeight } from './engine';
import { adaptiveCaloriesRule } from './rules/adaptive';
import { dayTypeFor, macroTargets, mifflinStJeorBmr } from './rules/macroTargets';
import { regionTotals, volumeTable, type MuscleSets, type VolumeRow } from './rules/volume';
import type { Confidence, Recommendation } from './types';

/** Everything the weekly review looks at. The app reads it from the database; tests build it by hand. */
export interface ReviewInput {
  /** Monday 00:00 of the week under review. */
  weekStart: Date;
  now: Date;
  profile: {
    sex: 'male' | 'female';
    age: number;
    heightCm: number;
    activityFactor: number;
    startWeightKg: number;
    restDays: readonly number[];
    priorityMuscles: readonly Muscle[];
    calorieTargetKcal?: number;
    calorieTargetSetAt?: string;
  };
  /** Planned sessions per week (the programme's days per week). */
  plannedSessions: number;
  /** Food entries from at least 15 days before the week ends, so the calorie check has 14 days. */
  foodEntries: readonly Pick<TimedEntry, 'at' | 'kcal' | 'protein' | 'carbs' | 'fat'>[];
  weighIns: readonly WeighInLike[];
  /** Sessions logged in the week. */
  sessions: readonly { id: string; at: string; finishedAt?: string; dayName: string }[];
  /** Exercises trained in the week, with full history (for PRs). */
  exercises: readonly { id: string; name: string; history: ExerciseSession[] }[];
  /** Hard sets per muscle logged in the week. */
  muscleSets: MuscleSets;
  /** Cardio logged in the week. */
  cardio: readonly CardioLike[];
  /** Check-ins for the days of the week. */
  checkIns: readonly { day: string; sleepHours?: number; steps?: number; energy?: number; creatine?: boolean; waterL?: number }[];
}

export type WeightStatus = 'on-target' | 'below' | 'above' | 'unknown';

export interface ReviewPr {
  exercise: string;
  at: string;
  kinds: PrKind[];
  detail: string;
}

export interface WeeklyReview {
  weekStart: string; // yyyy-mm-dd (Monday)
  weekEnd: string; // yyyy-mm-dd (Sunday)
  /** The week has finished (or it is Sunday): numbers won't change much now. */
  complete: boolean;
  summary: string;
  confidence: Confidence;
  intake: {
    loggedDays: number;
    daysInRange: number;
    avgKcal?: number;
    avgProtein?: number;
    targetKcal: number;
    targetProtein: number;
  };
  weight: {
    startTrend?: number;
    endTrend?: number;
    changeKg?: number;
    ratePct?: number;
    targetKg: number;
    targetPct: number;
    status: WeightStatus;
    weighIns: number;
  };
  sessions: { done: number; planned: number; names: string[] };
  prs: ReviewPr[];
  volume: { rows: VolumeRow[]; upper: number; lower: number; core: number };
  cardio: CardioWeek & { targetSessions: number; targetMinutes: number };
  checkIns: { days: number; avgSleep?: number; avgSteps?: number; avgEnergy?: number; creatineDays: number };
  /** Next week's calorie adjustment, with its reasoning. */
  calories: { fromKcal: number; toKcal: number; changed: boolean; text: string; recommendation?: Recommendation };
  /** Short highlights worth acting on, plain English. */
  notes: string[];
}

const avg = (xs: readonly number[]): number | undefined => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined);

/**
 * Which week the review screen should show: the current week from Sunday
 * `readyFromHour` (the "auto-generated Sunday" review), otherwise last week.
 */
export function reviewWeekFor(now: Date, config: CoachConfig): Date {
  const monday = startOfWeek(now);
  const ready = now.getDay() === 0 && now.getHours() >= config.review.readyFromHour;
  return ready ? monday : addDays(monday, -7);
}

const STATUS_TEXT: Record<WeightStatus, string> = {
  'on-target': 'on target',
  below: 'below target',
  above: 'above target',
  unknown: 'not enough weigh-ins',
};

/** SPEC 7: the weekly review. Pure: same input, same output. */
export function buildWeeklyReview(input: ReviewInput, config: CoachConfig): WeeklyReview {
  const { profile, now } = input;
  const weekStart = startOfDay(input.weekStart);
  const nextWeek = addDays(weekStart, 7);
  const sunday = addDays(weekStart, 6);
  const complete = now >= sunday;
  // Count whole days only: the week so far, up to yesterday (or all seven once it is over).
  const evalEnd = complete ? nextWeek : startOfDay(now);
  const inWeek = (iso: string): boolean => {
    const d = new Date(iso);
    return d >= weekStart && d < nextWeek;
  };

  /* ---------- Weight ---------- */
  const pastWeighIns = input.weighIns.filter((w) => new Date(w.at) < evalEnd);
  const lastDay = addDays(evalEnd, -1);
  const series = trendSeries([...pastWeighIns], config.body.trendWindowDays, lastDay);
  const endPoint = [...series].reverse().find((p) => p.date <= lastDay);
  const startPoint = [...series].reverse().find((p) => p.date < weekStart);
  const weight = currentWeight(pastWeighIns, profile.startWeightKg, lastDay, config.body.trendWindowDays);
  const targetPct = config.body.targetGainPctPerWeek;
  const targetKg = (weight.kg * targetPct) / 100;
  const weekWeighIns = input.weighIns.filter((w) => inWeek(w.at)).length;
  let status: WeightStatus = 'unknown';
  let changeKg: number | undefined;
  let ratePct: number | undefined;
  if (endPoint && startPoint && weekWeighIns >= 3) {
    const days = Math.max(1, Math.round((endPoint.date.getTime() - startPoint.date.getTime()) / 86_400_000));
    changeKg = endPoint.trend - startPoint.trend;
    ratePct = ((changeKg / days) * 7 * 100) / startPoint.trend;
    const diff = ratePct - targetPct;
    status = Math.abs(diff) <= config.adaptive.tolerancePctPerWeek ? 'on-target' : diff < 0 ? 'below' : 'above';
  }

  /* ---------- Intake vs target ---------- */
  const stats = { sex: profile.sex, age: profile.age, heightCm: profile.heightCm, activityFactor: profile.activityFactor, weightKg: weight.kg };
  const sessionDays = new Set(input.sessions.map((s) => dayKey(s.at)));
  const byDay = new Map<string, { kcal: number; protein: number }>();
  for (const e of input.foodEntries) {
    const d = new Date(e.at);
    if (d < weekStart || d >= evalEnd) continue;
    const k = dayKey(d);
    const cur = byDay.get(k) ?? { kcal: 0, protein: 0 };
    byDay.set(k, { kcal: cur.kcal + e.kcal, protein: cur.protein + e.protein });
  }
  const daysInRange = Math.max(0, Math.round((evalEnd.getTime() - weekStart.getTime()) / 86_400_000));
  const logged: { kcal: number; protein: number; targetKcal: number; targetProtein: number }[] = [];
  const allTargets: { kcal: number; protein: number }[] = [];
  for (let i = 0; i < Math.max(daysInRange, 1); i++) {
    const date = addDays(weekStart, i);
    const t = macroTargets(
      {
        stats,
        weightSource: weight.source,
        dayType: dayTypeFor(date, sessionDays.has(dayKey(date)), profile.restDays),
        ...(profile.calorieTargetKcal !== undefined && { baseKcal: profile.calorieTargetKcal }),
      },
      config,
    );
    allTargets.push({ kcal: t.kcal, protein: t.protein });
    const day = byDay.get(dayKey(date));
    if (i < daysInRange && day && day.kcal >= config.adaptive.minLoggedDayKcal) {
      logged.push({ ...day, targetKcal: t.kcal, targetProtein: t.protein });
    }
  }
  const avgKcal = avg(logged.map((d) => d.kcal));
  const avgProtein = avg(logged.map((d) => d.protein));
  const targetKcal = Math.round(avg(logged.length ? logged.map((d) => d.targetKcal) : allTargets.map((t) => t.kcal)) ?? 0);
  const targetProtein = Math.round(avg(logged.length ? logged.map((d) => d.targetProtein) : allTargets.map((t) => t.protein)) ?? 0);

  /* ---------- Sessions and PRs ---------- */
  const weekSessions = input.sessions.filter((s) => inWeek(s.at)).sort((a, b) => a.at.localeCompare(b.at));
  // One PR per exercise: its best session of the week (e1RM or top-weight records; volume records are left out).
  const prs: ReviewPr[] = [];
  for (const ex of input.exercises) {
    let best: ReviewPr | undefined;
    let bestE = 0;
    for (const s of summariseHistory(ex.history, weight.kg)) {
      if (!inWeek(s.at)) continue;
      const kinds = s.prs.filter((k) => k !== 'volume');
      if (kinds.length === 0 || !s.topSet || s.e1rm < bestE) continue;
      bestE = s.e1rm;
      const kg = effectiveKg(s.topSet.load, weight.kg);
      best = { exercise: ex.name, at: s.at, kinds, detail: `${ex.name}: ${formatNumber(kg, 2)} kg × ${s.topSet.reps} (e1RM ${formatNumber(s.e1rm, 1)} kg)` };
    }
    if (best) prs.push(best);
  }
  prs.sort((a, b) => a.at.localeCompare(b.at));

  /* ---------- Volume, cardio, check-ins ---------- */
  const rows = volumeTable(input.muscleSets, profile.priorityMuscles, config);
  const regions = regionTotals(input.muscleSets);
  const cardio = cardioTotals(input.cardio.filter((c) => inWeek(c.at)));
  const weekDays = new Set(Array.from({ length: 7 }, (_, i) => dayKey(addDays(weekStart, i))));
  const checks = input.checkIns.filter((c) => weekDays.has(c.day));
  const avgSleep = avg(checks.flatMap((c) => (c.sleepHours !== undefined ? [c.sleepHours] : [])));
  const avgSteps = avg(checks.flatMap((c) => (c.steps !== undefined ? [c.steps] : [])));
  const avgEnergy = avg(checks.flatMap((c) => (c.energy !== undefined ? [c.energy] : [])));

  /* ---------- Next week's calories ---------- */
  const bmr = mifflinStJeorBmr(stats);
  const maintenance = Math.round(bmr * profile.activityFactor);
  const baseKcal = profile.calorieTargetKcal ?? maintenance + config.nutrition.surplusKcal;
  const raw = adaptiveCaloriesRule(
    {
      now: evalEnd,
      entries: input.foodEntries,
      weighIns: input.weighIns.filter((w) => new Date(w.at) < evalEnd),
      currentKcal: baseKcal,
      weightKg: weight.kg,
      ...(profile.calorieTargetSetAt && { lastChangeAt: profile.calorieTargetSetAt }),
    },
    config,
  );
  const rec = raw ? applyGuardrails([raw], { bmr, maintenance, weightKg: weight.kg }, config)[0] : undefined;
  const toKcal = rec?.action?.kind === 'set-calorie-target' ? rec.action.kcal : baseKcal;
  const changed = toKcal !== baseKcal;
  const calorieText = !rec
    ? `No change: the target was changed on ${formatDate(profile.calorieTargetSetAt ?? now)}, so the coach waits ${config.adaptive.cooldownDays} days before the next check. Keep ${formatThousands(baseKcal)} kcal.`
    : changed
      ? rec.message
      : `${rec.message}${rec.message.includes(formatThousands(baseKcal)) ? '' : ` Keep ${formatThousands(baseKcal)} kcal.`}`;

  /* ---------- Notes ---------- */
  const notes: string[] = [];
  const lowPriority = rows.filter((r) => r.priority && r.status === 'below');
  for (const r of lowPriority) notes.push(`${MUSCLE_LABELS[r.muscle]}: ${formatNumber(r.sets, 1)} hard sets vs a ${r.target.min}–${r.target.max} target (priority muscle).`);
  if (regions.lower > 0 && regions.upper / regions.lower > config.training.maxUpperToLowerRatio) {
    notes.push(`Upper body ${formatNumber(regions.upper, 1)} sets vs lower body ${formatNumber(regions.lower, 1)}: legs need more volume.`);
  }
  if (avgProtein !== undefined && avgProtein < targetProtein * 0.9) {
    notes.push(`Protein averaged ${Math.round(avgProtein)} g vs a ${targetProtein} g target.`);
  }
  if (complete && cardio.minutes < config.cardio.weeklyMinutes) {
    notes.push(`Cardio ${cardio.minutes} of ${config.cardio.weeklyMinutes} min.`);
  }
  if (avgSleep !== undefined && avgSleep < config.recovery.poorSleepHours) {
    notes.push(`Sleep averaged ${formatNumber(avgSleep, 1)} h, under ${config.recovery.poorSleepHours} h. Recovery and appetite both suffer.`);
  }
  if (logged.length < Math.min(4, daysInRange)) notes.push(`Food logged on ${logged.length} of ${daysInRange} days, so intake numbers are rough.`);

  /* ---------- Summary ---------- */
  const confidence: Confidence = weekWeighIns >= 5 && logged.length >= 5 ? 'high' : weekWeighIns >= 3 && logged.length >= 3 ? 'medium' : 'low';
  const trendText = changeKg !== undefined ? `${formatSigned(changeKg, 1)} kg trend: ${STATUS_TEXT[status]}` : STATUS_TEXT.unknown;
  const summary = `${weekSessions.length}/${input.plannedSessions} sessions, ${prs.length} PR${prs.length === 1 ? '' : 's'}, ${trendText}.`;

  return {
    weekStart: dayKey(weekStart),
    weekEnd: dayKey(sunday),
    complete,
    summary,
    confidence,
    intake: {
      loggedDays: logged.length,
      daysInRange,
      ...(avgKcal !== undefined && { avgKcal: Math.round(avgKcal) }),
      ...(avgProtein !== undefined && { avgProtein: Math.round(avgProtein) }),
      targetKcal,
      targetProtein,
    },
    weight: {
      ...(startPoint && { startTrend: startPoint.trend }),
      ...(endPoint && { endTrend: endPoint.trend }),
      ...(changeKg !== undefined && { changeKg }),
      ...(ratePct !== undefined && { ratePct }),
      targetKg,
      targetPct,
      status,
      weighIns: weekWeighIns,
    },
    sessions: { done: weekSessions.length, planned: input.plannedSessions, names: weekSessions.map((s) => s.dayName) },
    prs,
    volume: { rows, ...regions },
    cardio: { ...cardio, targetSessions: config.cardio.weeklySessions, targetMinutes: config.cardio.weeklyMinutes },
    checkIns: {
      days: checks.length,
      ...(avgSleep !== undefined && { avgSleep }),
      ...(avgSteps !== undefined && { avgSteps }),
      ...(avgEnergy !== undefined && { avgEnergy }),
      creatineDays: checks.filter((c) => c.creatine).length,
    },
    calories: { fromKcal: baseKcal, toKcal, changed, text: calorieText, ...(rec && { recommendation: rec }) },
    notes,
  };
}

