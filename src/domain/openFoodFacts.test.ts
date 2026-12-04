import { describe, expect, it } from 'vitest';
import { mapOffProduct, offProductUrl, offSearchUrl, searchKey, type OffProduct } from './openFoodFacts';

/** Shape of a real OFF v2 product response (values from a UK Greek-style yoghurt label). */
const yoghurt: OffProduct = {
  code: '5000436589563',
  product_name: 'Greek Style Natural Yogurt 0% Fat',
  brands: 'Tesco, Tesco Stores Ltd',
  quantity: '500 g',
  serving_size: '125 g',
  serving_quantity: '125',
  serving_quantity_unit: 'g',
  nutriments: {
    'energy-kcal_100g': 57,
    'energy-kj_100g': 241,
    proteins_100g: 10.3,
    carbohydrates_100g: 3.6,
    fat_100g: 0.2,
    fiber_100g: 0,
  },
};

describe('mapOffProduct', () => {
  it('maps a complete product', () => {
    const r = mapOffProduct(yoghurt);
    expect(r).toEqual({
      ok: true,
      warnings: [],
      food: {
        barcode: '5000436589563',
        name: 'Greek Style Natural Yogurt 0% Fat',
        brand: 'Tesco',
        per100g: { kcal: 57, protein: 10.3, carbs: 3.6, fat: 0.2, fibre: 0 },
        servingG: 125,
        servingLabel: '125 g',
        packLabel: '500 g',
      },
    });
  });

  it('converts kJ to kcal and says so', () => {
    const r = mapOffProduct({ ...yoghurt, nutriments: { ...yoghurt.nutriments, 'energy-kcal_100g': undefined } });
    expect(r.ok && r.food.per100g.kcal).toBe(58);
    expect(r.ok && r.warnings).toContain('Calories converted from 241 kJ per 100 g.');
  });

  it('treats ml servings as grams with a warning', () => {
    const r = mapOffProduct({ ...yoghurt, serving_quantity: 250, serving_quantity_unit: 'ml', serving_size: '250 ml' });
    expect(r.ok && r.food.servingG).toBe(250);
    expect(r.ok && r.warnings[0]).toMatch(/250 ml; treated as 250 g/);
  });

  it('refuses products with missing macros instead of guessing zeros', () => {
    const r = mapOffProduct({ ...yoghurt, nutriments: { 'energy-kcal_100g': 57, proteins_100g: 10.3 } });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toMatch(/carbs, fat/);
      expect(r.partial).toEqual({ barcode: '5000436589563', name: 'Greek Style Natural Yogurt 0% Fat', brand: 'Tesco' });
    }
  });

  it('refuses unnamed products', () => {
    expect(mapOffProduct({ ...yoghurt, product_name: '' }).ok).toBe(false);
  });

  it('flags implausible label data', () => {
    const r = mapOffProduct({ ...yoghurt, nutriments: { ...yoghurt.nutriments, 'energy-kcal_100g': 570 } });
    expect(r.ok && r.warnings[0]).toMatch(/don't match/);
  });

  it('accepts numbers sent as strings with commas', () => {
    const r = mapOffProduct({ ...yoghurt, nutriments: { ...yoghurt.nutriments, proteins_100g: '10,3' } });
    expect(r.ok && r.food.per100g.protein).toBe(10.3);
  });
});

describe('OFF urls', () => {
  it('uses the UK site and limits fields', () => {
    expect(offProductUrl('5000436589563')).toMatch(/^https:\/\/uk\.openfoodfacts\.org\/api\/v2\/product\/5000436589563\.json\?fields=code,/);
    const url = new URL(offSearchUrl('  greek yoghurt '));
    expect(url.searchParams.get('search_terms')).toBe('greek yoghurt');
    expect(url.searchParams.get('json')).toBe('1');
  });
  it('normalises search keys', () => {
    expect(searchKey('  Greek   YOGHURT ')).toBe('greek yoghurt');
  });
});
