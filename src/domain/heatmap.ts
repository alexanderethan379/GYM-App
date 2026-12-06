import type { Range } from '../coach/config';

export type HeatStatus = 'untargeted' | 'none' | 'below' | 'in-range' | 'above';

export interface Heat {
  status: HeatStatus;
  /** 0–1: how far toward the minimum (below), 1 once in range or above. Drives colour strength. */
  level: number;
  /** Sets still needed to reach the minimum (0 when there). */
  setsToMin: number;
}

/**
 * Colour for one muscle on the body map, from its weekly hard sets and target.
 * Muscles with no minimum and no sets stay neutral; anything under the minimum
 * shades from faint to full warning colour as it gets closer.
 */
export function heatFor(sets: number, target: Range): Heat {
  const setsToMin = Math.max(0, Math.round((target.min - sets) * 10) / 10);
  if (sets > target.max) return { status: 'above', level: 1, setsToMin: 0 };
  if (target.min === 0) return sets > 0 ? { status: 'in-range', level: 1, setsToMin: 0 } : { status: 'untargeted', level: 0, setsToMin: 0 };
  if (sets <= 0) return { status: 'none', level: 0, setsToMin };
  if (sets < target.min) return { status: 'below', level: Math.min(1, sets / target.min), setsToMin };
  return { status: 'in-range', level: 1, setsToMin: 0 };
}
