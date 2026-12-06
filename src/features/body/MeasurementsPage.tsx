import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useCoachConfig } from '../../app/hooks';
import { waistRule } from '../../coach/rules/measurements';
import { addMeasurement, addPhoto, deleteMeasurement, deletePhoto, listMeasurements, listPhotos } from '../../db/bodyRepo';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import type { Measurement, PhotoPose, ProgressPhoto } from '../../db/types';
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
        <Photos />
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

const POSES: PhotoPose[] = ['front', 'side', 'back', 'other'];

/** Scales a photo down to at most 1280 px and re-encodes it as JPEG, so local storage stays small. */
async function shrink(file: File): Promise<{ data: ArrayBuffer; mime: string; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the photo'))), 'image/jpeg', 0.82));
  return { data: await blob.arrayBuffer(), mime: 'image/jpeg', width, height };
}

function usePhotoUrl(photo: ProgressPhoto | undefined): string | undefined {
  const url = useMemo(() => (photo ? URL.createObjectURL(new Blob([photo.data], { type: photo.mime })) : undefined), [photo]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  return url;
}

function Thumb({ photo, selected, onSelect }: { photo: ProgressPhoto; selected: boolean; onSelect: () => void }): ReactNode {
  const url = usePhotoUrl(photo);
  return (
    <button type="button" onClick={onSelect} className={`relative aspect-[3/4] overflow-hidden rounded-lg border-2 ${selected ? 'border-accent' : 'border-transparent'}`}>
      {url && <img src={url} alt={`${photo.pose} ${formatDate(photo.at)}`} className="h-full w-full object-cover" />}
      <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1 text-[11px]">
        {formatDate(photo.at).slice(0, 5)} · {photo.pose}
      </span>
    </button>
  );
}

function Big({ photo, label }: { photo: ProgressPhoto | undefined; label: string }): ReactNode {
  const url = usePhotoUrl(photo);
  return (
    <figure className="flex-1">
      <div className="aspect-[3/4] overflow-hidden rounded-lg bg-surface-2">{url && <img src={url} alt={label} className="h-full w-full object-cover" />}</div>
      <figcaption className="mt-1 text-center text-xs text-muted">{photo ? `${label}: ${formatDate(photo.at)}` : label}</figcaption>
    </figure>
  );
}

function Photos(): ReactNode {
  const photos = useLiveQuery(() => listPhotos(), []);
  const [pose, setPose] = useState<PhotoPose>('front');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | undefined>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (!photos) return null;

  const samePose = photos.filter((p) => p.pose === pose);
  const chosen = photos.find((p) => p.id === selected) ?? samePose.at(-1);
  const firstOfPose = photos.find((p) => p.pose === chosen?.pose);

  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">Progress photos</h2>
      <p className="text-sm text-muted">Stored only on this phone (they are in a backup only if you tick “include photos”). Same spot, light and pose each time.</p>
      <div className="grid grid-cols-4 gap-1">
        {POSES.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={pose === p}
            onClick={() => {
              setPose(p);
              setSelected(undefined);
            }}
            className={`min-h-11 rounded-lg border text-sm capitalize ${pose === p ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted'}`}
          >
            {p}
          </button>
        ))}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setBusy(true);
          setError('');
          void shrink(file)
            .then((img) => addPhoto({ at: new Date().toISOString(), pose, ...img }))
            .then((p) => setSelected(p.id))
            .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the photo'))
            .finally(() => setBusy(false));
        }}
      />
      <Button variant="primary" className="w-full" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Saving…' : `Add ${pose} photo`}
      </Button>
      {error && <p className="text-sm text-danger">{error}</p>}

      {chosen && (
        <Card className="space-y-2 p-3">
          <div className="flex gap-2">
            <Big photo={firstOfPose !== chosen ? firstOfPose : undefined} label="First" />
            <Big photo={chosen} label="Selected" />
          </div>
          {confirmDelete ? (
            <Button
              variant="danger"
              className="w-full"
              onClick={() =>
                void deletePhoto(chosen.id).then(() => {
                  setSelected(undefined);
                  setConfirmDelete(false);
                })
              }
            >
              Tap again to delete this photo
            </Button>
          ) : (
            <Button variant="ghost" className="w-full" onClick={() => setConfirmDelete(true)}>
              Delete selected photo
            </Button>
          )}
        </Card>
      )}
      {photos.length > 0 && (
        <div className="grid grid-cols-4 gap-1">
          {[...photos].reverse().map((p) => (
            <Thumb
              key={p.id}
              photo={p}
              selected={p.id === chosen?.id}
              onSelect={() => {
                setSelected(p.id);
                setConfirmDelete(false);
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
