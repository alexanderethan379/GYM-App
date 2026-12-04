import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { db } from '../../db/db';
import { deleteEntry, updateEntry } from '../../db/nutritionRepo';
import type { FoodEntry } from '../../db/types';
import { toLocalInputValue } from '../../lib/format';
import { Button, Input, Label } from '../../ui/kit';
import { Sheet } from '../../ui/Sheet';
import { MacroFields, macroFieldsFrom, parseMacroFields, type MacroFieldState } from './MacroFields';
import { parseAmount, QuantityPicker, type QuantityState } from './QuantityPicker';

/** Edit time, amount (or macros for quick adds) and delete. */
export function EntrySheet({ entry, onClose, onDeleted }: { entry: FoodEntry; onClose: () => void; onDeleted: (e: FoodEntry) => void }): ReactNode {
  const food = useLiveQuery(async () => (entry.foodId ? ((await db.foods.get(entry.foodId)) ?? null) : null), [entry.foodId]);
  const [at, setAt] = useState(toLocalInputValue(entry.at));
  const [qty, setQty] = useState<QuantityState>({
    amount: String(entry.quantity?.amount ?? entry.grams ?? 100),
    unit: entry.quantity?.unit ?? 'g',
  });
  const [macros, setMacros] = useState<MacroFieldState>(macroFieldsFrom(entry));
  const [error, setError] = useState('');

  const byQuantity = !!food && !food.deletedAt;

  async function save(): Promise<void> {
    const patch = byQuantity
      ? { at: new Date(at), quantity: { amount: parseAmount(qty.amount), unit: qty.unit } }
      : (() => {
          const m = parseMacroFields(macros);
          return m.ok ? { at: new Date(at), macros: m.value } : null;
        })();
    if (!patch) {
      setError('Check the numbers.');
      return;
    }
    const r = await updateEntry(entry.id, patch);
    if (!r.ok) setError(r.error);
    else onClose();
  }

  return (
    <Sheet title={entry.name} onClose={onClose}>
      {food === undefined ? (
        <p className="text-muted">Loading…</p>
      ) : (
        <div className="space-y-4">
          <label className="block">
            <Label>When</Label>
            <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          </label>
          {byQuantity ? <QuantityPicker food={food} value={qty} onChange={setQty} /> : <MacroFields value={macros} onChange={setMacros} />}
          {error && <p className="text-sm text-danger">{error}</p>}
          <Button variant="primary" className="w-full" onClick={() => void save()}>
            Save changes
          </Button>
          <Button
            variant="danger"
            className="w-full"
            onClick={() =>
              void deleteEntry(entry.id).then(() => {
                onDeleted(entry);
                onClose();
              })
            }
          >
            Delete
          </Button>
        </div>
      )}
    </Sheet>
  );
}
