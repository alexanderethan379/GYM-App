import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useCoachConfig, useProfile } from '../../app/hooks';
import { DEFAULT_COACH_CONFIG, setOverride, type CoachConfigOverrides } from '../../coach/config';
import { clearCalorieTarget } from '../../db/coachRepo';
import { updateProfile } from '../../db/repo';
import { MUSCLE_LABELS, type Muscle } from '../../domain/muscles';
import { formatDate, formatThousands } from '../../lib/format';
import { Button, Card, Empty, Input, PageHeader } from '../../ui/kit';
import { useMacroTargets } from '../nutrition/useNutrition';

const SECTIONS: { key: keyof typeof DEFAULT_COACH_CONFIG; title: string; note?: string }[] = [
  { key: 'mealTiming', title: 'Training window after meals', note: 'Windows are minutes after the meal ends.' },
  { key: 'meals', title: 'Next meal and end of day' },
  { key: 'adaptive', title: 'Adaptive calories' },
  { key: 'cardio', title: 'Cardio target' },
  { key: 'recovery', title: 'Recovery and steps' },
  { key: 'body', title: 'Bodyweight' },
  { key: 'measurements', title: 'Measurements', note: 'Waist rising faster than weight suggests too much fat gain.' },
  { key: 'review', title: 'Weekly review' },
  { key: 'nudges', title: 'Reminders' },
  { key: 'training', title: 'Training and volume' },
  { key: 'progression', title: 'Auto-progression', note: 'Weight jumps per equipment are in Settings › Progression increments.' },
  { key: 'deload', title: 'Deload detection and deload weeks' },
  { key: 'nutrition', title: 'Macros' },
  { key: 'guardrails', title: 'Guardrails', note: 'These protect you: the coach never suggests eating below BMR, a bigger deficit, or faster loss.' },
];

