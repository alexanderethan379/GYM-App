import { useState, type ReactNode } from 'react';
import { platesFor } from '../../domain/plates';
import { formatNumber } from '../../lib/format';
import { Input, Label } from '../../ui/kit';

const PLATE_COLOURS: Record<string, string> = {
  '25': 'bg-red-500',
  '20': 'bg-blue-500',
  '15': 'bg-yellow-400',
  '10': 'bg-green-500',
  '5': 'bg-white',
  '2.5': 'bg-zinc-400',
  '1.25': 'bg-zinc-500',
};

export function PlateCalculator({
  initialKg,
  barKg,
  plates,
}: {
  initialKg?: number;
  barKg: number;
  plates: number[];
}): ReactNode {
  const [target, setTarget] = useState(initialKg ? String(initialKg) : '60');
  const kg = Number(target);
  const result = Number.isFinite(kg) ? platesFor(kg, barKg, plates) : undefined;

  return (
    <div className="space-y-4">
      <label className="block">
        <Label>Target weight (kg), {barKg} kg bar</Label>
        <Input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
      </label>
      {result && (
        <>
          <div className="flex h-28 items-center justify-center gap-0.5">
            <div className="h-3 w-10 rounded-l bg-zinc-400" />
            {[...result.perSide].reverse().map((p, i) => (
              <div
                key={`l${i}`}
                className={`${PLATE_COLOURS[String(p)] ?? 'bg-zinc-300'} w-3 rounded-sm`}
                style={{ height: `${30 + p * 3}px` }}
              />
            ))}
            <div className="h-3 w-24 bg-zinc-400" />
            {result.perSide.map((p, i) => (
              <div
                key={`r${i}`}
                className={`${PLATE_COLOURS[String(p)] ?? 'bg-zinc-300'} w-3 rounded-sm`}
                style={{ height: `${30 + p * 3}px` }}
              />
            ))}
            <div className="h-3 w-10 rounded-r bg-zinc-400" />
          </div>
          <p className="text-center text-lg">
            Each side:{' '}
            <strong>{result.perSide.length ? result.perSide.map((p) => formatNumber(p, 2)).join(' + ') : 'nothing'}</strong>
          </p>
          {!result.exact && (
            <p className="text-center text-sm text-warn">
              Can't make {formatNumber(kg, 2)} kg exactly. This loads {formatNumber(result.achievedKg, 2)} kg.
            </p>
          )}
        </>
      )}
    </div>
  );
}
