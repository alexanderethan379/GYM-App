import type { ReactNode } from 'react';
import type { MacroTargets } from '../../coach/rules/macroTargets';
import { progress, type Macros } from '../../domain/nutrition';
import { formatNumber } from '../../lib/format';

const ROWS = [
  { key: 'kcal', label: 'Calories', unit: 'kcal', colour: 'bg-accent' },
  { key: 'protein', label: 'Protein', unit: 'g', colour: 'bg-sky-400' },
  { key: 'carbs', label: 'Carbs', unit: 'g', colour: 'bg-amber-400' },
  { key: 'fat', label: 'Fat', unit: 'g', colour: 'bg-rose-400' },
] as const;

export function MacroBars({ totals, targets, compact = false }: { totals: Macros; targets: MacroTargets; compact?: boolean }): ReactNode {
  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      {ROWS.map((r) => {
        const value = totals[r.key];
        const target = targets[r.key];
        const p = progress(value, target);
        const left = Math.abs(p.remaining);
        // Going over the protein target is fine; going over calories, carbs or fat is worth a glance.
        const warn = p.over && r.key !== 'protein';
        return (
          <div key={r.key}>
            <div className="flex items-baseline justify-between text-sm">
              <span className={r.key === 'kcal' ? 'font-semibold' : ''}>{r.label}</span>
              <span>
                <strong>{formatNumber(value, 0)}</strong>
                <span className="text-muted">
                  {' '}
                  / {formatNumber(target, 0)} {r.unit}
                </span>
                {!compact && (
                  <span className={`ml-2 text-xs ${warn ? 'text-warn' : 'text-muted'}`}>
                    {p.over ? `${formatNumber(left, 0)} over` : `${formatNumber(left, 0)} left`}
                  </span>
                )}
              </span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={r.label} aria-valuenow={Math.round(p.pct * 100)}>
              <div className={`h-full rounded-full ${warn ? 'bg-warn' : r.colour}`} style={{ width: `${p.pct * 100}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
