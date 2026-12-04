import { addDays } from '../lib/dates';
import { dayKey } from '../lib/format';
import { baseRecord, nowIso } from '../lib/ids';
import { db, PROFILE_ID, type Lean80DB } from './db';
import { alive } from './repo';
import type { Block, Measurement, PhotoPose, ProgressPhoto } from './types';

/* ---------- Measurements ---------- */

export type MeasurementDraft = Pick<Measurement, 'at' | 'waistCm' | 'chestCm' | 'armCm' | 'thighCm'>;

export async function addMeasurement(draft: MeasurementDraft, database: Lean80DB = db): Promise<Measurement> {
  const row: Measurement = { ...baseRecord(), ...Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== undefined)), at: draft.at };
  await database.measurements.put(row);
  return row;
}

export async function deleteMeasurement(id: string, database: Lean80DB = db): Promise<void> {
  const now = nowIso();
  await database.measurements.update(id, { deletedAt: now, updatedAt: now });
}

export async function listMeasurements(database: Lean80DB = db): Promise<Measurement[]> {
  return (await database.measurements.orderBy('at').toArray()).filter(alive);
}

/* ---------- Progress photos ---------- */

export async function addPhoto(
  photo: { at: string; pose: PhotoPose; mime: string; data: ArrayBuffer; width?: number; height?: number },
  database: Lean80DB = db,
): Promise<ProgressPhoto> {
  const row: ProgressPhoto = { ...baseRecord(), ...photo };
  await database.photos.put(row);
  return row;
}

/** Photos are deleted for real (not soft-deleted): they are large and private. */
export async function deletePhoto(id: string, database: Lean80DB = db): Promise<void> {
  await database.photos.delete(id);
}

export async function listPhotos(database: Lean80DB = db): Promise<ProgressPhoto[]> {
  return (await database.photos.orderBy('at').toArray()).filter(alive);
}

/* ---------- Programme blocks ---------- */

export async function listBlocks(database: Lean80DB = db): Promise<Block[]> {
  return (await database.blocks.orderBy('startDate').toArray()).filter(alive);
}

/**
 * Starts a new block today: the current block ends yesterday, new sessions
 * are tagged with the new block, and (optionally) a different programme
 * becomes active, e.g. switching to the low-volume version.
 */
export async function startBlock(
  name: string,
  opts: { programmeId?: string; notes?: string; today?: Date } = {},
  database: Lean80DB = db,
): Promise<Block> {
  const today = opts.today ?? new Date();
  const block: Block = { ...baseRecord(today), name, startDate: dayKey(today), ...(opts.notes && { notes: opts.notes }) };
  await database.transaction('rw', database.blocks, database.profile, async () => {
    const profile = await database.profile.get(PROFILE_ID);
    const current = profile?.activeBlockId ? await database.blocks.get(profile.activeBlockId) : undefined;
    if (current && !current.endDate) {
      // A block started today and replaced today ends today rather than before it started.
      const end = current.startDate >= block.startDate ? current.startDate : dayKey(addDays(today, -1));
      await database.blocks.update(current.id, { endDate: end, updatedAt: nowIso() });
    }
    await database.blocks.put(block);
    await database.profile.update(PROFILE_ID, {
      activeBlockId: block.id,
      ...(opts.programmeId && { activeProgrammeId: opts.programmeId }),
      updatedAt: nowIso(),
    });
  });
  return block;
}

export async function renameBlock(id: string, name: string, database: Lean80DB = db): Promise<void> {
  await database.blocks.update(id, { name, updatedAt: nowIso() });
}
