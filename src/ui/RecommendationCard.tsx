import { useState, type ReactNode } from 'react';
import type { Recommendation } from '../coach/types';
import { Badge } from './kit';

export function RecommendationCard({ rec }: { rec: Recommendation }): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-line bg-surface-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">{rec.title}</p>
        {rec.confidence === 'low' && <Badge tone="warn">Low confidence</Badge>}
      </div>
      <p className="mt-1 text-sm">{rec.message}</p>
      <button type="button" className="mt-2 min-h-8 text-sm text-accent" onClick={() => setOpen((o) => !o)}>
        {open ? 'Hide reasoning' : 'Because…'}
      </button>
      {open && (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted">
          {rec.because.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
