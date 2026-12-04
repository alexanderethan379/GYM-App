import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG } from '../coach/config';
import { plannedWeeklySets, regionTotals, volumeRule } from '../coach/rules/volume';
import { defaultExercises, defaultProfile, defaultProgramme, originalProgramme } from './seed';
import type { Programme } from './types';

function planned(programme: Programme) {
  const ex = new Map(defaultExercises().map((e) => [e.id, e]));
  return plannedWeeklySets(
    programme.days.map((d) => ({
      timesPerWeek: programme.daysPerWeek / programme.days.length,
      exercises: d.exercises.map((e) => ({
        muscles: { primary: ex.get(e.exerciseId)!.primaryMuscles, secondary: ex.get(e.exerciseId)!.secondaryMuscles },
        sets: e.sets,
      })),
    })),
    DEFAULT_COACH_CONFIG,
  );
}

describe('seed programmes', () => {
  it('every programme slot points at a known exercise', () => {
    const ids = new Set(defaultExercises().map((e) => e.id));
    for (const p of [defaultProgramme(), originalProgramme()]) {
      for (const d of p.days) for (const e of d.exercises) expect(ids.has(e.exerciseId)).toBe(true);
    }
  });

  it('the original PPL is short on side delts and leg volume', () => {
    const sets = planned(originalProgramme());
    expect(sets['side-delts']).toBe(4);
    const ids = volumeRule(sets, defaultProfile().priorityMuscles, DEFAULT_COACH_CONFIG, { label: 'planned', confidence: 'high' }).map((r) => r.id);
    expect(ids).toContain('volume-low:side-delts');
    expect(ids).toContain('volume-balance');
  });

  it('the revised PPL meets every weekly volume target', () => {
    const sets = planned(defaultProgramme());
    const recs = volumeRule(sets, defaultProfile().priorityMuscles, DEFAULT_COACH_CONFIG, { label: 'planned', confidence: 'high' });
    expect(recs.map((r) => r.message)).toEqual([]);
    const r = regionTotals(sets);
    expect(r.upper / r.lower).toBeLessThanOrEqual(DEFAULT_COACH_CONFIG.training.maxUpperToLowerRatio);
  });
});
