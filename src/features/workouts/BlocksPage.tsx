import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useCoachConfig, useExercises, useProfile } from '../../app/hooks';
import { listBlocks, startBlock } from '../../db/bodyRepo';
import { db } from '../../db/db';
import { alive } from '../../db/repo';
import { blockVerdict, compareBlocks, type BlockStats } from '../../domain/blocks';
import { addDays } from '../../lib/dates';
import { formatDate, formatNumber, formatSigned } from '../../lib/format';
import { Badge, Button, Card, Empty, Input, Label, PageHeader } from '../../ui/kit';

export function BlocksPage(): ReactNode {
  const profile = useProfile();
  const config = useCoachConfig();
  const exercises = useExercises();
  const data = useLiveQuery(async () => {
    const [blocks, sessions, sets, weighIns, programmes] = await Promise.all([
      listBlocks(),
      db.sessions.toArray(),
      db.sets.toArray(),
      db.weighIns.orderBy('at').toArray(),
      db.programmes.toArray(),
    ]);
    return { blocks, sessions: sessions.filter(alive), sets: sets.filter(alive), weighIns: weighIns.filter(alive), programmes: programmes.filter(alive) };
  }, []);
  const [name, setName] = useState('');
  const [programmeId, setProgrammeId] = useState('');
  const [open, setOpen] = useState(false);

  if (!data || !profile || !exercises) return <Empty>Loading…</Empty>;
  const now = new Date();
  const latestKg = data.weighIns.at(-1)?.kg;
  const stats = compareBlocks({
    blocks: data.blocks,
    sessions: data.sessions,
    sets: data.sets,
    weighIns: data.weighIns,
    now,
    ...(latestKg !== undefined && { bodyweightKg: latestKg }),
    trendWindowDays: config.body.trendWindowDays,
    hardSetMaxRir: config.training.hardSetMaxRir,
  });
  const verdict = blockVerdict(stats);

  return (
    <div className="pb-24">
      <PageHeader title="Blocks" />
      <div className="space-y-4 px-4">
        <p className="text-sm text-muted">
          A block is a stretch of training on one plan (e.g. “High volume, weeks 1–6”). New workouts are tagged with the active block, so blocks can be compared by strength gained per week and
          bodyweight change.
        </p>
        {verdict && (
          <Card className="border-accent/50 bg-accent/10 text-sm">
            <p className="font-semibold">Comparison</p>
            <p className="mt-1">{verdict}</p>
            <p className="mt-1 text-xs text-muted">
              e1RM gain = average across exercises trained at least twice in a block, a week or more apart. Gaining weight faster also helps strength, so compare both columns.
            </p>
          </Card>
        )}
        {stats.length === 0 && <Empty>No blocks yet.</Empty>}
        {[...stats].reverse().map((s) => (
          <BlockCard key={s.blockId} s={s} active={s.blockId === profile.activeBlockId} names={exercises} />
        ))}

        {open ? (
          <Card>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                void startBlock(name.trim(), programmeId ? { programmeId } : {}).then(() => {
                  setOpen(false);
                  setName('');
                });
              }}
            >
              <label className="block">
                <Label>Block name</Label>
                <Input placeholder="e.g. Low volume, weeks 7–12" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="block">
                <Label>Programme</Label>
                <select
                  className="min-h-12 w-full rounded-xl border border-line bg-surface-2 px-3 text-white"
                  value={programmeId}
                  onChange={(e) => setProgrammeId(e.target.value)}
                >
                  <option value="">Keep the current programme</option>
                  {data.programmes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-muted">Starts today. The current block ends {formatDate(addDays(now, -1))}.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" variant="primary" disabled={!name.trim()}>
                  Start block
                </Button>
              </div>
            </form>
          </Card>
        ) : (
          <Button variant="primary" className="w-full" onClick={() => setOpen(true)}>
            Start a new block
          </Button>
        )}
      </div>
    </div>
  );
}

function BlockCard({ s, active, names }: { s: BlockStats; active: boolean; names: Map<string, { name: string }> }): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{s.name}</p>
          <p className="text-xs text-muted">
            {formatDate(s.start)} – {active ? 'now' : formatDate(addDays(s.end, -1))} · {formatNumber(s.weeks, 1)} weeks
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {active && <Badge>Active</Badge>}
          {s.confidence === 'low' && <Badge tone="warn">Low confidence</Badge>}
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted">e1RM gain</dt>
          <dd className="text-lg font-bold">{s.e1rmGainPctPerWeek !== undefined ? `${formatSigned(s.e1rmGainPctPerWeek, 1, '%')}/wk` : '–'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Bodyweight</dt>
          <dd className="text-lg font-bold">{s.weightChangeKgPerWeek !== undefined ? `${formatSigned(s.weightChangeKgPerWeek, 2, ' kg')}/wk` : '–'}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Sessions</dt>
          <dd>
            {s.sessions} ({formatNumber(s.sessionsPerWeek, 1)}/wk)
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Hard sets</dt>
          <dd>{formatNumber(s.hardSetsPerWeek, 0)}/wk</dd>
        </div>
      </dl>
      {s.exercises.length > 0 && (
        <button type="button" className="mt-1 min-h-11 text-sm text-accent" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide exercises' : `${s.exercises.length} exercises…`}
        </button>
      )}
      {open && (
        <ul className="space-y-1 text-sm">
          {[...s.exercises]
            .sort((a, b) => b.gainPctPerWeek - a.gainPctPerWeek)
            .map((e) => (
              <li key={e.exerciseId} className="flex justify-between gap-2">
                <span>{names.get(e.exerciseId)?.name ?? e.exerciseId}</span>
                <span className="text-muted">
                  {formatNumber(e.firstE1rm, 1)} → {formatNumber(e.lastE1rm, 1)} kg · {formatSigned(e.gainPctPerWeek, 1, '%')}/wk
                </span>
              </li>
            ))}
        </ul>
      )}
    </Card>
  );
}
