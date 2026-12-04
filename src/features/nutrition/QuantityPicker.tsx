import type { ReactNode } from 'react';
import type { Food } from '../../db/types';
import { gramsFor, macrosForGrams, type Macros, type QuantityUnit } from '../../domain/nutrition';
import { formatNumber } from '../../lib/format';
import { Input, Label } from '../../ui/kit';

export interface QuantityState {
  amount: string;
  unit: QuantityUnit;
}

export function unitOptions(food: Food): { unit: QuantityUnit; label: string }[] {
  const out: { unit: QuantityUnit; label: string }[] = [{ unit: 'g', label: 'grams' }];
  if (food.servingG) out.push({ unit: 'serving', label: food.servingLabel ? `serving: ${food.servingLabel}` : `serving (${food.servingG} g)` });
  if (food.unitG) out.push({ unit: 'unit', label: `${food.unitLabel ?? 'unit'} (${food.unitG} g)` });
  return out;
}

export function defaultQuantity(food: Food): QuantityState {
  if (food.lastQuantity) return { amount: String(food.lastQuantity.amount), unit: food.lastQuantity.unit };
  if (food.servingG) return { amount: '1', unit: 'serving' };
  if (food.unitG) return { amount: '1', unit: 'unit' };
  return { amount: '100', unit: 'g' };
}

export function parseAmount(s: string): number {
  return Number(s.replace(',', '.'));
}

/** Live result of the picker: grams + macros, or the reason it can't be calculated. */
export function quantityPreview(food: Food, q: QuantityState): { grams: number; macros: Macros } | { error: string } {
  const g = gramsFor(food, { amount: parseAmount(q.amount), unit: q.unit });
  if (!g.ok) return { error: g.error };
  return { grams: g.grams, macros: macrosForGrams(food.per100g, g.grams) };
}

export function MacroLine({ m, grams }: { m: Macros; grams?: number }): ReactNode {
  return (
    <p className="text-sm">
      <strong>{m.kcal} kcal</strong>
      <span className="text-muted">
        {' '}
        · {formatNumber(m.protein)} P · {formatNumber(m.carbs)} C · {formatNumber(m.fat)} F{grams !== undefined && ` · ${formatNumber(grams, 0)} g`}
      </span>
    </p>
  );
}

export function QuantityPicker({ food, value, onChange }: { food: Food; value: QuantityState; onChange: (q: QuantityState) => void }): ReactNode {
  const options = unitOptions(food);
  const preview = quantityPreview(food, value);
  const step = value.unit === 'g' ? [-50, -10, 10, 50] : [-1, -0.5, 0.5, 1];
  return (
    <div className="space-y-3">
      <label className="block">
        <Label>Amount</Label>
        <Input inputMode="decimal" value={value.amount} onChange={(e) => onChange({ ...value, amount: e.target.value })} onFocus={(e) => e.target.select()} />
      </label>
      <div className="grid grid-cols-4 gap-2">
        {step.map((d) => (
          <button
            key={d}
            type="button"
            className="min-h-11 rounded-xl border border-line bg-surface-2 text-sm"
            onClick={() => {
              const next = Math.max(0, (parseAmount(value.amount) || 0) + d);
              onChange({ ...value, amount: String(Math.round(next * 100) / 100) });
            }}
          >
            {d > 0 ? `+${d}` : d}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Unit">
        {options.map((o) => (
          <button
            key={o.unit}
            type="button"
            role="radio"
            aria-checked={value.unit === o.unit}
            className={`min-h-11 rounded-full border px-3 text-sm ${value.unit === o.unit ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted'}`}
            onClick={() => {
              // Switching unit keeps the same food amount where possible.
              const cur = quantityPreview(food, value);
              const size = o.unit === 'g' ? 1 : o.unit === 'serving' ? food.servingG! : food.unitG!;
              const amount = 'grams' in cur ? String(Math.round((cur.grams / size) * 100) / 100) : o.unit === 'g' ? '100' : '1';
              onChange({ amount, unit: o.unit });
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className="rounded-xl bg-surface-2 p-3">{'error' in preview ? <p className="text-sm text-warn">{preview.error}</p> : <MacroLine m={preview.macros} grams={preview.grams} />}</div>
    </div>
  );
}
