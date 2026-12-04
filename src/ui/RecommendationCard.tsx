import { useState, type ReactNode } from 'react';
import type { Recommendation, RecommendationCategory } from '../coach/types';
import { Badge } from './kit';

const CATEGORY: Record<RecommendationCategory, { label: string; dot: string }> = {
  training: { label: 'Training', dot: 'bg-accent' },
  nutrition: { label: 'Food', dot: 'bg-amber-400' },
  cardio: { label: 'Cardio', dot: 'bg-sky-400' },
  body: { label: 'Body', dot: 'bg-fuchsia-400' },
  recovery: { label: 'Recovery', dot: 'bg-violet-400' },
};

export function RecommendationCard({ rec, children }: { rec: Recommendation; children?: ReactNode }): ReactNode {
  const [open, setOpen] = useState(false);
  const cat = CATEGORY[rec.category];
  return (
    <div className="rounded-xl border border-line bg-surface-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">{rec.title}</p>
        {rec.confidence === 'low' && <Badge tone="warn">Low confidence</Badge>}
      </div>
      <p className="mt-1 text-sm">{rec.message}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <span className={`h-2 w-2 rounded-full ${cat.dot}`} aria-hidden />
          {cat.label}
        </span>
        <button type="button" className="min-h-11 text-sm text-accent" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide reasoning' : 'Because…'}
        </button>
        {children}
      </div>
      {open && (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted">
          {rec.because.map((b) => (
            <li key={b}>{b}</li>
          ))}
          {rec.confidence !== 'high' && (
            <li className="list-none pt-1 italic">
              {rec.confidence === 'low' ? 'Low confidence: not much data yet.' : 'Medium confidence: based on limited or partly estimated data.'}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
