import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyImport, backupFromCsv, base64ToBuffer, bufferToBase64, exportBackup, exportCsv, planImport, validateBackup } from './backup';
import { addPhoto } from './bodyRepo';
import { Lean80DB } from './db';
import { loadDemoData } from './demo';
import { addWeighIn, ensureSeeded } from './repo';

let database: Lean80DB;
const now = new Date(2026, 11, 4, 15);

beforeEach(async () => {
  database = new Lean80DB(`test-${crypto.randomUUID()}`);
  await ensureSeeded(database);
});

describe('backup', () => {
  it('base64 round-trips binary data', () => {
    const bytes = new Uint8Array([0, 1, 254, 255, 128]);
    expect(new Uint8Array(base64ToBuffer(bufferToBase64(bytes.buffer)))).toEqual(bytes);
  });

  it('rejects files that are not Lean 80 backups, with a reason', () => {
    expect(validateBackup({ hello: 1 })).toEqual({ ok: false, error: 'This is not a Lean 80 backup file.' });
    expect(validateBackup({ app: 'lean80', format: 2, tables: {} })).toMatchObject({ ok: false });
    expect(validateBackup({ app: 'lean80', format: 1, tables: { weighIns: [{ kg: 72 }] } })).toEqual({ ok: false, error: 'Row 1 in "weighIns" has no id.' });
    const r = validateBackup({ app: 'lean80', format: 1, tables: { weighIns: [], mystery: [] } });
    expect(r.ok && r.warnings).toEqual(['Skipped unknown table "mystery".']);
  });

  it('exports everything and restores it into an empty database, photos included', async () => {
    await loadDemoData(database, now);
    await addPhoto({ at: now.toISOString(), pose: 'front', mime: 'image/jpeg', data: new Uint8Array([1, 2, 3]).buffer }, database);
    const file = await exportBackup({ includePhotos: true }, now, database);
    const json = JSON.parse(JSON.stringify(file)) as unknown;
    const check = validateBackup(json);
    expect(check.ok).toBe(true);
    if (!check.ok) return;

    const fresh = new Lean80DB(`test-${crypto.randomUUID()}`);
    await fresh.open();
    const plan = await planImport(check.file, fresh);
    expect(plan.find((p) => p.table === 'sets')!.add).toBe(await database.sets.count());
    await applyImport(check.file, 'merge', fresh);
    for (const t of ['sessions', 'sets', 'weighIns', 'foodEntries', 'cardio', 'checkIns', 'blocks', 'measurements'] as const) {
      expect(await fresh.table(t).count()).toBe(await database.table(t).count());
    }
    const [photo] = await fresh.photos.toArray();
    expect(new Uint8Array(photo!.data)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('merge keeps newer local rows; replace overwrites the table', async () => {
    const w = await addWeighIn(72.5, now, undefined, database);
    const file = await exportBackup({ includePhotos: false }, now, database);
    await database.weighIns.update(w.id, { kg: 73, updatedAt: new Date(Date.now() + 86_400_000).toISOString() });
    await addWeighIn(74, now, undefined, database);
    const plan = await planImport(file, database);
    expect(plan.find((p) => p.table === 'weighIns')).toEqual({ table: 'weighIns', add: 0, update: 0, keep: 1 });
    await applyImport(file, 'merge', database);
    expect((await database.weighIns.get(w.id))!.kg).toBe(73);
    expect(await database.weighIns.count()).toBe(2);
    await applyImport(file, 'replace', database);
    expect(await database.weighIns.count()).toBe(1);
    expect((await database.weighIns.get(w.id))!.kg).toBe(72.5);
  });

  it('round-trips a table through CSV', async () => {
    await loadDemoData(database, now);
    const csv = await exportCsv('sets', database);
    expect(csv.split('\r\n')[0]).toContain('load');
    const check = backupFromCsv('sets', csv);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const original = await database.sets.toArray();
    expect(check.file.tables.sets).toEqual(original);
    expect(backupFromCsv('sets', 'id\r\n')).toEqual({ ok: false, error: 'The CSV has no rows.' });
  });
});
