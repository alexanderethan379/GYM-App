import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useCoachConfig } from '../../app/hooks';
import { addPhoto, deletePhoto, listPhotos } from '../../db/bodyRepo';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import type { PhotoPose, ProgressPhoto } from '../../db/types';
import { trendWeightOn, type WeighInLike } from '../../domain/bodyweight';
import { daysBetween } from '../../lib/dates';
import { formatDate, formatNumber, formatSigned } from '../../lib/format';
import { Button, Empty, PageHeader } from '../../ui/kit';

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

function Thumb({ photo, role, onSelect }: { photo: ProgressPhoto; role?: 'before' | 'after'; onSelect: () => void }): ReactNode {
  const url = usePhotoUrl(photo);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={!!role}
      className={`relative aspect-[3/4] overflow-hidden rounded-lg border-2 ${role === 'after' ? 'border-accent' : role === 'before' ? 'border-info' : 'border-transparent'}`}
    >
      {url && <img src={url} alt={`${photo.pose} ${formatDate(photo.at)}`} className="h-full w-full object-cover" />}
      {role && <span className={`absolute top-1 left-1 rounded px-1 text-[10px] font-bold uppercase ${role === 'after' ? 'bg-accent text-accent-ink' : 'bg-info text-bg'}`}>{role}</span>}
      <span className="num absolute inset-x-0 bottom-0 bg-black/60 px-1 text-[11px]">{formatDate(photo.at).slice(0, 5)}</span>
    </button>
  );
}

function Tag({ side, photo, kg }: { side: 'before' | 'after'; photo: ProgressPhoto; kg: number | undefined }): ReactNode {
  return (
    <div className={`pointer-events-none absolute top-2 ${side === 'before' ? 'left-2' : 'right-2 text-right'} rounded-lg bg-black/65 px-2 py-1 backdrop-blur-sm`}>
      <p className={`text-[10px] font-bold tracking-wider uppercase ${side === 'before' ? 'text-info' : 'text-accent'}`}>{side}</p>
      <p className="num text-xs text-ink">{formatDate(photo.at)}</p>
      <p className="num text-xs text-soft">{kg !== undefined ? `${formatNumber(kg, 1)} kg` : 'no weigh-in'}</p>
    </div>
  );
}

/** Before/after with a draggable divider: drag anywhere on the photo, or use the slider below it. */
export function CompareSlider({ before, after, beforeKg, afterKg }: { before: ProgressPhoto; after: ProgressPhoto; beforeKg?: number; afterKg?: number }): ReactNode {
  const a = usePhotoUrl(before);
  const b = usePhotoUrl(after);
  const [pos, setPos] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const move = (e: PointerEvent<HTMLDivElement>): void => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setPos(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
  };
  return (
    <div>
      <div
        ref={box}
        className="relative aspect-[3/4] touch-none overflow-hidden rounded-2xl bg-surface-2 select-none"
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={(e) => dragging.current && move(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        {a && <img src={a} alt={`Before, ${formatDate(before.at)}`} className="absolute inset-0 h-full w-full object-cover" draggable={false} />}
        {b && (
          <img
            src={b}
            alt={`After, ${formatDate(after.at)}`}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
            draggable={false}
          />
        )}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent" style={{ left: `${pos}%` }}>
          <div className="absolute top-1/2 left-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-accent text-accent-ink shadow-lg shadow-black/50">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M9 6l-6 6 6 6M15 6l6 6-6 6" />
            </svg>
          </div>
        </div>
        <Tag side="before" photo={before} kg={beforeKg} />
        <Tag side="after" photo={after} kg={afterKg} />
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(pos)}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Divider position: left shows before, right shows after"
        className="mt-3 h-11 w-full accent-[var(--color-accent)]"
      />
    </div>
  );
}

function SideBySide({ before, after, beforeKg, afterKg }: { before: ProgressPhoto; after: ProgressPhoto; beforeKg?: number; afterKg?: number }): ReactNode {
  const a = usePhotoUrl(before);
  const b = usePhotoUrl(after);
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {(
        [
          ['before', before, a, beforeKg],
          ['after', after, b, afterKg],
        ] as const
      ).map(([side, p, url, kg]) => (
        <div key={side} className="relative aspect-[3/4] overflow-hidden rounded-xl bg-surface-2">
          {url && <img src={url} alt={`${side}, ${formatDate(p.at)}`} className="h-full w-full object-cover" />}
          <Tag side={side} photo={p} kg={kg} />
        </div>
      ))}
    </div>
  );
}

