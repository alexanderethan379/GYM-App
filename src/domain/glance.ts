/** Today's state, as the glance screen and the app icon badge see it. */
export interface TodayStatus {
  weighedIn: boolean;
  /** A programme session is planned today (not a rest day). */
  trainingPlanned: boolean;
  trained: boolean;
  /** Grams of protein still to eat today (≤ 0 when hit). */
  proteinLeftG: number;
  /** Ignore protein gaps smaller than this. */
  proteinToleranceG: number;
  /** Today's check-in has last night's sleep. */
  checkedIn: boolean;
}

export interface Todo {
  id: 'weigh-in' | 'train' | 'protein' | 'check-in';
  label: string;
  done: boolean;
}

/** The day's to-do list, in the order you'd usually tick it off. */
export function todayTodos(s: TodayStatus): Todo[] {
  const protein = Math.max(0, Math.round(s.proteinLeftG));
  return [
    { id: 'weigh-in', label: 'Morning weigh-in', done: s.weighedIn },
    { id: 'check-in', label: 'Check-in (sleep)', done: s.checkedIn },
    ...(s.trainingPlanned || s.trained ? [{ id: 'train' as const, label: 'Train', done: s.trained }] : []),
    { id: 'protein', label: protein > s.proteinToleranceG ? `Protein: ${protein} g to go` : 'Protein target', done: protein <= s.proteinToleranceG },
  ];
}

/** Number on the app icon: open to-dos, 0 clears the badge. */
export function badgeCount(s: TodayStatus): number {
  return todayTodos(s).filter((t) => !t.done).length;
}