/** Plain-English labels for every threshold. Anything missing falls back to its key. */
const LABELS: Record<string, string> = {
  'mealTiming.largeMealCarbsG': 'Large meal: carbs from (g)',
  'mealTiming.largeMealKcal': 'Large meal: kcal from',
  'mealTiming.largeMealFatG': 'Large meal: fat from (g)',
  'mealTiming.moderateMealCarbsG': 'Moderate meal: carbs from (g)',
  'mealTiming.smallSnackMaxFatG': 'Small snack: max fat (g)',
  'mealTiming.smallSnackMaxFibreG': 'Small snack: max fibre (g)',
  'mealTiming.largeWindowMin': 'After a large meal (min)',
  'mealTiming.moderateWindowMin': 'After a moderate meal (min)',
  'mealTiming.smallWindowMin': 'After a small snack (min)',
  'mealTiming.fastedHours': 'Fasted after (h)',
  'mealTiming.preWorkoutCarbsG': 'Pre-workout fast carbs (g)',
  'mealTiming.preWorkoutLeadMin': 'Pre-workout snack lead (min)',
  'mealTiming.sessionMinutes': 'Session length (min)',
  'mealTiming.finishBeforeBedMin': 'Finish before bed (min)',
  'meals.proteinPerFeedGPerKg': 'Protein per feed (g/kg)',
  'meals.minFeedProteinG': 'Counts as a feed from (g protein)',
  'meals.feedGapHours': 'Hours between feeds',
  'meals.feedsPerDay': 'Feeds per day',
  'meals.postWorkoutEatWithinMin': 'Eat within, after training (min)',
  'meals.postWorkoutCarbsGPerKg': 'Post-workout carbs (g/kg)',
  'meals.endOfDayHours': 'End-of-day check from (h before bed)',
  'meals.proteinShortfallMinG': 'Flag protein short by (g)',
  'meals.kcalShortfallMin': 'Flag kcal short by',
  'adaptive.minDays': 'Days of data needed',
  'adaptive.minLoggedDays': 'Logged days needed',
  'adaptive.minLoggedDayKcal': 'A day counts as logged from (kcal)',
  'adaptive.kcalPerKg': 'kcal per kg of bodyweight',
  'adaptive.tolerancePctPerWeek': 'No change within ± (%/week)',
  'adaptive.smallStepKcal': 'Small step (kcal)',
  'adaptive.largeStepKcal': 'Large step (kcal)',
  'adaptive.adherenceKcal': 'Hold if intake off target by (kcal)',
  'adaptive.cooldownDays': 'Days between changes',
  'cardio.weeklySessions': 'Sessions per week',
  'cardio.weeklyMinutes': 'Minutes per week',
  'cardio.sessionMinutes': 'Planned session length (min)',
  'cardio.maxPerDay': 'Max sessions per day',
  'cardio.maxHrBase': 'Max HR = this − age',
  'cardio.zone2PctMaxHr': 'Zone 2 (% of max HR)',
  'recovery.repDropExercises': 'Fatigue: exercises with fewer reps',
  'recovery.poorSleepHours': 'Poor sleep under (h)',
  'recovery.minStepDays': 'Steps: days of data needed',
  'measurements.minDaysBetween': 'Compare waist over at least (days)',
  'measurements.minWaistChangeCm': 'Ignore waist changes under (cm)',
  'review.readyFromHour': 'Sunday review ready from (hour)',
  'nudges.weighInUntilHour': 'Weigh-in nudge until (hour)',
  'body.trendWindowDays': 'Trend window (days)',
  'body.targetGainPctPerWeek': 'Target gain (%/week)',
  'body.gainBandPctPerWeek': 'Allowed target range (%/week)',
  'body.suddenJumpKg': 'Flag day-to-day change over (kg)',
  'body.minWeighInsForRate': 'Weigh-ins before rate is trusted',
  'training.stallSessions': 'Stall after (sessions)',
  'training.hardSetMaxRir': 'Hard set: RIR at most',
  'training.secondaryMuscleWeight': 'Secondary muscle counts as',
  'training.defaultVolumeTarget': 'Weekly sets per muscle',
  'training.priorityVolumeTarget': 'Weekly sets, priority muscles',
  'training.maxUpperToLowerRatio': 'Flag upper:lower ratio above',
  'nutrition.proteinGPerKg': 'Protein (g/kg)',
  'nutrition.fatMinGPerKg': 'Min fat (g/kg)',
  'nutrition.fatPctOfKcal': 'Fat share of kcal (0–1)',
  'nutrition.surplusKcal': 'Lean-bulk surplus (kcal)',
  'nutrition.trainingDayExtraCarbsG': 'Training day carbs +g',
  'nutrition.restDayCarbReductionG': 'Rest day carbs −g',
  'nutrition.mealGapMinutes': 'Entries within (min) are one meal',
  'progression.bigJumpExtraReps': 'Double jump when every set beats the top by (reps)',
  'deload.recentDays': 'Judge lifts over the last (days)',
  'deload.baselineDays': '…against the (days) before',
  'deload.minLifts': 'Lifts with data needed',
  'deload.stalledShare': 'Share flat or down to flag (0–1)',
  'deload.progressPct': 'Counts as progress above (%)',
  'deload.dropPct': 'Counts as a drop below (−%)',
  'deload.cooldownWeeks': 'Weeks between deload flags',
  'deload.loadPct': 'Deload weight (% of normal)',
  'deload.setReduction': 'Deload: sets fewer per exercise',
  'deload.lengthDays': 'Deload length (days)',
  'guardrails.maxDeficitKcal': 'Max deficit (kcal/day)',
  'guardrails.maxLossPctPerWeek': 'Max loss (%/week)',
};

type Value = number | { min: number; max: number } | Record<string, unknown>;

function isRange(v: unknown): v is { min: number; max: number } {
  return typeof v === 'object' && v !== null && 'min' in v && 'max' in v && Object.keys(v).length === 2;
}

