import { rowsFromCsv, toCsv } from '../lib/csv';
import { db, type Lean80DB, type TableName } from './db';

/** Tables in a backup. The Open Food Facts search cache is left out: it refills itself. */
export const BACKUP_TABLES = [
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
  'photos',
  'reviews',
] as const satisfies readonly TableName[];

export type BackupTable = (typeof BACKUP_TABLES)[number];

/** Tables that make sense as a spreadsheet (photos are images; profile and programmes are nested). */
export const CSV_TABLES = ['weighIns', 'foodEntries', 'sessions', 'sets', 'cardio', 'measurements', 'checkIns', 'foods', 'exercises', 'blocks'] as const satisfies readonly BackupTable[];
export type CsvTable = (typeof CSV_TABLES)[number];

export const TABLE_LABELS: Record<BackupTable, string> = {
  profile: 'Profile and settings',
  exercises: 'Exercises',
  programmes: 'Programmes',
  blocks: 'Blocks',
  sessions: 'Workouts',
  sets: 'Sets',
  weighIns: 'Weigh-ins',
  foods: 'Foods',
  foodEntries: 'Food diary',
  savedMeals: 'Saved meals',
  cardio: 'Cardio',
  measurements: 'Measurements',
  checkIns: 'Check-ins',
  photos: 'Progress photos',
  reviews: 'Weekly reviews',
};

export interface BackupFile {
  app: 'lean80';
  format: 1;
  exportedAt: string;
  tables: Partial<Record<BackupTable, Record<string, unknown>[]>>;
}

type Row = Record<string, unknown> & { id: string; updatedAt?: string };

/* ---------- ArrayBuffer ↔ base64 (photos in JSON) ---------- */

export function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64ToBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/* ---------- Export ---------- */

export async function exportBackup(opts: { includePhotos: boolean }, now = new Date(), database: Lean80DB = db): Promise<BackupFile> {
  const tables: BackupFile['tables'] = {};
  for (const name of BACKUP_TABLES) {
    if (name === 'photos' && !opts.includePhotos) continue;
    const rows = (await database.table(name).toArray()) as Record<string, unknown>[];
    tables[name] =
      name === 'photos'
        ? rows.map(({ data, ...rest }) => ({ ...rest, dataBase64: data instanceof ArrayBuffer ? bufferToBase64(data) : '' }))
        : rows;
  }
  return { app: 'lean80', format: 1, exportedAt: now.toISOString(), tables };
}

/** One table as CSV (deleted rows left out). Nested values such as set loads are JSON in their cell. */
export async function exportCsv(table: CsvTable, database: Lean80DB = db): Promise<string> {
  const rows = ((await database.table(table).toArray()) as Row[]).filter((r) => !r.deletedAt);
  return toCsv(rows);
}

/* ---------- Validation ---------- */

export type BackupCheck = { ok: true; file: BackupFile; counts: Partial<Record<BackupTable, number>>; warnings: string[] } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Checks a parsed JSON backup before anything is written. Never imports silently. */
export function validateBackup(json: unknown): BackupCheck {
  if (!isObj(json) || json.app !== 'lean80') return { ok: false, error: 'This is not a Lean 80 backup file.' };
  if (json.format !== 1) return { ok: false, error: `Backup format ${String(json.format)} is not supported by this version.` };
  if (!isObj(json.tables)) return { ok: false, error: 'The backup has no tables.' };
  const warnings: string[] = [];
  const tables: BackupFile['tables'] = {};
  const counts: Partial<Record<BackupTable, number>> = {};
  for (const [name, rows] of Object.entries(json.tables)) {
    if (!(BACKUP_TABLES as readonly string[]).includes(name)) {
      warnings.push(`Skipped unknown table "${name}".`);
      continue;
    }
    if (!Array.isArray(rows)) return { ok: false, error: `Table "${name}" is not a list.` };
    const bad = rows.findIndex((r) => !isObj(r) || typeof r.id !== 'string' || r.id === '');
    if (bad >= 0) return { ok: false, error: `Row ${bad + 1} in "${name}" has no id.` };
    tables[name as BackupTable] = rows as Record<string, unknown>[];
    counts[name as BackupTable] = rows.length;
  }
  return { ok: true, file: { app: 'lean80', format: 1, exportedAt: typeof json.exportedAt === 'string' ? json.exportedAt : '', tables }, counts, warnings };
}

/* ---------- Import ---------- */

export interface TablePlan {
  table: BackupTable;
  add: number;
  update: number;
  keep: number;
}

function decode(table: BackupTable, row: Record<string, unknown>): Row {
  if (table !== 'photos') return row as Row;
  const { dataBase64, ...rest } = row;
  return { ...rest, data: typeof dataBase64 === 'string' ? base64ToBuffer(dataBase64) : new ArrayBuffer(0) } as unknown as Row;
}

/**
 * Merge plan: rows that are new are added; rows that exist are replaced only
 * when the backup's copy is newer (updatedAt), so importing an old backup
 * never overwrites newer data.
 */
export async function planImport(file: BackupFile, database: Lean80DB = db): Promise<TablePlan[]> {
  const out: TablePlan[] = [];
  for (const table of BACKUP_TABLES) {
    const rows = file.tables[table];
    if (!rows?.length) continue;
    const existing = new Map(((await database.table(table).toArray()) as Row[]).map((r) => [r.id, r]));
    const plan: TablePlan = { table, add: 0, update: 0, keep: 0 };
    for (const r of rows as Row[]) {
      const cur = existing.get(r.id);
      if (!cur) plan.add++;
      else if ((r.updatedAt ?? '') > (cur.updatedAt ?? '')) plan.update++;
      else plan.keep++;
    }
    out.push(plan);
  }
  return out;
}

/** Applies a backup: "merge" (newer wins, nothing deleted) or "replace" (the backup's tables replace yours). */
export async function applyImport(file: BackupFile, mode: 'merge' | 'replace', database: Lean80DB = db): Promise<TablePlan[]> {
  const plan = await planImport(file, database);
  const tables = BACKUP_TABLES.filter((t) => file.tables[t]?.length).map((t) => database.table(t));
  await database.transaction('rw', tables, async () => {
    for (const table of BACKUP_TABLES) {
      const rows = file.tables[table];
      if (!rows?.length) continue;
      const t = database.table(table);
      const decoded = rows.map((r) => decode(table, r));
      if (mode === 'replace') {
        await t.clear();
        await t.bulkPut(decoded);
        continue;
      }
      const existing = new Map(((await t.toArray()) as Row[]).map((r) => [r.id, r]));
      const toPut = decoded.filter((r) => {
        const cur = existing.get(r.id);
        return !cur || (r.updatedAt ?? '') > (cur.updatedAt ?? '');
      });
      await t.bulkPut(toPut);
    }
  });
  return plan;
}

/** A CSV exported by Lean 80 back into a one-table backup, ready for planImport/applyImport. */
export function backupFromCsv(table: CsvTable, text: string): BackupCheck {
  const rows = rowsFromCsv(text);
  if (rows.length === 0) return { ok: false, error: 'The CSV has no rows.' };
  return validateBackup({ app: 'lean80', format: 1, exportedAt: '', tables: { [table]: rows } });
}
