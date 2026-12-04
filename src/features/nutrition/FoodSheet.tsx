import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../../db/db';
import { logFood, toggleFavourite } from '../../db/nutritionRepo';
import type { Food, FoodEntry } from '../../db/types';
import { formatNumber } from '../../lib/format';
import { Badge, Button } from '../../ui/kit';
import { Sheet } from '../../ui/Sheet';
import { defaultQuantity, parseAmount, QuantityPicker, quantityPreview, type QuantityState } from './QuantityPicker';

const SOURCE_LABEL: Record<Food['source'], string> = {
  custom: 'My food',
  openfoodfacts: 'Open Food Facts',
  generic: 'Generic (check your packet)',
};

/** Pick an amount and log a food. Warnings from a lookup are shown before logging. */
export function FoodSheet({
  foodId,
  at,
  warnings = [],
  onClose,
  onLogged,
}: {
  foodId: string;
  at: Date;
  warnings?: string[];
  onClose: () => void;
  onLogged: (e: FoodEntry) => void;
}): ReactNode {
  const food = useLiveQuery(() => db.foods.get(foodId), [foodId]);
  const [qty, setQty] = useState<QuantityState | null>(null);
  const [error, setError] = useState('');
  if (!food) return null;
  const value = qty ?? defaultQuantity(food);
  const preview = quantityPreview(food, value);
  const p = food.per100g;

  return (
    <Sheet title={food.name} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {food.brand && <span>{food.brand}</span>}
          <Badge tone="muted">{SOURCE_LABEL[food.source]}</Badge>
          {food.packLabel && <span>Pack {food.packLabel}</span>}
        </div>
        <p className="text-xs text-muted">
          Per 100 g: {p.kcal} kcal · {formatNumber(p.protein)} P · {formatNumber(p.carbs)} C · {formatNumber(p.fat)} F
          {p.fibre !== undefined && ` · ${formatNumber(p.fibre)} fibre`}
        </p>
        {warnings.length > 0 && (
          <div className="rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm text-warn">
            <p className="font-semibold">Check before logging</p>
            <ul className="list-disc pl-5">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}
        <QuantityPicker food={food} value={value} onChange={setQty} />
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button
          variant="primary"
          className="w-full text-lg"
          disabled={'error' in preview}
          onClick={() =>
            void logFood(food, { amount: parseAmount(value.amount), unit: value.unit }, at).then((r) => (r.ok ? onLogged(r.value) : setError(r.error)))
          }
        >
          Log it
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="ghost" className="text-sm" onClick={() => void toggleFavourite(food.id)}>
            {food.favourite ? '★ Favourite' : '☆ Add to favourites'}
          </Button>
          <Link to={`/food/edit/${food.id}`} className="flex min-h-12 items-center justify-center rounded-xl text-sm text-accent">
            Edit food
          </Link>
        </div>
      </div>
    </Sheet>
  );
}
