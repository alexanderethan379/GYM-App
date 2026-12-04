import { trendSeries, type WeighInLike } from './bodyweight';
import { addDays, DAY_MS, parseDayKey, startOfDay } from '../lib/dates';
import { formatNumber, formatSigned } from '../lib/format';
import { bestE1RM, workingSets, type SetLike } from './strength';

export interface BlockLike {
  id: string;
  name: string;
  startDate: string; // yyyy-mm-dd
  endDate?: string; // yyyy-mm-dd, inclusive
}

export interface BlockSessionLike {
  id: string;
  at: string;
  blockId?: string;
}

export interface BlockSetLike extends SetLike {
  sessionId: string;
  exerciseId: string;
}

export interface ExerciseTrend {
  exerciseId: string;
  sessions: number;
  firstE1rm: number;
  lastE1rm: number;
  /** Least-squares slope of e1RM, as % of the first session per week. */
  gainPctPerWeek: number;
}

export interface BlockStats {
  blockId: string;
  name: string;
  start: Date;
  /** Exclusive end: the day after endDate, the next block's start, or tomorrow. */
  end: Date;
  weeks: number;
  sessions: number;
  sessionsPerWeek: number;
  hardSetsPerWeek: number;
  exercises: ExerciseTrend[];
  /** Mean e1RM gain across exercises trained at least twice, a week apart. */
  e1rmGainPctPerWeek?: number;
  weightStart?: number;
  weightEnd?: number;
  weightChangeKg?: number;
  weightChangeKgPerWeek?: number;
  confidence: 'low' | 'medium' | 'high';
}

/** Start and exclusive end of each block. Open blocks run until the next one starts, or until today. */
export function blockRange(block: BlockLike, blocks: readonly BlockLike[], now: Date): { start: Date; end: Date } {
  const start = parseDayKey(block.startDate) ?? startOfDay(now);
  const explicit = parseDayKey(block.endDate);
  if (explicit) return { start, end: addDays(explicit, 1) };
  const next = blocks
    .map((b) => parseDayKey(b.startDate))
    .filter((d): d is Date => !!d && d > start)
    .sort((a, b) => a.getTime() - b.getTime())[0];
  return { start, end: next ?? addDays(startOfDay(now), 1) };
}

/** Least-squares slope of y over x. */
export function slope(points: readonly { x: number; y: number }[]): number {
  const n = points.length;
  if (n < 2) return 0;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const num = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const den = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  return den === 0 ? 0 : num / den;
}

function trendOn(series: ReturnType<typeof trendSeries>, date: Date, before: boolean): number | undefined {
  if (before) return [...series].reverse().find((p) => p.date <= date)?.trend;
  return series.find((p) => p.date >= date)?.trend;
}

/**
 * SPEC 1: compare programme blocks by e1RM gain per week and bodyweight
 * change. A session belongs to the block it was tagged with, or (untagged)
 * the block whose dates contain it.
 */
