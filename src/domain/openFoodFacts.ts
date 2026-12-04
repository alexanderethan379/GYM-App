/**
 * Maps Open Food Facts product JSON into a food draft. Pure: the network call
 * lives in features/nutrition/offClient.ts. Missing or converted values are
 * reported as warnings so the confirmation screen can show them.
 */
import { checkMacros, type Macros } from './nutrition';

/** The subset of an OFF product this app reads. Every field is optional in practice. */
export interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  quantity?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutriments?: Record<string, number | string | undefined>;
}

export interface OffFoodDraft {
  barcode?: string;
  name: string;
  brand?: string;
  per100g: Macros;
  servingG?: number;
  servingLabel?: string;
  packLabel?: string;
}

export type OffMapResult =
  | { ok: true; food: OffFoodDraft; warnings: string[] }
  | { ok: false; error: string; partial?: Partial<OffFoodDraft> };

const KJ_PER_KCAL = 4.184;

function num(v: number | string | undefined): number | undefined {
  if (v === undefined || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

function firstBrand(brands: string | undefined): string | undefined {
  const b = brands?.split(',')[0]?.trim();
  return b || undefined;
}

export function mapOffProduct(p: OffProduct): OffMapResult {
  const name = (p.product_name_en || p.product_name || p.generic_name || '').trim();
  const n = p.nutriments ?? {};
  const warnings: string[] = [];

  let kcal = num(n['energy-kcal_100g']);
  if (kcal === undefined) {
    const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g']);
    if (kj !== undefined) {
      kcal = Math.round(kj / KJ_PER_KCAL);
      warnings.push(`Calories converted from ${kj} kJ per 100 g.`);
    }
  }
  const protein = num(n['proteins_100g']);
  const carbs = num(n['carbohydrates_100g']);
  const fat = num(n['fat_100g']);
  const fibre = num(n['fiber_100g']);

  const base: Partial<OffFoodDraft> = {
    ...(p.code && { barcode: p.code }),
    ...(name && { name }),
    ...(firstBrand(p.brands) && { brand: firstBrand(p.brands) }),
  };

  const missing = [
    kcal === undefined && 'calories',
    protein === undefined && 'protein',
    carbs === undefined && 'carbs',
    fat === undefined && 'fat',
  ].filter((x): x is string => typeof x === 'string');
  if (!name) return { ok: false, error: 'This product has no name on Open Food Facts.', partial: base };
  if (missing.length > 0) {
    return { ok: false, error: `Open Food Facts has no per-100 g ${missing.join(', ')} for this product. Enter them from the label.`, partial: base };
  }

  const per100g: Macros = { kcal: Math.round(kcal!), protein: round1(protein!), carbs: round1(carbs!), fat: round1(fat!) };
  if (fibre !== undefined) per100g.fibre = round1(fibre);
  warnings.push(...checkMacros(per100g, { per100g: true }).warnings);

  const servingQty = num(p.serving_quantity);
  const servingUnit = (p.serving_quantity_unit ?? 'g').toLowerCase();
  let servingG: number | undefined;
  if (servingQty && servingQty > 0) {
    if (servingUnit === 'g') servingG = servingQty;
    else if (servingUnit === 'ml') {
      servingG = servingQty;
      warnings.push(`Serving is ${servingQty} ml; treated as ${servingQty} g.`);
    } else warnings.push(`Serving size in ${servingUnit} was ignored. Use grams.`);
  }

  const food: OffFoodDraft = {
    ...base,
    name,
    per100g,
    ...(servingG && { servingG: round1(servingG) }),
    ...(servingG && p.serving_size && { servingLabel: p.serving_size.trim() }),
    ...(p.quantity && { packLabel: p.quantity.trim() }),
  };
  return { ok: true, food, warnings };
}

/** Fields requested from OFF, so responses stay small on mobile data. */
export const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'generic_name',
  'brands',
  'quantity',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'nutriments',
] as const;

/** UK site: results are limited to products sold in the United Kingdom. */
export const OFF_BASE = 'https://uk.openfoodfacts.org';

export function offProductUrl(barcode: string): string {
  return `${OFF_BASE}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS.join(',')}`;
}

export function offSearchUrl(query: string, pageSize = 20): string {
  const params = new URLSearchParams({
    search_terms: query.trim(),
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: String(pageSize),
    fields: OFF_FIELDS.join(','),
  });
  return `${OFF_BASE}/cgi/search.pl?${params.toString()}`;
}

/** Normalised cache key for a search query. */
export function searchKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}
