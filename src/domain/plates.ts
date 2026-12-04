export const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

export interface PlateResult {
  /** Plates for ONE side of the bar, heaviest first. */
  perSide: number[];
  /** What the bar will actually weigh with those plates. */
  achievedKg: number;
  exact: boolean;
}

/**
 * Greedy plate loading. Plates are assumed to come in pairs; when the target
 * can't be made exactly, it loads the closest weight below the target.
 */
export function platesFor(
  targetKg: number,
  barKg = 20,
  plates: readonly number[] = DEFAULT_PLATES_KG,
): PlateResult {
  if (targetKg <= barKg) return { perSide: [], achievedKg: barKg, exact: targetKg === barKg };
  const sorted = [...plates].sort((a, b) => b - a);
  // Work in grams to avoid floating point drift (1.25 kg plates).
  let remaining = Math.round(((targetKg - barKg) / 2) * 1000);
  const perSide: number[] = [];
  for (const p of sorted) {
    const g = Math.round(p * 1000);
    while (remaining >= g) {
      perSide.push(p);
      remaining -= g;
    }
  }
  const achievedKg = barKg + 2 * perSide.reduce((a, b) => a + b, 0);
  return { perSide, achievedKg: Math.round(achievedKg * 1000) / 1000, exact: remaining === 0 };
}
