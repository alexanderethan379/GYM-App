import type { Muscle } from '../domain/muscles';
import { baseRecord } from '../lib/ids';
import { PROFILE_ID } from './db';
import type { Equipment, Exercise, Profile, Programme, ProgrammeExercise } from './types';

/** Ethan's details from SPEC.md. Everything here is editable in Settings. */
export function defaultProfile(now = new Date()): Profile {
  return {
    ...baseRecord(now),
    id: PROFILE_ID,
    name: 'Ethan',
    age: 19,
    sex: 'male',
    heightCm: 180,
    startWeightKg: 72.5,
    goalWeightKg: 80,
    bodyFatPct: 12.5,
    priorityMuscles: ['side-delts', 'upper-back', 'chest'],
    laggingMuscles: ['quads', 'hamstrings', 'glutes', 'calves'],
    unavailable: [
      { day: 4, start: '14:00', end: '20:00' },
      { day: 0, start: '14:00', end: '20:00' },
    ],
    wakeTime: '08:00',
    bedTime: '23:00',
    activityFactor: 1.55,
    dailyStepTarget: 10000,
    barKg: 20,
    platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
    incrementKg: { barbell: 2.5, dumbbell: 2, machine: 5, cable: 2.5, bodyweight: 2.5, kettlebell: 4, other: 2.5 },
    defaultRestSec: 120,
    dumbbellPerHand: true,
    activeProgrammeId: 'prog-ppl',
    activeBlockId: 'block-current',
    restDays: [0],
  };
}

type Def = [id: string, name: string, equipment: Equipment, primary: Muscle[], secondary: Muscle[]];

const EXERCISES: Def[] = [
  // Push
  ['ex-incline-db-press', 'Incline DB press', 'dumbbell', ['chest'], ['front-delts', 'triceps']],
  ['ex-pec-deck', 'Pec deck', 'machine', ['chest'], []],
  ['ex-decline-press', 'Decline chest press', 'machine', ['chest'], ['triceps']],
  ['ex-cable-lateral', 'Cable lateral raise', 'cable', ['side-delts'], []],
  ['ex-cable-front-raise', 'Cable front raise', 'cable', ['front-delts'], []],
  ['ex-sa-pushdown', 'Single-arm triceps pushdown', 'cable', ['triceps'], []],
  ['ex-overhead-ext', 'Overhead triceps extension', 'cable', ['triceps'], []],
  // Pull
  ['ex-wide-pulldown', 'Wide-grip pulldown', 'cable', ['lats'], ['upper-back', 'biceps']],
  ['ex-close-pulldown', 'Close-grip pulldown', 'cable', ['lats'], ['biceps']],
  ['ex-rear-delt-fly', 'Single-arm rear delt cable fly', 'cable', ['rear-delts'], ['upper-back']],
  ['ex-close-row', 'Close-grip row', 'cable', ['upper-back', 'lats'], ['biceps']],
  ['ex-wide-row', 'Wide-grip row', 'cable', ['upper-back'], ['rear-delts', 'biceps']],
  ['ex-hammer-curl', 'DB hammer curl', 'dumbbell', ['biceps'], ['forearms']],
  ['ex-preacher-curl', 'Machine preacher curl', 'machine', ['biceps'], []],
  // Legs
  ['ex-leg-extension', 'Leg extension', 'machine', ['quads'], []],
  ['ex-ham-curl', 'Hamstring curl', 'machine', ['hamstrings'], []],
  ['ex-calf-raise', 'Calf raise', 'machine', ['calves'], []],
  ['ex-rdl', 'Romanian deadlift', 'barbell', ['hamstrings'], ['glutes', 'lower-back']],
  ['ex-leg-press', 'Leg press', 'machine', ['quads'], ['glutes']],
  ['ex-abductor', 'Hip abductor', 'machine', ['abductors'], ['glutes']],
  // Abs
  ['ex-cable-crunch', 'Cable crunch', 'cable', ['abs'], []],
  ['ex-kb-side-bend', 'Kettlebell side bend', 'kettlebell', ['obliques'], []],
  // Common extras for the programme builder
  ['ex-pull-up', 'Pull-up', 'bodyweight', ['lats'], ['biceps', 'upper-back']],
  ['ex-dip', 'Dip', 'bodyweight', ['chest', 'triceps'], ['front-delts']],
  ['ex-hack-squat', 'Hack squat', 'machine', ['quads'], ['glutes']],
  ['ex-bench-press', 'Bench press', 'barbell', ['chest'], ['triceps', 'front-delts']],
  ['ex-db-lateral', 'DB lateral raise', 'dumbbell', ['side-delts'], []],
  ['ex-hip-thrust', 'Hip thrust', 'barbell', ['glutes'], ['hamstrings']],
];

export function defaultExercises(now = new Date()): Exercise[] {
  return EXERCISES.map(([id, name, equipment, primaryMuscles, secondaryMuscles]) => ({
    ...baseRecord(now),
    id,
    name,
    equipment,
    primaryMuscles,
    secondaryMuscles,
    ...(equipment === 'bodyweight' && { bodyweight: true }),
  }));
}

