import type { Macros } from '../domain/nutrition';
import { baseRecord } from '../lib/ids';
import type { Food } from './types';

type Def = [
  id: string,
  name: string,
  per100g: Macros,
  extra?: Pick<Food, 'servingG' | 'servingLabel' | 'unitG' | 'unitLabel'>,
];

const m = (kcal: number, protein: number, carbs: number, fat: number, fibre?: number): Macros => ({
  kcal,
  protein,
  carbs,
  fat,
  ...(fibre !== undefined && { fibre }),
});

/**
 * Generic UK foods so logging works offline from day one. Values are typical
 * per-100 g label figures; brands vary, so scan or search the exact product
 * when it matters.
 */
const STARTER: Def[] = [
  ['food-oats', 'Porridge oats', m(375, 11, 60, 8, 9), { servingG: 40, servingLabel: '40 g portion' }],
  ['food-milk-semi', 'Semi-skimmed milk', m(47, 3.6, 4.8, 1.7), { servingG: 250, servingLabel: 'glass (250 ml)' }],
  ['food-whey', 'Whey protein (unflavoured)', m(400, 78, 7, 6), { servingG: 30, servingLabel: 'scoop (30 g)' }],
  ['food-chicken-raw', 'Chicken breast, raw', m(106, 24, 0, 1.1)],
  ['food-chicken-cooked', 'Chicken breast, cooked', m(165, 31, 0, 3.6)],
  ['food-rice-cooked', 'White rice, cooked', m(130, 2.7, 28.2, 0.3)],
  ['food-rice-dry', 'Basmati rice, dry', m(355, 8, 78, 1, 1), { servingG: 75, servingLabel: '75 g portion' }],
  ['food-pasta-dry', 'Pasta, dry', m(355, 12.5, 70, 1.5, 3), { servingG: 75, servingLabel: '75 g portion' }],
  ['food-bread-wholemeal', 'Wholemeal bread', m(230, 10, 40, 2.5, 7), { unitG: 40, unitLabel: 'slice' }],
  ['food-bread-white', 'White bread', m(235, 8.5, 45, 1.8, 2.5), { unitG: 40, unitLabel: 'slice' }],
  ['food-bagel', 'Plain bagel', m(260, 10, 50, 1.6, 2.5), { unitG: 85, unitLabel: 'bagel' }],
  ['food-wrap', 'Plain tortilla wrap', m(300, 8.5, 50, 6.5, 3), { unitG: 62, unitLabel: 'wrap' }],
  ['food-eggs', 'Eggs, medium', m(131, 12.6, 0.1, 9), { unitG: 58, unitLabel: 'egg' }],
  ['food-greek-yoghurt', 'Greek-style yoghurt, 0% fat', m(57, 10.3, 3.6, 0.2), { servingG: 170, servingLabel: 'pot (170 g)' }],
  ['food-cottage-cheese', 'Cottage cheese, low fat', m(72, 12, 3.6, 1.5)],
  ['food-cheddar', 'Cheddar', m(416, 25, 0.1, 34.9), { servingG: 30, servingLabel: '30 g portion' }],
  ['food-banana', 'Banana', m(95, 1.2, 20.9, 0.3, 1.4), { unitG: 100, unitLabel: 'medium banana (peeled)' }],
  ['food-apple', 'Apple', m(52, 0.3, 12, 0.2, 2), { unitG: 150, unitLabel: 'apple' }],
  ['food-berries', 'Frozen mixed berries', m(40, 1, 7, 0.3, 3), { servingG: 80, servingLabel: '80 g portion' }],
  ['food-orange-juice', 'Orange juice', m(44, 0.7, 10, 0), { servingG: 250, servingLabel: 'glass (250 ml)' }],
  ['food-beef-mince-5', 'Beef mince 5% fat, raw', m(124, 21, 0, 4.5)],
  ['food-salmon', 'Salmon fillet, raw', m(208, 20, 0, 13.6), { unitG: 120, unitLabel: 'fillet' }],
  ['food-tuna', 'Tuna in spring water, drained', m(109, 25, 0, 1), { servingG: 112, servingLabel: 'can, drained (112 g)' }],
  ['food-potato', 'Potatoes, raw', m(77, 2, 17, 0.1, 1.8)],
  ['food-sweet-potato', 'Sweet potato, raw', m(86, 1.6, 20, 0.1, 3)],
  ['food-broccoli', 'Broccoli', m(34, 2.8, 4.4, 0.4, 2.6), { servingG: 80, servingLabel: '80 g portion' }],
  ['food-olive-oil', 'Olive oil', m(884, 0, 0, 100), { unitG: 14, unitLabel: 'tbsp' }],
  ['food-peanut-butter', 'Peanut butter', m(600, 25, 13, 50, 6), { unitG: 15, unitLabel: 'tbsp' }],
  ['food-honey', 'Honey', m(304, 0.3, 82, 0), { unitG: 21, unitLabel: 'tbsp' }],
  ['food-rice-cakes', 'Rice cakes', m(387, 8, 81, 3), { unitG: 8, unitLabel: 'cake' }],
  ['food-granola', 'Granola', m(440, 9, 60, 18, 7), { servingG: 45, servingLabel: '45 g portion' }],
];

export function starterFoods(now = new Date()): Food[] {
  return STARTER.map(([id, name, per100g, extra]) => ({
    ...baseRecord(now),
    id,
    name,
    source: 'generic',
    per100g,
    ...extra,
  }));
}
