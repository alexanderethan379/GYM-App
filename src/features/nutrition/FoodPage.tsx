import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { allMeals, deleteEntry, logMeal, mealItemsFromEntries, restoreEntry, saveMeal } from '../../db/nutritionRepo';
import type { FoodEntry } from '../../db/types';
import { groupIntoMeals, mealLabel, sumMacros, type MealGroup } from '../../domain/nutrition';
import { addDays, defaultEntryTime, parseDayKey, startOfDay } from '../../lib/dates';
import { dayKey, formatDate, formatNumber, formatShortDay, formatTime } from '../../lib/format';
import { useCoachConfig } from '../../app/hooks';
import { Badge, Button, Card, Empty, Input, PageHeader } from '../../ui/kit';
import { EntrySheet } from './EntrySheet';
import { MacroBars } from './MacroBars';
import { useDayEntries, useMacroTargets } from './useNutrition';

export function useSelectedDay(): [Date, (d: Date) => void] {
  const [params, setParams] = useSearchParams();
  const day = parseDayKey(params.get('day')) ?? startOfDay(new Date());
  return [day, (d: Date) => setParams(dayKey(d) === dayKey(new Date()) ? {} : { day: dayKey(d) }, { replace: true })];
}

export function FoodPage(): ReactNode {
  const navigate = useNavigate();
  const config = useCoachConfig();
  const [day, setDay] = useSelectedDay();
  const entries = useDayEntries(day);
  const targets = useMacroTargets(day);
  const meals = useLiveQuery(() => allMeals(), []);
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const [showWhy, setShowWhy] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const isToday = dayKey(day) === dayKey(new Date());

  const addUrl = (at?: string): string => {
    const p = new URLSearchParams({ day: dayKey(day) });
    if (at) p.set('at', at);
    return `/food/add?${p.toString()}`;
  };

  if (!entries || !targets) return <Empty>Loading…</Empty>;
  const totals = sumMacros(entries);
  const groups = groupIntoMeals(entries, config.nutrition.mealGapMinutes);
  const quickMeals = (meals ?? []).filter((m) => m.favourite).slice(0, 3);

  const flash = (text: string, undo?: () => void): void => {
    setToast({ text, ...(undo && { undo }) });
    window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 6000);
  };

  return (
    <div className="pb-44">
      <PageHeader
        title="Food"
        right={
          <Link to="/food/meals" className="flex min-h-11 items-center text-sm text-accent">
            Saved meals
          </Link>
        }
      />
      <div className="space-y-4 px-4">
        <div className="flex items-center justify-between">
          <button type="button" className="min-h-11 min-w-11 rounded-xl border border-line text-lg" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))}>
            ‹
          </button>
          <div className="text-center">
            <p className="font-semibold">{isToday ? 'Today' : formatShortDay(day)}</p>
            <p className="text-xs text-muted">{formatDate(day)}</p>
          </div>
          <button
            type="button"
            className="min-h-11 min-w-11 rounded-xl border border-line text-lg disabled:opacity-30"
            aria-label="Next day"
            disabled={isToday}
            onClick={() => setDay(addDays(day, 1))}
          >
            ›
          </button>
        </div>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <Badge tone={targets.dayType === 'training' ? 'accent' : 'muted'}>{targets.dayType === 'training' ? 'Training day' : 'Rest day'}</Badge>
            {targets.confidence === 'low' && <Badge tone="warn">Low confidence</Badge>}
          </div>
          <MacroBars totals={totals} targets={targets} />
          <button type="button" className="mt-3 min-h-8 text-sm text-accent" onClick={() => setShowWhy((s) => !s)}>
            {showWhy ? 'Hide reasoning' : 'How are these targets set?'}
          </button>
          {showWhy && (
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted">
              {targets.because.map((b) => (
                <li key={b}>{b}</li>
              ))}
              <li>Starting estimate. From Phase 3 the coach adjusts calories weekly from your intake and trend weight.</li>
            </ul>
          )}
        </Card>

        {quickMeals.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {quickMeals.map((m) => (
              <Button
                key={m.id}
                className="shrink-0 text-sm"
                onClick={() =>
                  void logMeal(m, defaultEntryTime(day, new Date())).then((r) =>
                    flash(
                      `Logged ${m.name}${r.missing ? ` (${r.missing} item${r.missing > 1 ? 's' : ''} skipped: food deleted)` : ''}.`,
                      () => void Promise.all(r.entries.map((e) => deleteEntry(e.id))),
                    ),
                  )
                }
              >
                + {m.name}
              </Button>
            ))}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Meals</h2>
          {groups.length === 0 && <Empty>Nothing logged {isToday ? 'yet today' : 'this day'}.</Empty>}
          {groups.map((g) => (
            <MealCard
              key={g.start}
              group={g}
              onEdit={setEditing}
              onAdd={() => navigate(addUrl(g.end))}
              onSave={async (name) => {
                await saveMeal(name, mealItemsFromEntries(g.entries));
                flash(`Saved "${name}". It's in Saved meals.`);
              }}
            />
          ))}
        </section>
      </div>

      {toast && (
        <div className="fixed inset-x-4 bottom-[calc(var(--dock)+80px)] z-30 mx-auto flex max-w-md items-center justify-between rounded-xl border border-line bg-surface-2 px-4 py-2 text-sm shadow-lg">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              className="min-h-11 px-2 font-semibold text-accent"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-[var(--dock)] z-20 mx-auto max-w-lg px-4 pb-3">
        <Button className="w-full border-accent/40 text-lg font-semibold !text-accent shadow-lg shadow-black/40" onClick={() => navigate(addUrl())}>
          + Add food
        </Button>
      </div>

      {editing && (
        <EntrySheet
          entry={editing}
          onClose={() => setEditing(null)}
          onDeleted={(e) => flash(`Deleted ${e.name}.`, () => void restoreEntry(e.id))}
        />
      )}
    </div>
  );
}

function MealCard({
  group,
  onEdit,
  onAdd,
  onSave,
}: {
  group: MealGroup<FoodEntry>;
  onEdit: (e: FoodEntry) => void;
  onAdd: () => void;
  onSave: (name: string) => Promise<void>;
}): ReactNode {
  const [naming, setNaming] = useState<string | null>(null);
  const t = group.totals;
  const label = mealLabel(new Date(group.start));
  return (
    <Card className="p-3">
      <div className="flex items-baseline justify-between">
        <p className="font-semibold">
          {formatTime(group.start)} <span className="font-normal text-muted">{label}</span>
        </p>
        <p className="text-sm">
          <strong>{t.kcal}</strong> kcal · {formatNumber(t.protein, 0)} g P
        </p>
      </div>
      <p className="text-xs text-muted">
        {formatNumber(t.carbs, 0)} g carbs · {formatNumber(t.fat, 0)} g fat
      </p>
      <ul className="mt-2 divide-y divide-line">
        {group.entries.map((e) => (
          <li key={e.id}>
            <button type="button" className="flex min-h-12 w-full items-center justify-between gap-2 text-left" onClick={() => onEdit(e)}>
              <span className="min-w-0">
                <span className="block truncate">{e.name}</span>
                <span className="text-xs text-muted">
                  {formatTime(e.at)}
                  {e.grams !== undefined && ` · ${formatNumber(e.grams, 0)} g`}
                  {e.source === 'manual' && ' · quick add'}
                </span>
              </span>
              <span className="shrink-0 text-sm">
                {e.kcal} kcal <span className="text-muted">· {formatNumber(e.protein, 0)} P</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {naming === null ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="ghost" className="text-sm" onClick={onAdd}>
            + Add to meal
          </Button>
          <Button variant="ghost" className="text-sm" onClick={() => setNaming(label)}>
            Save as meal
          </Button>
        </div>
      ) : (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void onSave(naming).then(() => setNaming(null));
          }}
        >
          <Input aria-label="Meal name" value={naming} onChange={(e) => setNaming(e.target.value)} autoFocus />
          <Button type="submit" variant="primary" disabled={!naming.trim()}>
            Save
          </Button>
        </form>
      )}
    </Card>
  );
}
