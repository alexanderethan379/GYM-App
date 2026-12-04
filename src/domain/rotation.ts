/** Index of the next programme day after the last one completed (wraps around). */
export function nextDayIndex(dayIds: readonly string[], lastCompletedDayId: string | undefined): number {
  if (dayIds.length === 0) return -1;
  if (!lastCompletedDayId) return 0;
  const i = dayIds.indexOf(lastCompletedDayId);
  return i === -1 ? 0 : (i + 1) % dayIds.length;
}
