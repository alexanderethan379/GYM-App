import type { Load } from './parser';

/** A logged working set, independent of storage. */
export interface SetLike {
  reps: number;
  load: Load;
  rir?: number;
  rpe?: number;
  isWarmup?: boolean;
}

/** One session's sets for one exercise. */
export interface ExerciseSession {
  sessionId: string;
  at: string; // ISO
  sets: SetLike[];
}

/** Epley: 1RM = w × (1 + reps / 30). A single rep returns the weight itself. */
export function epley1RM(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

/**
 * Load in kg that the muscles moved. Bodyweight sets need the lifter's
 * bodyweight; without it they count as 0 external load.
 */
export function effectiveKg(load: Load, bodyweightKg?: number): number {
  switch (load.kind) {
    case 'kg':
      return load.kg;
    case 'bodyweight':
      return bodyweightKg ?? 0;
    case 'bodyweight-plus':
      return (bodyweightKg ?? 0) + load.addedKg;
  }
}

/** The weight you would put on the bar / pin (added kg for weighted bodyweight sets). */
export function externalKg(load: Load): number {
  return load.kind === 'kg' ? load.kg : load.kind === 'bodyweight-plus' ? load.addedKg : 0;
}

export function workingSets(sets: SetLike[]): SetLike[] {
  return sets.filter((s) => !s.isWarmup);
}

/** Heaviest set, ties broken by most reps. */
export function topSet(sets: SetLike[], bodyweightKg?: number): SetLike | undefined {
  return workingSets(sets).reduce<SetLike | undefined>((best, s) => {
    if (!best) return s;
    const a = effectiveKg(s.load, bodyweightKg);
    const b = effectiveKg(best.load, bodyweightKg);
    return a > b || (a === b && s.reps > best.reps) ? s : best;
  }, undefined);
}

export function bestE1RM(sets: SetLike[], bodyweightKg?: number): number {
  return Math.max(0, ...workingSets(sets).map((s) => epley1RM(effectiveKg(s.load, bodyweightKg), s.reps)));
}

/** Volume load = Σ weight × reps (working sets). */
export function volumeLoad(sets: SetLike[], bodyweightKg?: number): number {
  return workingSets(sets).reduce((sum, s) => sum + effectiveKg(s.load, bodyweightKg) * s.reps, 0);
}

export type PrKind = 'e1rm' | 'weight' | 'volume';

export interface SessionSummary {
  sessionId: string;
  at: string;
  topSet?: SetLike;
  e1rm: number;
  volume: number;
  workingSetCount: number;
  prs: PrKind[];
}

/**
 * Summarise an exercise's history (any order in, oldest first out) and mark
 * personal records: a session is a PR when it beats every earlier session.
 */
export function summariseHistory(history: ExerciseSession[], bodyweightKg?: number): SessionSummary[] {
  const sorted = [...history].sort((a, b) => a.at.localeCompare(b.at));
  let bestE = 0;
  let bestW = 0;
  let bestV = 0;
  return sorted.map((h, index) => {
    const top = topSet(h.sets, bodyweightKg);
    const e1rm = bestE1RM(h.sets, bodyweightKg);
    const volume = volumeLoad(h.sets, bodyweightKg);
    const topW = top ? effectiveKg(top.load, bodyweightKg) : 0;
    const prs: PrKind[] = [];
    if (index > 0) {
      if (e1rm > bestE) prs.push('e1rm');
      if (topW > bestW) prs.push('weight');
      if (volume > bestV) prs.push('volume');
    }
    bestE = Math.max(bestE, e1rm);
    bestW = Math.max(bestW, topW);
    bestV = Math.max(bestV, volume);
    return {
      sessionId: h.sessionId,
      at: h.at,
      ...(top && { topSet: top }),
      e1rm,
      volume,
      workingSetCount: workingSets(h.sets).length,
      prs,
    };
  });
}