export function CoachSettingsPage(): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  const targets = useMacroTargets(new Date());
  if (!profile) return <Empty>Loading…</Empty>;
  const overrides = profile.coachOverrides;

  const save = (path: string[], raw: string): void => {
    const n = Number(raw.replace(',', '.'));
    if (raw.trim() === '' || !Number.isFinite(n) || n < 0) return;
    const def = path.reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], DEFAULT_COACH_CONFIG);
    void updateProfile({ coachOverrides: setOverride(overrides, path, def === n ? undefined : n) });
  };
  const resetSection = (key: string): void => {
    const next: CoachConfigOverrides = { ...overrides };
    delete (next as Record<string, unknown>)[key];
    void updateProfile({ coachOverrides: next });
  };

  const history = profile.calorieHistory ?? [];
  return (
    <div className="pb-dock">
      <PageHeader
        title="Coach settings"
        right={
          <Link to="/settings" className="flex min-h-11 items-center text-sm text-accent">
            Done
          </Link>
        }
      />
      <div className="space-y-4 px-4">
        <Card className="space-y-2">
          <h2 className="font-semibold">Calorie target</h2>
          <p className="text-sm">
            {profile.calorieTargetKcal !== undefined ? (
              <>
                Base target <strong>{formatThousands(profile.calorieTargetKcal)} kcal</strong>, set by the coach on {formatDate(profile.calorieTargetSetAt ?? profile.updatedAt)}.
              </>
            ) : (
              <>Using the starting formula: BMR × activity factor + {config.nutrition.surplusKcal} kcal{targets ? ` (${formatThousands(targets.maintenance + config.nutrition.surplusKcal)} kcal)` : ''}.</>
            )}{' '}
            Carbs then shift for training and rest days.
          </p>
          {history.length > 0 && (
            <ul className="space-y-1 text-xs text-muted">
              {history
                .slice(-5)
                .reverse()
                .map((h) => (
                  <li key={h.at}>
                    {formatDate(h.at)}: {formatThousands(h.fromKcal)} → {formatThousands(h.toKcal)} kcal
                  </li>
                ))}
            </ul>
          )}
          {profile.calorieTargetKcal !== undefined && (
            <Button variant="ghost" className="w-full" onClick={() => void clearCalorieTarget()}>
              Go back to the starting formula
            </Button>
          )}
        </Card>

        {SECTIONS.map((section) => {
          const changed = overrides !== undefined && (overrides as Record<string, unknown>)[section.key] !== undefined;
          return (
            <Card key={section.key} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{section.title}</h2>
                {changed && (
                  <button type="button" className="min-h-11 text-sm text-accent" onClick={() => resetSection(section.key)}>
                    Reset
                  </button>
                )}
              </div>
              {section.note && <p className="text-xs text-muted">{section.note}</p>}
              <Fields
                path={[section.key]}
                value={config[section.key] as Record<string, Value>}
                defaults={DEFAULT_COACH_CONFIG[section.key] as Record<string, Value>}
                onSave={save}
              />
            </Card>
          );
        })}
        <p className="pb-4 text-center text-xs text-muted">Changes apply straight away. Guidance, not medical advice.</p>
      </div>
    </div>
  );
}

function Fields({
  path,
  value,
  defaults,
  onSave,
}: {
  path: string[];
  value: Record<string, Value>;
  defaults: Record<string, Value>;
  onSave: (path: string[], raw: string) => void;
}): ReactNode {
  return (
    <div className="space-y-2">
      {Object.entries(value).map(([key, v]) => {
        const p = [...path, key];
        const id = p.join('.');
        const label = LABELS[id] ?? (MUSCLE_LABELS[key as Muscle] ? `${MUSCLE_LABELS[key as Muscle]} (sets/week)` : key);
        const def = defaults?.[key];
        if (typeof v === 'number') {
          return (
            <Row key={`${id}:${v}`} label={label} changed={def !== v}>
              <div className="w-24 shrink-0">
                <Input inputMode="decimal" className="text-right" defaultValue={v} aria-label={label} onBlur={(e) => onSave(p, e.target.value)} />
              </div>
            </Row>
          );
        }
        if (isRange(v)) {
          const d = isRange(def) ? def : undefined;
          return (
            <Row key={`${id}:${v.min}:${v.max}`} label={label} changed={!d || d.min !== v.min || d.max !== v.max}>
              <div className="flex w-44 shrink-0 items-center gap-1">
                <Input inputMode="decimal" className="text-right" defaultValue={v.min} aria-label={`${label} from`} onBlur={(e) => onSave([...p, 'min'], e.target.value)} />
                <span className="text-muted">–</span>
                <Input inputMode="decimal" className="text-right" defaultValue={v.max} aria-label={`${label} to`} onBlur={(e) => onSave([...p, 'max'], e.target.value)} />
              </div>
            </Row>
          );
        }
        if (typeof v === 'object' && v !== null) {
          return (
            <details key={id} className="rounded-xl border border-line p-2">
              <summary className="min-h-11 cursor-pointer py-2 text-sm">Per-muscle weekly set targets</summary>
              <Fields path={p} value={v as Record<string, Value>} defaults={(def ?? {}) as Record<string, Value>} onSave={onSave} />
            </details>
          );
        }
        return null;
      })}
    </div>
  );
}

function Row({ label, changed, children }: { label: string; changed: boolean; children: ReactNode }): ReactNode {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className={`text-sm ${changed ? 'text-accent' : ''}`}>{label}</span>
      {children}
    </label>
  );
}
