import { describe, expect, it } from 'vitest';
import { DEFAULT_COACH_CONFIG as config } from '../config';
import { nextMealRules, proteinPerFeed, proteinTopUp, type NextMealInput } from './nextMeal';

const at = (h: number, m = 0): Date => new Date(2026, 11, 2, h, m);
const food = (when: Date, protein: number, kcal = 500) => ({
  id: when.toISOString(),
  name: 'meal',
  at: when.toISOString(),
  protein,
  kcal,
  carbs: 50,
  fat: 15,
});

const input = (now: Date, over: Partial<NextMealInput> = {}): NextMealInput => ({
  now,
  entries: [],
  sessions: [],
  weightKg: 72.5,
  bedTime: '23:00',
  proteinTargetG: 145,
  kcalTarget: 3000,
  ...over,
});

describe('proteinPerFeed', () => {
  it('~0.4 g/kg rounded to 5 g', () => {
    expect(proteinPerFeed(72.5, config)).toBe(30);
    expect(proteinPerFeed(87.5, config)).toBe(35);
  });
});

describe('proteinTopUp', () => {
  it('SPEC example: 45 g → 250 g Greek yoghurt + a whey shake', () => {
    expect(proteinTopUp(45)).toBe('250 g Greek yoghurt + a whey shake');
  });
  it('smallest single item that covers a small gap', () => {
    expect(proteinTopUp(18)).toBe('3 eggs');
    expect(proteinTopUp(24)).toBe('a whey shake');
  });
  it('three items for a big gap', () => {
    expect(proteinTopUp(65)).toBe('250 g Greek yoghurt, a whey shake + 200 g cottage cheese');
  });
});

describe('nextMealRules (SPEC 5b)', () => {
  it('SPEC example: gym finished 16:30 → eat by 18:00, 35 g protein, 70 g carbs', () => {
    const recs = nextMealRules(
      input(at(16, 45), {
        weightKg: 87.5,
        entries: [food(at(12), 40)],
        sessions: [{ at: at(15, 20).toISOString(), finishedAt: at(16, 30).toISOString() }],
      }),
      config,
    );
    expect(recs).toHaveLength(1);
    expect(recs[0]!.message).toBe('Gym finished 16:30. Eat by 18:00: aim for 35 g protein, 70 g carbs.');
    expect(recs[0]!.nextAction).toBe('Eat by 18:00');
  });

  it('post-workout reminder disappears once a protein feed is logged after the session', () => {
    const recs = nextMealRules(
      input(at(17, 30), {
        entries: [food(at(12), 40), food(at(17), 35)],
        sessions: [{ at: at(15, 20).toISOString(), finishedAt: at(16, 30).toISOString() }],
      }),
      config,
    );
    expect(recs.find((r) => r.id === 'post-workout')).toBeUndefined();
  });

  it('next feed 3–5 h after the last one', () => {
    const [r] = nextMealRules(input(at(9), { entries: [food(at(8), 35)] }), config);
    expect(r!.message).toBe('Next meal 11:00–13:00: aim for 30 g protein.');
    expect(r!.because).toContain('1 protein feed so far (target 4–5 a day)');
  });

  it('inside the gap window: eat by the end of it', () => {
    const [r] = nextMealRules(input(at(11, 30), { entries: [food(at(8), 35)] }), config);
    expect(r!.nextAction).toBe('Eat by 13:00');
  });

  it('overdue: eat now', () => {
    const [r] = nextMealRules(input(at(14), { entries: [food(at(8), 35)] }), config);
    expect(r!.message).toBe("It's been 6 h since your last protein feed. Eat now: aim for 30 g protein.");
  });

  it('a low-protein snack is not a feed', () => {
    const [r] = nextMealRules(input(at(10), { entries: [food(at(9), 5, 200)] }), config);
    expect(r!.title).toBe('First protein feed');
  });

  it('SPEC example: end-of-day check, 45 g short with 3 h until bed', () => {
    const recs = nextMealRules(input(at(20), { entries: [food(at(8), 50, 1400), food(at(13), 50, 1500)], proteinTargetG: 145 }), config);
    expect(recs).toHaveLength(1);
    expect(recs[0]!.message).toBe('45 g protein short with 3 h until bed, e.g. 250 g Greek yoghurt + a whey shake.');
  });

  it('end-of-day check also flags a big calorie gap', () => {
    const [r] = nextMealRules(input(at(20), { entries: [food(at(8), 50, 1000), food(at(13), 50, 1000)] }), config);
    expect(r!.message).toMatch(/You're also 1,000 kcal under target/);
  });

  it('nothing to say when protein is on track near bedtime', () => {
    expect(nextMealRules(input(at(21), { entries: [food(at(8), 80), food(at(18), 70)] }), config)).toEqual([]);
  });
});