export function PhotosPage(): ReactNode {
  const config = useCoachConfig();
  const photos = useLiveQuery(() => listPhotos(), []);
  const weighIns = useLiveQuery(async () => (await db.weighIns.orderBy('at').toArray()).filter(alive), []);
  const [pose, setPose] = useState<PhotoPose>('front');
  const [mode, setMode] = useState<'slider' | 'side'>('slider');
  const [picking, setPicking] = useState<'before' | 'after'>('after');
  const [beforeId, setBeforeId] = useState<string | undefined>();
  const [afterId, setAfterId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (!photos || !weighIns) return <Empty>Loading…</Empty>;

  const ofPose = photos.filter((p) => p.pose === pose);
  const before = ofPose.find((p) => p.id === beforeId) ?? ofPose[0];
  const after = ofPose.find((p) => p.id === afterId) ?? ofPose.at(-1);
  const kgOn = (p: ProgressPhoto | undefined): number | undefined => (p ? trendWeightOn(weighIns as WeighInLike[], new Date(p.at), config.body.trendWindowDays) : undefined);
  const beforeKg = kgOn(before);
  const afterKg = kgOn(after);
  const canCompare = before && after && before.id !== after.id;
  const days = canCompare ? Math.abs(daysBetween(new Date(before.at), new Date(after.at))) : 0;
  const selected = picking === 'before' ? before : after;

  return (
    <div className="pb-dock">
      <PageHeader title="Photos" />
      <div className="space-y-3 px-4">
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-line p-1">
          {POSES.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={pose === p}
              onClick={() => {
                setPose(p);
                setBeforeId(undefined);
                setAfterId(undefined);
                setConfirmDelete(false);
              }}
              className={`min-h-10 rounded-lg text-sm capitalize ${pose === p ? 'bg-surface-2 font-semibold text-ink' : 'text-muted'}`}
            >
              {p}
            </button>
          ))}
        </div>

        {canCompare ? (
          <section className="space-y-2" aria-label="Compare photos">
            {mode === 'slider' ? (
              <CompareSlider before={before} after={after} {...(beforeKg !== undefined && { beforeKg })} {...(afterKg !== undefined && { afterKg })} />
            ) : (
              <SideBySide before={before} after={after} {...(beforeKg !== undefined && { beforeKg })} {...(afterKg !== undefined && { afterKg })} />
            )}
            <div className="flex items-center justify-between gap-2">
              <p className="num text-sm">
                <span className="text-muted">{Math.round(days / 7) >= 2 ? `${Math.round(days / 7)} weeks` : `${days} days`}</span>
                {beforeKg !== undefined && afterKg !== undefined && <span className="ml-2 font-semibold text-accent">{formatSigned(afterKg - beforeKg, 1, ' kg')}</span>}
              </p>
              <div className="grid grid-cols-2 rounded-lg border border-line p-0.5 text-xs">
                {(['slider', 'side'] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`min-h-9 rounded-md px-2.5 ${mode === m ? 'bg-surface-2 font-semibold' : 'text-muted'}`}>
                    {m === 'slider' ? 'Slider' : 'Side by side'}
                  </button>
                ))}
              </div>
            </div>
          </section>
        ) : (
          <Empty>{ofPose.length === 0 ? `No ${pose} photos yet.` : `Add a second ${pose} photo to compare.`}</Empty>
        )}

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
              .then((p) => setAfterId(p.id))
              .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not save the photo'))
              .finally(() => setBusy(false));
          }}
        />
        <Button variant="primary" className="w-full" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Saving…' : `Add ${pose} photo`}
        </Button>
        {error && <p className="text-sm text-danger">{error}</p>}

        {ofPose.length > 1 && (
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="eyebrow">Tap a photo to set</p>
              <div className="grid grid-cols-2 rounded-lg border border-line p-0.5 text-xs">
                {(['before', 'after'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={picking === r}
                    onClick={() => setPicking(r)}
                    className={`min-h-9 rounded-md px-3 capitalize ${picking === r ? (r === 'before' ? 'bg-info font-semibold text-bg' : 'bg-accent font-semibold text-accent-ink') : 'text-muted'}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[...ofPose].reverse().map((p) => (
                <Thumb
                  key={p.id}
                  photo={p}
                  {...(p.id === before?.id ? { role: 'before' as const } : p.id === after?.id ? { role: 'after' as const } : {})}
                  onSelect={() => {
                    if (picking === 'before') setBeforeId(p.id);
                    else setAfterId(p.id);
                    setConfirmDelete(false);
                  }}
                />
              ))}
            </div>
          </section>
        )}

        {selected &&
          (confirmDelete ? (
            <Button
              variant="danger"
              className="w-full"
              onClick={() =>
                void deletePhoto(selected.id).then(() => {
                  setBeforeId(undefined);
                  setAfterId(undefined);
                  setConfirmDelete(false);
                })
              }
            >
              Tap again to delete the {picking} photo ({formatDate(selected.at)})
            </Button>
          ) : (
            <Button variant="ghost" className="w-full" onClick={() => setConfirmDelete(true)}>
              Delete the {picking} photo
            </Button>
          ))}
        <p className="text-xs text-muted">Stored only on this phone (in a backup only if you tick “include photos”). Same spot, light and pose each time makes the slider line up. Weights are the 7-day trend on the photo day.</p>
      </div>
    </div>
  );
}