export function compareBlocks(params: {
  blocks: readonly BlockLike[];
  sessions: readonly BlockSessionLike[];
  sets: readonly BlockSetLike[];
  weighIns: readonly WeighInLike[];
  now: Date;
  bodyweightKg?: number;
  trendWindowDays?: number;
  hardSetMaxRir?: number;
}): BlockStats[] {
  const { blocks, now } = params;
  const series = trendSeries([...params.weighIns], params.trendWindowDays ?? 7);
  const ranges = new Map(blocks.map((b) => [b.id, blockRange(b, blocks, now)]));
  const setsBySession = new Map<string, BlockSetLike[]>();
  for (const s of params.sets) setsBySession.set(s.sessionId, [...(setsBySession.get(s.sessionId) ?? []), s]);

  const ownerOf = (s: BlockSessionLike): string | undefined => {
    if (s.blockId && ranges.has(s.blockId)) return s.blockId;
    const t = new Date(s.at);
    return blocks.find((b) => {
      const r = ranges.get(b.id)!;
      return t >= r.start && t < r.end;
    })?.id;
  };

  return [...blocks]
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((block) => {
      const { start, end } = ranges.get(block.id)!;
      const lastDay = new Date(Math.min(end.getTime(), addDays(startOfDay(now), 1).getTime()));
      const days = Math.max(1, Math.round((lastDay.getTime() - start.getTime()) / DAY_MS));
      const weeks = days / 7;
      const sessions = params.sessions.filter((s) => ownerOf(s) === block.id).sort((a, b) => a.at.localeCompare(b.at));

      // e1RM per exercise per session.
      const perExercise = new Map<string, { x: number; y: number }[]>();
      let hardSets = 0;
      for (const s of sessions) {
        const sets = setsBySession.get(s.id) ?? [];
        hardSets += workingSets(sets).filter((x) => x.rir === undefined || x.rir <= (params.hardSetMaxRir ?? 4)).length;
        const byEx = new Map<string, BlockSetLike[]>();
        for (const x of sets) byEx.set(x.exerciseId, [...(byEx.get(x.exerciseId) ?? []), x]);
        for (const [exId, exSets] of byEx) {
          const e = bestE1RM(exSets, params.bodyweightKg);
          if (e <= 0) continue;
          perExercise.set(exId, [...(perExercise.get(exId) ?? []), { x: (new Date(s.at).getTime() - start.getTime()) / DAY_MS, y: e }]);
        }
      }
      const exercises: ExerciseTrend[] = [];
      for (const [exerciseId, pts] of perExercise) {
        if (pts.length < 2 || pts.at(-1)!.x - pts[0]!.x < 7) continue;
        exercises.push({
          exerciseId,
          sessions: pts.length,
          firstE1rm: pts[0]!.y,
          lastE1rm: pts.at(-1)!.y,
          gainPctPerWeek: ((slope(pts) * 7) / pts[0]!.y) * 100,
        });
      }
      const e1rmGain = exercises.length ? exercises.reduce((s, e) => s + e.gainPctPerWeek, 0) / exercises.length : undefined;

      const weightStart = trendOn(series, start, false);
      const weightEnd = trendOn(series, addDays(lastDay, -1), true);
      const hasWeight = weightStart !== undefined && weightEnd !== undefined;
      const confidence: BlockStats['confidence'] = weeks < 2 || exercises.length < 3 ? 'low' : weeks < 4 ? 'medium' : 'high';
      return {
        blockId: block.id,
        name: block.name,
        start,
        end,
        weeks,
        sessions: sessions.length,
        sessionsPerWeek: sessions.length / weeks,
        hardSetsPerWeek: hardSets / weeks,
        exercises,
        ...(e1rmGain !== undefined && { e1rmGainPctPerWeek: e1rmGain }),
        ...(hasWeight && {
          weightStart,
          weightEnd,
          weightChangeKg: weightEnd - weightStart,
          weightChangeKgPerWeek: (weightEnd - weightStart) / weeks,
        }),
        confidence,
      };
    });
}

/** One line comparing the two most recent blocks that have strength data. */
export function blockVerdict(stats: readonly BlockStats[]): string | undefined {
  const usable = stats.filter((s) => s.e1rmGainPctPerWeek !== undefined);
  if (usable.length < 2) return undefined;
  const [a, b] = usable.slice(-2) as [BlockStats, BlockStats];
  const better = b.e1rmGainPctPerWeek! >= a.e1rmGainPctPerWeek! ? b : a;
  const kgText = (s: BlockStats): string => (s.weightChangeKgPerWeek !== undefined ? formatSigned(s.weightChangeKgPerWeek, 2, ' kg') : 'no weight data');
  return `${better.name} gained strength faster: ${a.name} ${formatSigned(a.e1rmGainPctPerWeek!, 1, '%')} vs ${b.name} ${formatSigned(b.e1rmGainPctPerWeek!, 1, '%')} e1RM per week, with bodyweight ${kgText(a)} vs ${kgText(b)} per week (${formatNumber(a.hardSetsPerWeek, 0)} vs ${formatNumber(b.hardSetsPerWeek, 0)} hard sets a week).`;
}
