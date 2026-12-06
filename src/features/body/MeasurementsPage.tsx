import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useCoachConfig } from '../../app/hooks';
import { waistRule } from '../../coach/rules/measurements';
import { addMeasurement, deleteMeasurement, listMeasurements } from '../../db/bodyRepo';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import type { Measurement } from '../../db/types';
import { formatDate, formatNumber, formatSigned, toLocalInputValue } from '../../lib/format';
import { Button, Card, Empty, Input, Label, PageHeader } from '../../ui/kit';
import { CoachCard } from '../coach/CoachCard';

const FIELDS = [
  ['waistCm', 'Waist'],
  ['chestCm', 'Chest'],
  ['armCm', 'Arm'],
  ['thighCm', 'Thigh'],
] as const;
type Field = (typeof FIELDS)[number][0];

export function MeasurementsPage(): ReactNode {
  const config = useCoachConfig();
  const rows = useLiveQuery(() => listMeasurements(), []);
  const weighIns = useLiveQuery(async () => (await db.weighIns.orderBy('at').toArray()).filter(alive), []);
  const [values, setValues] = useState<Record<Field, string>>({ waistCm: '', chestCm: '', armCm: '', thighCm: '' });
  const [at, setAt] = useState(() => toLocalInputValue(new Date()));

  if (!rows || !weighIns) return <Empty>Loading…</Empty>;
  const num = (s: string): number | undefined => {
    const n = Number(s.replace(',', '.'));
    return s.trim() && n > 10 && n < 250 ? n : undefined;
  };
  const parsed = Object.fromEntries(FIELDS.map(([k]) => [k, num(values[k])])) as Record<Field, number | undefined>;
  const any = Object.values(parsed).some((v) => v !== undefined);
  const latest = rows.at(-1);
  const rec = waistRule(rows, weighIns, config);

  return (
    <div className="pb-dock">
      <PageHeader title="Measurements" />
      <div className="space-y-4 px-4">
        <Card>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!any) return;
              void addMeasurement({ at: new Date(at).toISOString(), ...parsed }).then(() => setValues({ waistCm: '', chestCm: '', armCm: '', thighCm: '' }));
            }}
          >
            <p className="text-sm text-muted">Weekly, same time (e.g. Saturday morning before food), tape snug but not tight. Leave blanks for anything you skip.</p>
            <div className="grid grid-cols-2 gap-2">
              {FIELDS.map(([k, label]) => (
                <label key={k}>
                  <Label>{label} (cm)</Label>
                  <Input
                    inputMode="decimal"
                    placeholder={latest?.[k] !== undefined ? formatNumber(latest[k]!, 1) : ''}
                    value={values[k]}
                    onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
                  />
                </label>
              ))}
            </div>
            <label className="block">
              <Label>When</Label>
              <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
            </label>
            <Button type="submit" variant="primary" className="w-full" disabled={!any}>
              Save measurements
            </Button>
          </form>
        </Card>

        {rec ? (
          <CoachCard rec={rec} />
        ) : (
          rows.filter((r) => r.waistCm !== undefined).length >= 2 && <p className="text-sm text-muted">Waist is not rising faster than weight. 👍</p>
        )}

        <MeasurementList rows={rows} />
        <Link to="/body/photos" className="flex min-h-14 items-center justify-between rounded-2xl border border-line bg-surface px-4 active:bg-surface-2">
          <span className="font-semibold">Progress photos</span>
          <span className="text-sm text-accent">Compare ›</span>
        </Link>
      </div>
    </div>
  );
}

function MeasurementList({ rows }: { rows: Measurement[] }): ReactNode {
  if (rows.length === 0) return <Empty>No measurements yet.</Empty>;
  const first = rows[0]!;
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">History</h2>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-sm">
          <thead className="bg-surface text-muted">
            <tr>
              <th className="p-2 text-left font-normal">Date</th>
              {FIELDS.map(([k, l]) => (
                <th key={k} className="p-2 text-right font-normal">
                  {l}
                </th>
              ))}
              <th className="w-11" />
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="p-2">{formatDate(r.at).slice(0, 5)}</td>
                {FIELDS.map(([k]) => (
                  <td key={k} className="p-2 text-right">
                    {r[k] !== undefined ? formatNumber(r[k]!, 1) : '–'}
                  </td>
                ))}
                <td>
                  <button type="button" aria-label="Delete measurement" className="min-h-11 min-w-11 text-muted" onClick={() => void deleteMeasurement(r.id)}>
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          {rows.length > 1 && (
            <tfoot className="border-t border-line text-muted">
              <tr>
                <td className="p-2">Change</td>
                {FIELDS.map(([k]) => {
                  const a = first[k];
                  const b = [...rows].reverse().find((x) => x[k] !== undefined)?.[k];
                  return (
                    <td key={k} className="p-2 text-right">
                      {a !== undefined && b !== undefined ? formatSigned(b - a, 1) : '–'}
                    </td>
                  );
                })}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
