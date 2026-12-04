export type Confidence = 'low' | 'medium' | 'high';

export type RecommendationCategory = 'training' | 'nutrition' | 'cardio' | 'body' | 'recovery';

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
}
