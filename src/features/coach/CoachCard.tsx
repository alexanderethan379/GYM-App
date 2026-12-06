import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Recommendation } from '../../coach/types';
import { endDeload, setCalorieTarget, startDeload } from '../../db/coachRepo';
import { formatThousands } from '../../lib/format';
import { RecommendationCard } from '../../ui/RecommendationCard';

/** A coach recommendation with its one-tap action, if it has one. */
export function CoachCard({ rec }: { rec: Recommendation }): ReactNode {
  const navigate = useNavigate();
  const [applied, setApplied] = useState(false);
  const a = rec.action;
  let action: ReactNode = null;
  const cls = 'min-h-11 rounded-lg border border-accent/50 px-3 text-sm font-semibold text-accent active:bg-accent/15';
  if (a?.kind === 'set-calorie-target') {
    action = applied ? (
      <span className="text-sm text-accent">Target set to {formatThousands(a.kcal)} kcal</span>
    ) : (
      <button
        type="button"
        className={cls}
        onClick={() => void setCalorieTarget(a.kcal, a.fromKcal, rec.message).then(() => setApplied(true))}
      >
        Apply {formatThousands(a.kcal)} kcal
      </button>
    );
  } else if (a?.kind === 'log-cardio') {
    action = (
      <button type="button" className={cls} onClick={() => navigate('/cardio?log=1')}>
        Log cardio
      </button>
    );
  } else if (a?.kind === 'log-food') {
    action = (
      <button type="button" className={cls} onClick={() => navigate('/food/add')}>
        Log food
      </button>
    );
  } else if (a?.kind === 'weigh-in') {
    action = (
      <button type="button" className={cls} onClick={() => navigate('/body')}>
        Weigh in
      </button>
    );
  } else if (a?.kind === 'open-review') {
    action = (
      <button type="button" className={cls} onClick={() => navigate('/review')}>
        Open review
      </button>
    );
  } else if (a?.kind === 'start-deload') {
    action = applied ? (
      <span className="text-sm text-accent">Deload started: targets updated</span>
    ) : (
      <button type="button" className={cls} onClick={() => void startDeload(a.days).then(() => setApplied(true))}>
        Start {a.days}-day deload
      </button>
    );
  } else if (rec.id === 'deload:active') {
    action = (
      <button type="button" className="min-h-11 rounded-lg px-1 text-sm text-muted" onClick={() => void endDeload()}>
        End deload early
      </button>
    );
  } else if (a?.kind === 'check-weigh-ins') {
    action = (
      <button type="button" className={cls} onClick={() => navigate('/body')}>
        Check weigh-ins
      </button>
    );
  }
  return <RecommendationCard rec={rec}>{action}</RecommendationCard>;
}
