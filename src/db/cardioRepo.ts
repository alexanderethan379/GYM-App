import { addDays, startOfWeek } from '../lib/dates';
import { baseRecord, nowIso } from '../lib/ids';
import { db, type Lean80DB } from './db';
import type { CardioSession, CheckIn } from './types';

const alive = <T extends { deletedAt?: string }>(r: T): boolean => !r.deletedAt;

export type CardioDraft = Omit<CardioSession, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export async function addCardio(draft: CardioDraft, database: Lean80DB = db): Promise<CardioSession> {
  const row: CardioSession = { ...baseRecord(), ...draft };
  await database.cardio.put(row);
  return row;
}

export async function updateCardio(id: string, patch: Partial<CardioDraft>, database: Lean80DB = db): Promise<void> {
  await database.cardio.update(id, { ...patch, updatedAt: nowIso() });
}

export async function deleteCardio(id: string, database: Lean80DB = db): Promise<void> {
  const now = nowIso();
  await database.cardio.update(id, { deletedAt: now, updatedAt: now });
}

export async function cardioBetween(from: Date, to: Date, database: Lean80DB = db): Promise<CardioSession[]> {
  const rows = await database.cardio.where('at').between(from.toISOString(), to.toISOString(), true, false).toArray();
  return rows.filter(alive).sort((a, b) => a.at.localeCompare(b.at));
}

/** Monday 00:00 to next Monday 00:00. */
export async function cardioThisWeek(now: Date, database: Lean80DB = db): Promise<CardioSession[]> {
  const start = startOfWeek(now);
  return cardioBetween(start, addDays(start, 7), database);
}

/* ---------- Daily check-in (sleep, steps) ---------- */

export async function getCheckIn(day: string, database: Lean80DB = db): Promise<CheckIn | undefined> {
  const row = await database.checkIns.where('day').equals(day).first();
  return row && alive(row) ? row : undefined;
}

/** Creates or updates the check-in for a day (yyyy-mm-dd). `undefined` values clear a field. */
export async function saveCheckIn(
  day: string,
  patch: Partial<Pick<CheckIn, 'sleepHours' | 'energy' | 'steps' | 'waterL' | 'creatine'>>,
  database: Lean80DB = db,
): Promise<CheckIn> {
  const existing = await database.checkIns.where('day').equals(day).first();
  if (existing) {
    const next: CheckIn = { ...existing, ...patch, updatedAt: nowIso() };
    for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (next as unknown as Record<string, unknown>)[k];
    delete next.deletedAt;
    await database.checkIns.put(next);
    return next;
  }
  const row: CheckIn = { ...baseRecord(), day };
  Object.assign(row, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
  await database.checkIns.put(row);
  return row;
}

export async function checkInsBetween(fromDay: string, toDay: string, database: Lean80DB = db): Promise<CheckIn[]> {
  const rows = await database.checkIns.where('day').between(fromDay, toDay, true, true).toArray();
  return rows.filter(alive).sort((a, b) => a.day.localeCompare(b.day));
}
