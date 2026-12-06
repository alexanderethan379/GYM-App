import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../../db/db';
import { createFood, deleteFood, findFoodByBarcode } from '../../db/nutritionRepo';
import { nowIso } from '../../lib/ids';
import type { Food } from '../../db/types';
import { validateBarcode } from '../../domain/barcode';
import { per100gFromServing } from '../../domain/nutrition';
import { Button, Card, Empty, Input, Label, PageHeader } from '../../ui/kit';
import { MacroFields, macroFieldsFrom, parseMacroFields, EMPTY_MACRO_FIELDS, type MacroFieldState } from './MacroFields';
import { MacroLine } from './QuantityPicker';

const num = (s: string): number | undefined => {
  if (!s.trim()) return undefined;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** Create a food from the label (also the fallback when a barcode isn't found), or edit one. */
export function CustomFoodPage(): ReactNode {
  const { id } = useParams();
  const food = useLiveQuery(async () => (id ? ((await db.foods.get(id)) ?? null) : null), [id]);
  if (id && food === undefined) return <Empty>Loading…</Empty>;
  if (id && !food) return <Empty>Food not found.</Empty>;
  return <CustomFoodForm key={food?.id ?? 'new'} food={food ?? undefined} />;
}

function CustomFoodForm({ food }: { food?: Food }): ReactNode {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [name, setName] = useState(food?.name ?? params.get('name') ?? '');
  const [brand, setBrand] = useState(food?.brand ?? params.get('brand') ?? '');
  const [barcode, setBarcode] = useState(food?.barcode ?? params.get('barcode') ?? '');
  const [basis, setBasis] = useState<'100g' | 'serving'>('100g');
  const [servingG, setServingG] = useState(food?.servingG ? String(food.servingG) : '');
  const [servingLabel, setServingLabel] = useState(food?.servingLabel ?? '');
  const [unitG, setUnitG] = useState(food?.unitG ? String(food.unitG) : '');
  const [unitLabel, setUnitLabel] = useState(food?.unitLabel ?? '');
  const [macros, setMacros] = useState<MacroFieldState>(food ? macroFieldsFrom(food.per100g) : EMPTY_MACRO_FIELDS);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const parsed = parseMacroFields(macros);
  const sG = num(servingG);
  const per100g = parsed.ok ? (basis === '100g' ? parsed.value : sG ? per100gFromServing(parsed.value, sG) : undefined) : undefined;

  async function save(): Promise<void> {
    setError('');
    if (!name.trim()) return setError('Give it a name.');
    if (!per100g) return setError(basis === 'serving' && !sG ? 'Enter the serving size in grams.' : 'Enter calories or macros.');
    let code: string | undefined;
    if (barcode.trim()) {
      const v = validateBarcode(barcode);
      if (!v.ok) return setError(v.error);
      code = v.code;
      const clash = await findFoodByBarcode(code);
      if (clash && clash.id !== food?.id) return setError(`That barcode is already saved as "${clash.name}".`);
    }
    const uG = num(unitG);
    const fields = {
      name: name.trim(),
      per100g,
      ...(brand.trim() && { brand: brand.trim() }),
      ...(code && { barcode: code }),
      ...(sG && { servingG: sG, ...(servingLabel.trim() && { servingLabel: servingLabel.trim() }) }),
      ...(uG && { unitG: uG, ...(unitLabel.trim() && { unitLabel: unitLabel.trim() }) }),
    };
    if (food) {
      // Clear optional fields the user emptied.
      await db.foods.put({
        ...food,
        brand: undefined,
        barcode: undefined,
        servingG: undefined,
        servingLabel: undefined,
        unitG: undefined,
        unitLabel: undefined,
        ...fields,
        updatedAt: nowIso(),
      });
    } else {
      await createFood({ ...fields, source: 'custom' });
    }
    navigate(-1);
  }

  return (
    <div className="pb-dock">
      <PageHeader title={food ? 'Edit food' : 'New food'} right={<Button variant="ghost" onClick={() => navigate(-1)}>Cancel</Button>} />
      <form
        className="space-y-4 px-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Card className="space-y-3">
          <label className="block">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aldi high protein yoghurt" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label>
              <Label>Brand</Label>
              <Input value={brand} onChange={(e) => setBrand(e.target.value)} />
            </label>
            <label>
              <Label>Barcode</Label>
              <Input inputMode="numeric" value={barcode} onChange={(e) => setBarcode(e.target.value)} />
            </label>
          </div>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Nutrition from the label</h2>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Values are per">
            {(['100g', 'serving'] as const).map((b) => (
              <button
                key={b}
                type="button"
                role="radio"
                aria-checked={basis === b}
                className={`min-h-11 rounded-lg text-sm ${basis === b ? 'bg-bg font-semibold text-accent' : 'text-muted'}`}
                onClick={() => setBasis(b)}
              >
                {b === '100g' ? 'Per 100 g' : 'Per serving'}
              </button>
            ))}
          </div>
          <MacroFields value={macros} onChange={setMacros} per100g={basis === '100g'} />
          {basis === 'serving' && per100g && (
            <div className="text-xs text-muted">
              Saved per 100 g as: <MacroLine m={per100g} />
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold">Portions (optional)</h2>
          <div className="grid grid-cols-5 gap-2">
            <label className="col-span-2">
              <Label>Serving (g)</Label>
              <Input inputMode="decimal" value={servingG} onChange={(e) => setServingG(e.target.value)} placeholder="170" />
            </label>
            <label className="col-span-3">
              <Label>Serving name</Label>
              <Input value={servingLabel} onChange={(e) => setServingLabel(e.target.value)} placeholder="pot (170 g)" />
            </label>
            <label className="col-span-2">
              <Label>Unit (g)</Label>
              <Input inputMode="decimal" value={unitG} onChange={(e) => setUnitG(e.target.value)} placeholder="40" />
            </label>
            <label className="col-span-3">
              <Label>Unit name</Label>
              <Input value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} placeholder="slice" />
            </label>
          </div>
          <p className="text-xs text-muted">Lets you log "1 pot" or "2 slices" and have the macros worked out for you.</p>
        </Card>

        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" variant="primary" className="w-full text-lg">
          Save food
        </Button>
        {food &&
          (confirmDelete ? (
            <Button variant="danger" className="w-full" onClick={() => void deleteFood(food.id).then(() => navigate(-1))}>
              Tap again to delete (past entries are kept)
            </Button>
          ) : (
            <Button variant="ghost" className="w-full" onClick={() => setConfirmDelete(true)}>
              Delete food
            </Button>
          ))}
      </form>
    </div>
  );
}
