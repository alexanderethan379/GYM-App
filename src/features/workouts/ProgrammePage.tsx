import { useEffect, useState, type ReactNode } from 'react';
import { useActiveProgramme, useExercises } from '../../app/hooks';
import { createExercise, saveProgramme } from '../../db/repo';
import type { Equipment, Programme, ProgrammeDay, ProgrammeExercise } from '../../db/types';
import { MUSCLE_LABELS, MUSCLES, type Muscle } from '../../domain/muscles';
import { newId } from '../../lib/ids';
import { Button, Card, Empty, Input, Label, PageHeader } from '../../ui/kit';

const EQUIPMENT: Equipment[] = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'other'];

export function ProgrammePage(): ReactNode {
  const stored = useActiveProgramme();
  const exercises = useExercises();
  const [draft, setDraft] = useState<Programme | undefined>();
  const [saved, setSaved] = useState(false);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [newExercise, setNewExercise] = useState(false);

  useEffect(() => {
    if (stored && !draft) setDraft(stored);
  }, [stored, draft]);

  if (!draft || !exercises) return <Empty>Loading…</Empty>;

  const update = (fn: (p: Programme) => Programme): void => {
    setDraft((p) => (p ? fn(p) : p));
    setSaved(false);
  };
  const updateDay = (dayId: string, fn: (d: ProgrammeDay) => ProgrammeDay): void =>
    update((p) => ({ ...p, days: p.days.map((d) => (d.id === dayId ? fn(d) : d)) }));
  const updateSlot = (dayId: string, slotId: string, patch: Partial<ProgrammeExercise>): void =>
    updateDay(dayId, (d) => ({ ...d, exercises: d.exercises.map((e) => (e.id === slotId ? { ...e, ...patch } : e)) }));
  const move = (dayId: string, index: number, delta: number): void =>
    updateDay(dayId, (d) => {
      const list = [...d.exercises];
      const [item] = list.splice(index, 1);
      list.splice(Math.max(0, Math.min(list.length, index + delta)), 0, item!);
      return { ...d, exercises: list };
    });

  const sortedExercises = [...exercises.values()].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="pb-40">
      <PageHeader
        title="Programme"
        right={
          <Button variant="primary" disabled={saved} onClick={() => void saveProgramme(draft).then(() => setSaved(true))}>
            {saved ? 'Saved' : 'Save'}
          </Button>
        }
      />
      <div className="space-y-3 px-4">
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2">
            <Label>Name</Label>
            <Input value={draft.name} onChange={(e) => update((p) => ({ ...p, name: e.target.value }))} />
          </label>
          <label>
            <Label>Days / week</Label>
            <Input
              inputMode="numeric"
              value={draft.daysPerWeek}
              onChange={(e) => update((p) => ({ ...p, daysPerWeek: Number(e.target.value) || 0 }))}
            />
          </label>
        </div>

        {draft.days.map((day) => (
          <Card key={day.id}>
            <button
              type="button"
              className="flex min-h-11 w-full items-center justify-between text-left"
              onClick={() => setOpenDay(openDay === day.id ? null : day.id)}
            >
              <span className="text-lg font-semibold">{day.name}</span>
              <span className="text-sm text-muted">
                {day.exercises.length} exercises · {day.exercises.reduce((n, e) => n + e.sets, 0)} sets {openDay === day.id ? '▲' : '▼'}
              </span>
            </button>
            {openDay === day.id && (
              <div className="mt-3 space-y-3">
                <label>
                  <Label>Day name</Label>
                  <Input value={day.name} onChange={(e) => updateDay(day.id, (d) => ({ ...d, name: e.target.value }))} />
                </label>
                {day.exercises.map((slot, i) => (
                  <div key={slot.id} className="rounded-xl border border-line bg-surface-2 p-3">
                    <div className="flex items-center gap-2">
                      <select
                        className="min-h-11 flex-1 rounded-lg border border-line bg-surface px-2"
                        value={slot.exerciseId}
                        onChange={(e) => updateSlot(day.id, slot.id, { exerciseId: e.target.value })}
                      >
                        {sortedExercises.map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.name}
                          </option>
                        ))}
                      </select>
                      <button type="button" aria-label="Move up" className="min-h-11 min-w-11" onClick={() => move(day.id, i, -1)}>
                        ↑
                      </button>
                      <button type="button" aria-label="Move down" className="min-h-11 min-w-11" onClick={() => move(day.id, i, 1)}>
                        ↓
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-5 gap-2">
                      {(
                        [
                          ['sets', 'Sets'],
                          ['repMin', 'Min reps'],
                          ['repMax', 'Max reps'],
                          ['targetRir', 'RIR'],
                          ['restSec', 'Rest s'],
                        ] as const
                      ).map(([key, label]) => (
                        <label key={key} className="text-xs text-muted">
                          {label}
                          <Input
                            inputMode="numeric"
                            className="px-2 text-center"
                            value={slot[key]}
                            onChange={(e) => updateSlot(day.id, slot.id, { [key]: Number(e.target.value) || 0 })}
                          />
                        </label>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="mt-2 min-h-10 text-sm text-danger"
                      onClick={() => updateDay(day.id, (d) => ({ ...d, exercises: d.exercises.filter((e) => e.id !== slot.id) }))}
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <Button
                  className="w-full"
                  onClick={() =>
                    updateDay(day.id, (d) => ({
                      ...d,
                      exercises: [
                        ...d.exercises,
                        { id: newId(), exerciseId: sortedExercises[0]!.id, sets: 2, repMin: 6, repMax: 10, targetRir: 1, restSec: 120 },
                      ],
                    }))
                  }
                >
                  + Add exercise to {day.name}
                </Button>
                {draft.days.length > 1 && (
                  <button
                    type="button"
                    className="min-h-10 text-sm text-danger"
                    onClick={() => update((p) => ({ ...p, days: p.days.filter((d) => d.id !== day.id) }))}
                  >
                    Delete this day
                  </button>
                )}
              </div>
            )}
          </Card>
        ))}

        <Button
          className="w-full"
          onClick={() =>
            update((p) => ({ ...p, days: [...p.days, { id: newId(), name: `Day ${p.days.length + 1}`, focus: 'other', exercises: [] }] }))
          }
        >
          + Add day
        </Button>
        {newExercise ? (
          <NewExerciseForm onDone={() => setNewExercise(false)} />
        ) : (
          <Button variant="ghost" className="w-full" onClick={() => setNewExercise(true)}>
            Create a new exercise
          </Button>
        )}
      </div>
    </div>
  );
}

function NewExerciseForm({ onDone }: { onDone: () => void }): ReactNode {
  const [name, setName] = useState('');
  const [equipment, setEquipment] = useState<Equipment>('machine');
  const [primary, setPrimary] = useState<Muscle[]>([]);
  const [secondary, setSecondary] = useState<Muscle[]>([]);
  const toggle = (list: Muscle[], set: (m: Muscle[]) => void, m: Muscle): void =>
    set(list.includes(m) ? list.filter((x) => x !== m) : [...list, m]);

  return (
    <Card className="space-y-3">
      <label>
        <Label>Exercise name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        <Label>Equipment</Label>
        <select
          className="min-h-12 w-full rounded-xl border border-line bg-surface-2 px-3"
          value={equipment}
          onChange={(e) => setEquipment(e.target.value as Equipment)}
        >
          {EQUIPMENT.map((e) => (
            <option key={e}>{e}</option>
          ))}
        </select>
      </label>
      {(
        [
          ['Primary muscles (1 set each)', primary, setPrimary],
          ['Secondary muscles (half a set)', secondary, setSecondary],
        ] as const
      ).map(([label, list, set]) => (
        <div key={label}>
          <Label>{label}</Label>
          <div className="flex flex-wrap gap-1.5">
            {MUSCLES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => toggle(list, set, m)}
                className={`min-h-9 rounded-full border px-3 text-sm ${list.includes(m) ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted'}`}
              >
                {MUSCLE_LABELS[m]}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Button
          variant="primary"
          className="flex-1"
          disabled={!name.trim() || primary.length === 0}
          onClick={() =>
            void createExercise({
              name: name.trim(),
              equipment,
              primaryMuscles: primary,
              secondaryMuscles: secondary,
              ...(equipment === 'bodyweight' && { bodyweight: true }),
            }).then(onDone)
          }
        >
          Create
        </Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </Card>
  );
}
