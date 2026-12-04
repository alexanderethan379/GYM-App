import { useRef, useState, type ReactNode } from 'react';
import {
  applyImport,
  backupFromCsv,
  CSV_TABLES,
  exportBackup,
  exportCsv,
  planImport,
  TABLE_LABELS,
  validateBackup,
  type BackupFile,
  type CsvTable,
  type TablePlan,
} from '../../db/backup';
import { downloadText, fileStamp } from '../../lib/download';
import { formatDate, formatTime } from '../../lib/format';
import { Button, Card, Label } from '../../ui/kit';

type Pending = { file: BackupFile; plan: TablePlan[]; warnings: string[]; source: string };

/** Export everything as JSON or one table as CSV, and import either back with a preview first. */
export function DataSettings(): ReactNode {
  const [includePhotos, setIncludePhotos] = useState(false);
  const [csvTable, setCsvTable] = useState<CsvTable>('weighIns');
  const [pending, setPending] = useState<Pending | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const jsonInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);

  const readFile = (file: File, kind: 'json' | 'csv'): void => {
    setError('');
    setStatus('');
    void file.text().then(async (text) => {
      let check: ReturnType<typeof validateBackup>;
      if (kind === 'json') {
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          setError('That file is not valid JSON.');
          return;
        }
        check = validateBackup(json);
      } else {
        check = backupFromCsv(csvTable, text);
      }
      if (!check.ok) {
        setError(check.error);
        return;
      }
      setMode('merge');
      setPending({ file: check.file, plan: await planImport(check.file), warnings: check.warnings, source: file.name });
    });
  };

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Backup and export</h2>
      <p className="text-sm text-muted">Everything lives on this phone only. Export a backup now and then (e.g. to iCloud Drive or Google Drive) so a lost phone doesn't lose your history.</p>

      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" className="h-5 w-5 accent-emerald-400" checked={includePhotos} onChange={(e) => setIncludePhotos(e.target.checked)} />
        <span>Include progress photos (bigger file)</span>
      </label>
      <Button
        variant="primary"
        className="w-full"
        onClick={() =>
          void exportBackup({ includePhotos }).then((file) => {
            downloadText(`lean80-backup-${fileStamp(new Date())}.json`, JSON.stringify(file), 'application/json');
            const rows = Object.values(file.tables).reduce((n, t) => n + (t?.length ?? 0), 0);
            setStatus(`Exported ${rows.toLocaleString('en-GB')} records.`);
          })
        }
      >
        Export full backup (JSON)
      </Button>

      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <label>
          <Label>Spreadsheet (CSV)</Label>
          <select className="min-h-12 w-full rounded-xl border border-line bg-surface-2 px-3 text-white" value={csvTable} onChange={(e) => setCsvTable(e.target.value as CsvTable)}>
            {CSV_TABLES.map((t) => (
              <option key={t} value={t}>
                {TABLE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <Button
          onClick={() =>
            void exportCsv(csvTable).then((csv) => {
              // BOM so Excel reads UTF-8 (dashes, £) correctly.
              downloadText(`lean80-${csvTable}-${fileStamp(new Date())}.csv`, `﻿${csv}`, 'text/csv');
              setStatus(`Exported ${TABLE_LABELS[csvTable].toLowerCase()} as CSV.`);
            })
          }
        >
          Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => jsonInput.current?.click()}>Import backup…</Button>
        <Button onClick={() => csvInput.current?.click()}>Import CSV…</Button>
      </div>
      <p className="text-xs text-muted">CSV import reads a file exported by Lean 80 for the table chosen above. You always see what will change before anything is saved.</p>
      <input ref={jsonInput} type="file" accept="application/json,.json" className="hidden" onChange={(e) => (e.target.files?.[0] && readFile(e.target.files[0], 'json'), (e.target.value = ''))} />
      <input ref={csvInput} type="file" accept="text/csv,.csv" className="hidden" onChange={(e) => (e.target.files?.[0] && readFile(e.target.files[0], 'csv'), (e.target.value = ''))} />

      {pending && (
        <div className="space-y-2 rounded-xl border border-accent/50 bg-accent/10 p-3 text-sm">
          <p className="font-semibold">Import “{pending.source}”?</p>
          {pending.file.exportedAt && (
            <p className="text-muted">
              Exported {formatDate(pending.file.exportedAt)} {formatTime(pending.file.exportedAt)}
            </p>
          )}
          <table className="w-full">
            <thead className="text-muted">
              <tr>
                <th className="text-left font-normal">Table</th>
                <th className="text-right font-normal">New</th>
                <th className="text-right font-normal">Newer</th>
                <th className="text-right font-normal">Unchanged</th>
              </tr>
            </thead>
            <tbody>
              {pending.plan.map((p) => (
                <tr key={p.table}>
                  <td>{TABLE_LABELS[p.table]}</td>
                  <td className="text-right">{p.add}</td>
                  <td className="text-right">{p.update}</td>
                  <td className="text-right">{p.keep}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pending.warnings.map((w) => (
            <p key={w} className="text-warn">
              {w}
            </p>
          ))}
          <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label="Import mode">
            {(['merge', 'replace'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                className={`min-h-11 rounded-lg border ${mode === m ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted'}`}
                onClick={() => setMode(m)}
              >
                {m === 'merge' ? 'Merge (newer wins)' : 'Replace these tables'}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">
            {mode === 'merge'
              ? 'Adds new records and updates ones the file has a newer copy of. Nothing is deleted.'
              : 'Deletes what is on this phone in the tables listed, then loads the file. Use this to restore onto a new phone.'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => setPending(null)}>Cancel</Button>
            <Button
              variant={mode === 'replace' ? 'danger' : 'primary'}
              onClick={() =>
                void applyImport(pending.file, mode).then((plan) => {
                  setPending(null);
                  const n = plan.reduce((s, p) => s + (mode === 'replace' ? p.add + p.update + p.keep : p.add + p.update), 0);
                  setStatus(n === 0 ? 'Nothing new: this phone already has everything in that file.' : `Imported ${n.toLocaleString('en-GB')} records.`);
                })
              }
            >
              {mode === 'replace' ? 'Replace' : 'Import'}
            </Button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      {status && <p className="text-sm text-accent">{status}</p>}
    </Card>
  );
}
