export type Confidence = 'low' | 'medium' | 'high';

export type RecommendationCategory = 'training' | 'nutrition' | 'cardio' | 'body' | 'recovery';

/** Something the UI can do for the user with one tap. */
export type RecommendationAction =
  | { kind: 'set-calorie-target'; fromKcal: number; kcal: number; maintenanceKcal?: number }
  | { kind: 'log-cardio' }
  | { kind: 'log-food' }
  | { kind: 'start-workout' }
  | { kind: 'check-weigh-ins' }
  | { kind: 'weigh-in' }
  | { kind: 'open-review' }
  | { kind: 'start-deload'; days: number };

export interface Recommendation {
  /** Stable id so the UI can de-duplicate, e.g. "progression:<exerciseId>". */
  id: string;
  category: RecommendationCategory;
  title: string;
  message: string;
  /** The concrete data that triggered this recommendation. */
  because: string[];
  confidence: Confidence;
  /** 1 = most important. */
  priority: number;
  /**
   * Short, time-bound instruction for the Today screen's "Next action" card,
   * e.g. "Train 14:00–15:00" or "Eat by 18:00".
   */
  nextAction?: string;
  action?: RecommendationAction;
}

/** A weekly unavailable slot, e.g. work on Thursdays 14:00–20:00. day: 0 = Sunday. */
export interface WeeklyWindow {
  day: number;
  start: string; // HH:mm
  end: string; // HH:mm
}

export type DayFocus = 'push' | 'pull' | 'legs' | 'upper' | 'lower' | 'full' | 'other' | 'rest';

export interface PlannedDay {
  date: Date;
  focus: DayFocus;
  /** Programme day name, e.g. "Push"; "Rest" on rest days. */
  name: string;
}
