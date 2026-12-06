import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { changeTag, nextTarget } from '../../coach/rules/autoProgression';
import { useActiveDeload, useCoachConfig } from '../../app/hooks';
import { parseSets, describeSets, type ParseResult } from '../../domain/parser';
import { addSets, deleteSet, exerciseHistory, updateSet } from '../../db/repo';
import type { Exercise, Profile, ProgrammeExercise, WorkoutSet } from '../../db/types';
import { formatDuration, formatShortDay } from '../../lib/format';
import { Badge, Button, Input } from '../../ui/kit';
import { PlateCalculator } from './PlateCalculator';
import { useRestTimer } from './RestTimer';
import { effortText, setsText, setText } from './format';

interface Props {
  sessionId: string;
  exercise: Exercise;
  slot?: ProgrammeExercise;
  sets: WorkoutSet[];
  profile: Profile;
}

export function ExerciseLogCard({ sessionId, exercise, slot, sets, profile }: Props): ReactNode {
  const timer = useRestTimer();
  const config = useCoachConfig();
  const deload = useActiveDeload();
  const [text, setText_] = useState('');
  const [showPlates, setShowPlates] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const history = useLiveQuery(() => exerciseHistory(exercise.id), [exercise.id]);
  const previous = useMemo(
    () => history?.filter((h) => h.sessionId !== sessionId && h.at < (sets[0]?.at ?? '9999')).at(-1),
    [history, sessionId, sets],
  );
  const lastWorking = previous?.sets.filter((s) => !s.isWarmup) ?? [];

  const repMin = slot?.repMin ?? 5;
  const repMax = slot?.repMax ?? 9;
  const plannedSets = slot?.sets ?? 2;
  const restSec = slot?.restSec ?? profile.defaultRestSec;

  const target = nextTarget(
    { repMin, repMax, plannedSets, incrementKg: profile.incrementKg[exercise.equipment], last: previous, deload: !!deload },
    config,
  );
  const tag = target && changeTag(target);

  const parsed: ParseResult | null = text.trim() ? parseSets(text) : null;
  const working = sets.filter((s) => !s.isWarmup);
  const done = working.length >= plannedSets;

  // One-tap repeat: the last set logged today, otherwise the matching set from last time.
  const repeatSource = sets.at(-1) ?? lastWorking[Math.min(sets.length, lastWorking.length - 1)];

  async function log(parsedSets: Parameters<typeof addSets>[2]): Promise<void> {
    await addSets(sessionId, exercise.id, parsedSets);
    setText_('');
    timer.start(restSec);
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-4">
      <header className="flex items-start justify-between gap-2">
        <div>
          <Link to={`/exercise/${exercise.id}`} className="text-lg font-semibold underline-offset-4 active:underline">
            {exercise.name}
          </Link>
          <p className="text-sm text-muted">
            {plannedSets} × {repMin}–{repMax}
            {slot ? ` · RIR ${slot.targetRir}` : ''} · rest {formatDuration(restSec)}
            {exercise.equipment === 'dumbbell' ? ' · kg per dumbbell' : ''}
          </p>
        </div>
        <Badge tone={done ? 'accent' : 'muted'}>
          {working.length}/{plannedSets}
        </Badge>
      </header>

      {previous && (
        <p className="mt-2 text-sm">
          <span className="text-muted">Last ({formatShortDay(previous.at)}): </span>
          {setsText(lastWorking)}
        </p>
      )}
      {target && (
        <div className={`mt-2 flex items-center gap-3 rounded-xl border px-3 py-2 ${target.kind === 'deload' ? 'border-info/40 bg-info/10' : target.kind === 'add-weight' ? 'border-accent/40 bg-accent/10' : 'border-line bg-surface-2'}`}>
          <div className="min-w-0 flex-1">
            <p className="eyebrow flex items-center gap-2">
              {target.kind === 'deload' ? 'Deload target' : 'Target today'}
              {tag && <span className={`num normal-case tracking-normal ${target.changeKg < 0 ? 'text-info' : 'text-accent'}`}>{tag}</span>}
            </p>
            <p className="num truncate text-base font-semibold">{target.label}</p>
            <p className="truncate text-xs text-muted">{target.reason}</p>
          </div>
          {working.length === 0 && (
            <button
              type="button"
              className="min-h-11 shrink-0 rounded-lg border border-accent/50 px-3 text-sm font-semibold text-accent active:bg-accent/15"
              onClick={() => setText_(target.quickEntry)}
            >
              Use
            </button>
          )}
        </div>
      )}

      {sets.length > 0 && (
        <ol className="mt-3 space-y-1">
          {sets.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-3 rounded-lg bg-surface-2 px-3 text-left"
                onClick={() => setEditing(editing === s.id ? null : s.id)}
              >
                <span className="w-5 text-muted">{s.isWarmup ? 'W' : i + 1}</span>
                <span className="flex-1 font-medium">{setText(s)}</span>
                <span className="text-sm text-muted">{effortText(s)}</span>
              </button>
              {editing === s.id && <SetEditor set={s} onClose={() => setEditing(null)} />}
            </li>
          ))}
        </ol>
      )}

      <div className="mt-3 space-y-2">
        {repeatSource && (
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => void log([{ reps: repeatSource.reps, load: repeatSource.load }])}
          >
            + {setText(repeatSource)}
          </Button>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (parsed?.ok) void log(parsed.sets);
          }}
        >
          <Input
            value={text}
            onChange={(e) => setText_(e.target.value)}
            placeholder={exercise.bodyweight ? 'bw x 12, +10kg x 8' : '2x8 @ 60 · 60kg 8, 7'}
            enterKeyHint="done"
            autoCapitalize="off"
            autoCorrect="off"
          />
          <Button type="submit" variant="primary" disabled={!parsed?.ok} className="shrink-0">
            {parsed?.ok ? `Log ${parsed.sets.length}` : 'Log'}
          </Button>
        </form>
        {parsed && (
          <div className="text-sm" aria-live="polite">
            {parsed.ok ? (
              <>
                <p>
                  <span className="text-muted">Will log: </span>
                  <strong>{describeSets(parsed.sets)}</strong>
                  {effortText(parsed.sets[0]!) && <span className="text-muted"> · {effortText(parsed.sets[0]!)}</span>}
                </p>
                {parsed.warnings.map((w) => (
                  <p key={w} className="text-warn">
                    {w}
                  </p>
                ))}
              </>
            ) : (
              <p className="text-warn">{parsed.error}</p>
            )}
          </div>
        )}
        {exercise.equipment === 'barbell' && (
          <button type="button" className="min-h-10 text-sm text-accent" onClick={() => setShowPlates((v) => !v)}>
            {showPlates ? 'Hide plates' : 'Plate calculator'}
          </button>
        )}
        {showPlates && (
          <PlateCalculator
            {...(repeatSource?.load.kind === 'kg' && { initialKg: repeatSource.load.kg })}
            barKg={profile.barKg}
            plates={profile.platesKg}
          />
        )}
      </div>
    </article>
  );
}