const COMPOUND_REST = 150;
const ISOLATION_REST = 90;

function pe(
  exerciseId: string,
  sets: number,
  repMin: number,
  repMax: number,
  restSec = ISOLATION_REST,
): ProgrammeExercise {
  return { id: `${exerciseId}-slot`, exerciseId, sets, repMin, repMax, targetRir: 1, restSec };
}

/**
 * Ethan's 6-day PPL (each day runs twice a week), revised on 04/12/2026 after
 * the volume review: front raises swapped for lateral raises, lateral raises
 * added to pull day, hack squat and hip thrust added, one extra set for
 * chest, upper back, leg press and calves.
 */
export function defaultProgramme(now = new Date()): Programme {
  return {
    ...baseRecord(now),
    id: 'prog-ppl',
    name: 'PPL ×2 (revised Dec 2026)',
    daysPerWeek: 6,
    days: [
      {
        id: 'day-push',
        name: 'Push',
        focus: 'push',
        exercises: [
          pe('ex-incline-db-press', 3, 5, 9, COMPOUND_REST),
          pe('ex-pec-deck', 2, 5, 9),
          pe('ex-decline-press', 2, 5, 9, COMPOUND_REST),
          pe('ex-cable-lateral', 4, 8, 12),
          pe('ex-sa-pushdown', 3, 5, 9),
          pe('ex-overhead-ext', 2, 5, 9),
        ],
      },
      {
        id: 'day-pull',
        name: 'Pull',
        focus: 'pull',
        exercises: [
          pe('ex-wide-pulldown', 2, 5, 9, COMPOUND_REST),
          pe('ex-close-pulldown', 2, 5, 9, COMPOUND_REST),
          pe('ex-close-row', 3, 5, 9, COMPOUND_REST),
          pe('ex-wide-row', 2, 5, 9, COMPOUND_REST),
          pe('ex-rear-delt-fly', 2, 6, 12),
          pe('ex-cable-lateral', 2, 8, 12),
          pe('ex-hammer-curl', 2, 5, 9),
          pe('ex-preacher-curl', 2, 5, 9),
        ],
      },
      {
        id: 'day-legs',
        name: 'Legs',
        focus: 'legs',
        exercises: [
          pe('ex-hack-squat', 3, 6, 10, COMPOUND_REST),
          pe('ex-leg-press', 4, 5, 9, COMPOUND_REST),
          pe('ex-rdl', 3, 5, 9, COMPOUND_REST),
          pe('ex-hip-thrust', 2, 6, 10, COMPOUND_REST),
          pe('ex-leg-extension', 3, 5, 9),
          pe('ex-ham-curl', 3, 5, 9),
          pe('ex-calf-raise', 4, 5, 9),
          pe('ex-abductor', 3, 5, 9),
          pe('ex-cable-crunch', 2, 8, 15),
          pe('ex-kb-side-bend', 2, 8, 15),
        ],
      },
    ],
  };
}

/** The PPL as Ethan ran it before the Dec 2026 volume review, kept for block comparisons. */
export function originalProgramme(now = new Date()): Programme {
  return {
    ...baseRecord(now),
    id: 'prog-ppl-original',
    name: 'PPL ×2 (original)',
    daysPerWeek: 6,
    days: [
      {
        id: 'orig-day-push',
        name: 'Push',
        focus: 'push',
        exercises: [
          pe('ex-incline-db-press', 2, 5, 9, COMPOUND_REST),
          pe('ex-pec-deck', 2, 5, 9),
          pe('ex-decline-press', 2, 5, 9, COMPOUND_REST),
          pe('ex-cable-lateral', 2, 8, 12),
          pe('ex-cable-front-raise', 2, 8, 12),
          pe('ex-sa-pushdown', 3, 5, 9),
          pe('ex-overhead-ext', 2, 5, 9),
        ],
      },
      {
        id: 'orig-day-pull',
        name: 'Pull',
        focus: 'pull',
        exercises: [
          pe('ex-wide-pulldown', 2, 5, 9, COMPOUND_REST),
          pe('ex-close-pulldown', 2, 5, 9, COMPOUND_REST),
          pe('ex-rear-delt-fly', 2, 6, 12),
          pe('ex-close-row', 2, 5, 9, COMPOUND_REST),
          pe('ex-wide-row', 2, 5, 9, COMPOUND_REST),
          pe('ex-hammer-curl', 2, 5, 9),
          pe('ex-preacher-curl', 2, 5, 9),
        ],
      },
      {
        id: 'orig-day-legs',
        name: 'Legs',
        focus: 'legs',
        exercises: [
          pe('ex-leg-extension', 3, 5, 9),
          pe('ex-ham-curl', 3, 5, 9),
          pe('ex-calf-raise', 3, 5, 9),
          pe('ex-rdl', 3, 5, 9, COMPOUND_REST),
          pe('ex-leg-press', 3, 5, 9, COMPOUND_REST),
          pe('ex-abductor', 3, 5, 9),
          pe('ex-cable-crunch', 2, 8, 15),
          pe('ex-kb-side-bend', 2, 8, 15),
        ],
      },
    ],
  };
}
