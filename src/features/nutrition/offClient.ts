/**
 * Open Food Facts network calls. Results are cached in IndexedDB so repeat
 * searches and scanned products work offline. OFF asks apps to stay under
 * 10 searches and 15 product reads a minute, so searches run on submit only
 * and are spaced out here.
 */
import { cacheSearch, findFoodByBarcode, getCachedSearch, upsertOffFood } from '../../db/nutritionRepo';
import type { Food } from '../../db/types';
import { mapOffProduct, offProductUrl, offSearchUrl, type OffFoodDraft, type OffProduct } from '../../domain/openFoodFacts';

const TIMEOUT_MS = 10_000;
const MIN_SEARCH_GAP_MS = 6_000;
let lastSearchAt = 0;

async function getJson(url: string): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (res.status === 429 || res.status === 503) throw new Error('Open Food Facts is busy. Try again in a minute.');
    if (!res.ok) throw new Error(`Open Food Facts returned an error (${res.status}).`);
    return await res.json();
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('Open Food Facts took too long to answer.');
    if (e instanceof TypeError) throw new Error('No connection to Open Food Facts.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export interface SearchOutcome {
  results: OffFoodDraft[];
  /** Products skipped because their nutrition data is incomplete. */
  skipped: number;
  fromCache: boolean;
  fetchedAt?: string;
  /** Set when online search failed and cached results (if any) are shown instead. */
  error?: string;
}

export async function searchOff(query: string, now = Date.now()): Promise<SearchOutcome> {
  const cached = await getCachedSearch(query);
  const fallback = (error: string): SearchOutcome => ({
    results: cached?.results ?? [],
    skipped: 0,
    fromCache: !!cached,
    ...(cached && { fetchedAt: cached.fetchedAt }),
    error,
  });
  if (typeof navigator !== 'undefined' && !navigator.onLine) return fallback("You're offline.");
  const wait = lastSearchAt + MIN_SEARCH_GAP_MS - now;
  if (wait > 0) {
    if (cached) return { results: cached.results, skipped: 0, fromCache: true, fetchedAt: cached.fetchedAt };
    return fallback(`Open Food Facts allows about 10 searches a minute. Try again in ${Math.ceil(wait / 1000)} s.`);
  }
  lastSearchAt = now;
  try {
    const json = (await getJson(offSearchUrl(query))) as { products?: OffProduct[] };
    const results: OffFoodDraft[] = [];
    let skipped = 0;
    for (const p of json.products ?? []) {
      const r = mapOffProduct(p);
      if (r.ok) results.push(r.food);
      else skipped++;
    }
    await cacheSearch(query, results);
    return { results, skipped, fromCache: false };
  } catch (e) {
    return fallback(e instanceof Error ? e.message : 'Search failed.');
  }
}

export type BarcodeOutcome =
  | { kind: 'found'; food: Food; warnings: string[]; fromCache: boolean }
  | { kind: 'incomplete'; error: string; partial: Partial<OffFoodDraft> }
  | { kind: 'not-found' }
  | { kind: 'error'; error: string };

/** Local foods first (works offline), then Open Food Facts. */
export async function lookupBarcode(code: string): Promise<BarcodeOutcome> {
  const local = await findFoodByBarcode(code);
  if (local) return { kind: 'found', food: local, warnings: [], fromCache: true };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { kind: 'error', error: "You're offline and this barcode isn't saved yet. Enter it manually for now." };
  }
  try {
    const json = (await getJson(offProductUrl(code))) as { status?: number; product?: OffProduct };
    if (json.status !== 1 || !json.product) return { kind: 'not-found' };
    const mapped = mapOffProduct({ ...json.product, code });
    if (!mapped.ok) return { kind: 'incomplete', error: mapped.error, partial: { ...mapped.partial, barcode: code } };
    const food = await upsertOffFood(mapped.food);
    return { kind: 'found', food, warnings: mapped.warnings, fromCache: false };
  } catch (e) {
    return { kind: 'error', error: e instanceof Error ? e.message : 'Lookup failed.' };
  }
}