function SetEditor({ set, onClose }: { set: WorkoutSet; onClose: () => void }): ReactNode {
  const [reps, setReps] = useState(String(set.reps));
  const [weight, setWeight] = useState(
    set.load.kind === 'kg' ? String(set.load.kg) : set.load.kind === 'bodyweight-plus' ? `+${set.load.addedKg}` : 'bw',
  );
  const [rir, setRir] = useState(set.rir !== undefined ? String(set.rir) : '');
  const [rpe, setRpe] = useState(set.rpe !== undefined ? String(set.rpe) : '');
  const [notes, setNotes] = useState(set.notes ?? '');
  const [warmup, setWarmup] = useState(!!set.isWarmup);

  const parsed = parseSets(`${weight.includes('kg') || weight.startsWith('+') || weight === 'bw' ? weight : `${weight}kg`} x ${reps}`);

  async function save(): Promise<void> {
    if (!parsed.ok) return;
    const first = parsed.sets[0]!;
    await updateSet(set.id, {
      reps: first.reps,
      load: first.load,
      isWarmup: warmup,
      notes: notes.trim() || undefined,
      rir: rir === '' ? undefined : Number(rir),
      rpe: rpe === '' ? undefined : Number(rpe),
    });
    onClose();
  }

  return (
    <div className="mt-1 space-y-2 rounded-lg border border-line p-3">
      <div className="grid grid-cols-4 gap-2">
        <label className="col-span-2 text-xs text-muted">
          Weight (kg, bw, +10)
          <Input value={weight} onChange={(e) => setWeight(e.target.value)} inputMode="decimal" />
        </label>
        <label className="text-xs text-muted">
          Reps
          <Input value={reps} onChange={(e) => setReps(e.target.value)} inputMode="numeric" />
        </label>
        <label className="text-xs text-muted">
          RIR
          <Input value={rir} onChange={(e) => setRir(e.target.value)} inputMode="numeric" placeholder="–" />
        </label>
        <label className="col-span-1 text-xs text-muted">
          RPE
          <Input value={rpe} onChange={(e) => setRpe(e.target.value)} inputMode="decimal" placeholder="–" />
        </label>
        <label className="col-span-3 text-xs text-muted">
          Notes
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" checked={warmup} onChange={(e) => setWarmup(e.target.checked)} className="size-5" />
        Warm-up set (not counted)
      </label>
      {!parsed.ok && <p className="text-sm text-warn">Check the weight and reps.</p>}
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" onClick={() => void save()} disabled={!parsed.ok}>
          Save
        </Button>
        <Button variant="danger" onClick={() => void deleteSet(set.id).then(onClose)}>
          Delete
        </Button>
      </div>
    </div>
  );
}
