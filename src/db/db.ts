import Dexie, { type EntityTable } from 'dexie';
import type {
  Block,
  CardioSession,
  CheckIn,
  Exercise,
  Food,
  FoodEntry,
  FoodSearchCache,
  Measurement,
  Profile,
  Programme,
  SavedMeal,
  Session,
  WeighIn,
  WorkoutSet,
} from './types';

export class Lean80DB extends Dexie {
  profile!: EntityTable<Profile, 'id'>;
  exercises!: EntityTable<Exercise, 'id'>;
  programmes!: EntityTable<Programme, 'id'>;
  blocks!: EntityTable<Block, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  sets!: EntityTable<WorkoutSet, 'id'>;
  weighIns!: EntityTable<WeighIn, 'id'>;
  foods!: EntityTable<Food, 'id'>;
  foodEntries!: EntityTable<FoodEntry, 'id'>;
  savedMeals!: EntityTable<SavedMeal, 'id'>;
  cardio!: EntityTable<CardioSession, 'id'>;
  measurements!: EntityTable<Measurement, 'id'>;
  checkIns!: EntityTable<CheckIn, 'id'>;
  foodSearchCache!: EntityTable<FoodSearchCache, 'key'>;

  constructor(name = 'lean80') {
    super(name);
    // Version 1. Never edit in place: add this.version(2) with a migration.
    this.version(1).stores({
      profile: 'id',
      exercises: 'id, name',
      programmes: 'id',
      blocks: 'id, startDate',
      sessions: 'id, at, dayId, blockId',
      sets: 'id, sessionId, exerciseId, at, [exerciseId+at]',
      weighIns: 'id, at',
      foods: 'id, name, barcode, lastUsedAt',
      foodEntries: 'id, at, foodId',
      savedMeals: 'id, name',
      cardio: 'id, at',
      measurements: 'id, at',
      checkIns: 'id, &day',
    });
    // Version 2 (Phase 2, nutrition): food source index, saved-meal lookups,
    // offline search cache, and typed saved-meal items.
    this.version(2)
      .stores({
        foods: 'id, name, barcode, lastUsedAt, source',
        foodEntries: 'id, at, foodId, savedMealId',
        foodSearchCache: 'key, fetchedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('foodEntries')
          .toCollection()
          .modify((e: Record<string, unknown>) => {
            if (!e.source) e.source = e.savedMealId ? 'meal' : e.foodId ? 'food' : 'manual';
          });
        await tx
          .table('savedMeals')
          .toCollection()
          .modify((m: { items: Record<string, unknown>[] }) => {
            m.items = m.items.map((i) => (i.kind ? i : { kind: 'food', ...i }));
          });
      });
  }
}

export const db = new Lean80DB();

export const PROFILE_ID = 'profile';

export const ALL_TABLES = [
  'profile',
  'exercises',
  'programmes',
  'blocks',
  'sessions',
  'sets',
  'weighIns',
  'foods',
  'foodEntries',
  'savedMeals',
  'cardio',
  'measurements',
  'checkIns',
  'foodSearchCache',
] as const;
