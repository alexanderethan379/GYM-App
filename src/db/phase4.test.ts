import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG as config } from '../coach/config';
import { reviewWeekFor } from '../coach/review';
import { blockVerdict, compareBlocks } from '../domain/blocks';
import { dayKey } from '../lib/format';
import { addMeasurement, listBlocks, listMeasurements, startBlock } from './bodyRepo';
import { Lean80DB } from './db';
import { generateDemoHistory, loadDemoData } from './demo';
import { ensureSeeded, getProfile } from './repo';
import { generateReview, getReview, markReviewSeen } from './reviewRepo';

let database: Lean80DB;
const now = new Date(2026, 11, 4, 15); // Friday

beforeEach(async () => {
  database = new Lean80DB(`test-${crypto.randomUUID()}`);
  await ensureSeeded(database);
});

describe('demo history (Phase 4)', () => {
  it('covers six weeks in two blocks with weekly measurements', () => {
    const d = generateDemoHistory(now);
    expect(d.blocks.map((b) => [b.id, b.startDate, b.endDate])).toEqual([
      ['block-low-volume', '2026-10-23', '2026-11-12'],
      ['block-current', '2026-11-13', undefined],
    ]);
    expect(d.sessions.length).toBe(36);
    expect(d.measurements).toHaveLength(6);
    // No duplicate days where the blocks meet.
    expect(new Set(d.checkIns.map((c) => c.day)).size).toBe(d.checkIns.length);
    expect(d.checkIns.every((c) => c.energy !== undefined)).toBe(true);
  });

  it('gives the block comparison two blocks to compare', () => {
    const d = generateDemoHistory(now);
    const stats = compareBlocks({ blocks: d.blocks, sessions: d.sessions, sets: d.sets, weighIns: d.weighIns, now });
    expect(stats).toHaveLength(2);
    expect(stats.every((s) => s.e1rmGainPctPerWeek !== undefined && s.weightChangeKgPerWeek !== undefined)).toBe(true);
    expect(stats[1]!.hardSetsPerWeek).toBeGreaterThan(stats[0]!.hardSetsPerWeek);
    expect(blockVerdict(stats)).toBeDefined();
  });
});

describe('weekly review repository', () => {
  it('generates and saves last week\'s review, then reuses it', async () => {
    await loadDemoData(database, now);
    const week = reviewWeekFor(now, config);
    expect(dayKey(week)).toBe('2026-11-23');
    const { review, record } = await generateReview(week, now, config, database);
    expect(review.complete).toBe(true);
    expect(review.sessions).toMatchObject({ done: 6, planned: 6 });
    expect(review.summary).toMatch(/^6\/6 sessions, \d+ PRs?, [+-]\d\.\d kg trend: (on|above|below) target\.$/);
    expect(review.intake.loggedDays).toBe(7);
    expect(review.cardio.minutes).toBe(120);
    expect(record?.summary).toBe(review.summary);

    const again = await generateReview(week, new Date(2026, 11, 5), config, database);
    expect(again.record?.id).toBe(record?.id);
    await markReviewSeen('2026-11-23', database);
    expect((await getReview('2026-11-23', database))?.seenAt).toBeDefined();
  });

  it('does not save the current, unfinished week', async () => {
    await loadDemoData(database, now);
    const { review, record } = await generateReview(new Date(2026, 10, 30), now, config, database);
    expect(review.complete).toBe(false);
    expect(record).toBeUndefined();
  });
});

describe('blocks and measurements', () => {
  it('starting a block ends the current one and switches programme', async () => {
    await loadDemoData(database, now);
    const b = await startBlock('Low volume test', { programmeId: 'prog-ppl-original', today: now }, database);
    const blocks = await listBlocks(database);
    expect(blocks.find((x) => x.id === 'block-current')!.endDate).toBe('2026-12-03');
    const profile = await getProfile(database);
    expect(profile.activeBlockId).toBe(b.id);
    expect(profile.activeProgrammeId).toBe('prog-ppl-original');
  });

  it('adds measurements, leaving blanks out', async () => {
    await addMeasurement({ at: now.toISOString(), waistCm: 78, armCm: undefined }, database);
    const [m] = await listMeasurements(database);
    expect(m).toMatchObject({ waistCm: 78 });
    expect('armCm' in m!).toBe(false);
  });
});
