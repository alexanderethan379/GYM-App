import type { ReactNode } from 'react';
import { checkMacros, parseMacroInput, type Macros } from '../../domain/nutrition';
import { Input, Label } from '../../ui/kit';

export interface MacroFieldState {
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
}

export const EMPTY_MACRO_FIELDS: MacroFieldState = { kcal: '', protein: '', carbs: '', fat: '' };

export function macroFieldsFrom(m: Macros): MacroFieldState {
  return { kcal: String(m.kcal), protein: String(m.protein), carbs: String(m.carbs), fat: String(m.fat) };
}

export const parseMacroFields = parseMacroInput;

const FIELDS: [keyof MacroFieldState, string][] = [
  ['kcal', 'kcal'],
  ['protein', 'Protein (g)'],
  ['carbs', 'Carbs (g)'],
  ['fat', 'Fat (g)'],
];

export function MacroFields({ value, onChange, per100g = false }: { value: MacroFieldState; onChange: (v: MacroFieldState) => void; per100g?: boolean }): ReactNode {
  const parsed = parseMacroFields(value);
  const warnings = parsed.ok ? checkMacros(parsed.value, { per100g }).warnings : [];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-2">
        {FIELDS.map(([key, label]) => (
          <label key={key}>
            <Label>{label}</Label>
            <Input
              inputMode="decimal"
              className="px-2 text-center"
              placeholder={key === 'kcal' && parsed.ok && parsed.kcalFilled ? String(parsed.value.kcal) : '0'}
              value={value[key]}
              onChange={(e) => onChange({ ...value, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {parsed.ok && parsed.kcalFilled && <p className="text-xs text-muted">Calories worked out from the macros: {parsed.value.kcal} kcal.</p>}
      {warnings.map((w) => (
        <p key={w} className="text-xs text-warn">
          {w}
        </p>
      ))}
    </div>
  );
}
