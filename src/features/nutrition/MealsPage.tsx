import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { allMeals, deleteMeal, logMeal, resolveMeal, updateMeal } from '../../db/nutritionRepo';
import type { SavedMeal } from '../../db/types';
import { formatNumber, formatTime } from '../../lib/format';
import { Button, Card, Empty, Input, PageHeader } from '../../ui/kit';

/** Manage saved meals: log, favourite (shows as a one-tap button on Food), rename, remove items, delete. */
export function MealsPage(): ReactNode {
  const navigate = useNavigate();
  const meals = useLiveQuery(async () => {
    const list = await allMeals();
    return Promise.all(list.map(async (m) => ({ meal: m, ...(await resolveMeal(m)) })));
  }, []);
  const [status, setStatus] = useState('');

  return (
    <div className="pb-dock">
      <PageHeader title="Saved meals" right={<Button variant="ghost" onClick={() => navigate('/food')}>Done</Button>} />
      <div className="space-y-3 px-4">
        <p className="text-sm text-muted">★ favourites appear as one-tap buttons on the Food screen. To save a new meal, log it once, then tap "Save as meal" under it.</p>
        {status && <p className="text-sm text-accent">{status}</p>}
        {!meals && <Empty>Loading…</Empty>}
        {meals?.length === 0 && <Empty>No saved meals yet.</Empty>}
        {meals?.map(({ meal, items, totals, missing }) => (
          <MealEditor
            key={meal.id}
            meal={meal}
            summary={`${totals.kcal} kcal · ${formatNumber(totals.protein, 0)} P · ${formatNumber(totals.carbs, 0)} C · ${formatNumber(totals.fat, 0)} F`}
            itemNames={meal.items.map((it) => (it.kind === 'manual' ? it.name : (items.find((r) => r.item === it)?.name ?? 'Deleted food')))}
            missing={missing}
            onLog={() => {
              const now = new Date();
              void logMeal(meal, now).then((r) => setStatus(`Logged ${meal.name} at ${formatTime(now)} (${r.entries.length} items).`));
            }}
          />
        ))}
      </div>
    </div>
  );
}

function MealEditor({
  meal,
  summary,
  itemNames,
  missing,
  onLog,
}: {
  meal: SavedMeal;
  summary: string;
  itemNames: string[];
  missing: number;
  onLog: () => void;
}): ReactNode {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(meal.name);
  const [confirm, setConfirm] = useState(false);

  return (
    <Card className="space-y-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <button type="button" className="min-h-11 text-left" onClick={() => void updateMeal(meal.id, { favourite: !meal.favourite })} aria-label="Toggle favourite">
          <span className={meal.favourite ? 'text-warn' : 'text-muted'}>{meal.favourite ? '★' : '☆'}</span> <span className="font-semibold">{meal.name}</span>
        </button>
        <Button variant="primary" className="shrink-0" onClick={onLog}>
          Log now
        </Button>
      </div>
      <p className="text-xs text-muted">{summary}</p>
      {missing > 0 && <p className="text-xs text-warn">{missing} item(s) use a deleted food and will be skipped.</p>}
      {editing ? (
        <div className="space-y-2">
          <Input aria-label="Meal name" value={name} onChange={(e) => setName(e.target.value)} />
          <ul className="divide-y divide-line">
            {meal.items.map((it, i) => (
              <li key={i} className="flex min-h-11 items-center justify-between text-sm">
                <span>
                  {itemNames[i]}
                  {it.kind === 'food' && <span className="text-muted"> · {formatNumber(it.grams, 0)} g</span>}
                </span>
                <button
                  type="button"
                  className="min-h-11 min-w-11 text-muted"
                  aria-label={`Remove ${itemNames[i]}`}
                  onClick={() => void updateMeal(meal.id, { items: meal.items.filter((_, j) => j !== i) })}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="primary"
              onClick={() => {
                void updateMeal(meal.id, { name: name.trim() || meal.name });
                setEditing(false);
              }}
            >
              Save
            </Button>
            {confirm ? (
              <Button variant="danger" onClick={() => void deleteMeal(meal.id)}>
                Tap to delete
              </Button>
            ) : (
              <Button onClick={() => setConfirm(true)}>Delete meal</Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-end justify-between gap-2">
          <p className="min-w-0 truncate text-xs text-muted">{itemNames.join(', ')}</p>
          <Button variant="ghost" className="shrink-0 text-sm" onClick={() => setEditing(true)}>
            Edit
          </Button>
        </div>
      )}
    </Card>
  );
}
