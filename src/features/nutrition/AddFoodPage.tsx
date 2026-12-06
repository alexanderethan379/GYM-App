import { useLiveQuery } from 'dexie-react-hooks';
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { allFoods, allMeals, deleteEntry, logManual, logMeal, resolveMeal, upsertOffFood } from '../../db/nutritionRepo';
import type { FoodEntry, SavedMeal } from '../../db/types';
import { validateBarcode } from '../../domain/barcode';
import { matchesQuery, rankFoods } from '../../domain/nutrition';
import type { OffFoodDraft } from '../../domain/openFoodFacts';
import { defaultEntryTime, parseDayKey, startOfDay } from '../../lib/dates';
import { dayKey, formatDate, formatNumber, formatTime, toLocalInputValue } from '../../lib/format';
import { Badge, Button, Card, Empty, Input, Label, PageHeader } from '../../ui/kit';
import { FoodSheet } from './FoodSheet';
import { EMPTY_MACRO_FIELDS, MacroFields, parseMacroFields, type MacroFieldState } from './MacroFields';
import { lookupBarcode, searchOff, type SearchOutcome } from './offClient';

const BarcodeScanner = lazy(() => import('./BarcodeScanner'));

type Tab = 'foods' | 'scan' | 'quick' | 'meals';
const TABS: { id: Tab; label: string }[] = [
  { id: 'foods', label: 'Search' },
  { id: 'scan', label: 'Scan' },
  { id: 'quick', label: 'Quick add' },
  { id: 'meals', label: 'Meals' },
];

export function AddFoodPage(): ReactNode {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const day = parseDayKey(params.get('day')) ?? startOfDay(new Date());
  const presetAt = params.get('at');
  const tab = (params.get('tab') as Tab | null) ?? 'foods';
  const [at, setAt] = useState(() => toLocalInputValue(presetAt ? new Date(presetAt) : defaultEntryTime(day, new Date())));
  const [sheet, setSheet] = useState<{ foodId: string; warnings: string[] } | null>(null);
  const [toast, setToast] = useState<{ text: string; undo: () => void } | null>(null);
  const when = new Date(at);
  const backUrl = dayKey(day) === dayKey(new Date()) ? '/food' : `/food?day=${dayKey(day)}`;

  const logged = (entries: FoodEntry[], label: string): void => {
    setSheet(null);
    const text = `Logged ${label} at ${formatTime(when)}.`;
    setToast({ text, undo: () => void Promise.all(entries.map((e) => deleteEntry(e.id))) });
    window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 6000);
  };

  return (
    <div className="pb-dock">
      <PageHeader
        title="Add food"
        right={
          <Button variant="ghost" onClick={() => navigate(backUrl)}>
            Done
          </Button>
        }
      />
      <div className="space-y-4 px-4">
        <label className="block">
          <Label>When (the coach uses this)</Label>
          <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
        </label>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-surface-2 p-1" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`min-h-11 rounded-lg text-sm ${tab === t.id ? 'bg-bg font-semibold text-accent' : 'text-muted'}`}
              onClick={() => {
                const p = new URLSearchParams(params);
                p.set('tab', t.id);
                setParams(p, { replace: true });
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'foods' && <SearchTab onPick={(foodId, warnings = []) => setSheet({ foodId, warnings })} />}
        {tab === 'scan' && <ScanTab onFound={(foodId, warnings) => setSheet({ foodId, warnings })} />}
        {tab === 'quick' && <QuickAddTab at={when} onLogged={(e) => logged([e], e.name)} />}
        {tab === 'meals' && <MealsTab at={when} onLogged={(entries, name) => logged(entries, name)} />}
      </div>

      {toast && (
        <div className="fixed inset-x-4 bottom-[calc(var(--dock)+16px)] z-30 mx-auto flex max-w-md items-center justify-between rounded-xl border border-line bg-surface-2 px-4 py-2 text-sm shadow-lg">
          <span>{toast.text}</span>
          <button
            type="button"
            className="min-h-11 px-2 font-semibold text-accent"
            onClick={() => {
              toast.undo();
              setToast(null);
            }}
          >
            Undo
          </button>
        </div>
      )}

      {sheet && <FoodSheet foodId={sheet.foodId} at={when} warnings={sheet.warnings} onClose={() => setSheet(null)} onLogged={(e) => logged([e], e.name)} />}
    </div>
  );
}

/* ---------- Search: local foods first, Open Food Facts on request ---------- */

function SearchTab({ onPick }: { onPick: (foodId: string, warnings?: string[]) => void }): ReactNode {
  const foods = useLiveQuery(() => allFoods(), []);
  const [q, setQ] = useState('');
  const [online, setOnline] = useState<SearchOutcome | null>(null);
  const [busy, setBusy] = useState(false);

  const local = useMemo(() => {
    if (!foods) return [];
    const ranked = rankFoods(foods);
    if (!q.trim()) return ranked.filter((f) => f.favourite || f.lastUsedAt).slice(0, 20);
    return ranked.filter((f) => matchesQuery(`${f.name} ${f.brand ?? ''}`, q)).slice(0, 30);
  }, [foods, q]);

  async function search(): Promise<void> {
    if (!q.trim()) return;
    setBusy(true);
    setOnline(await searchOff(q));
    setBusy(false);
  }

  async function pickOff(draft: OffFoodDraft): Promise<void> {
    const food = await upsertOffFood(draft);
    onPick(food.id);
  }

  return (
    <div className="space-y-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <Input
          type="search"
          placeholder="e.g. tesco greek yoghurt"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOnline(null);
          }}
          aria-label="Search foods"
        />
        <Button type="submit" variant="primary" disabled={!q.trim() || busy} className="shrink-0">
          {busy ? '…' : 'Search'}
        </Button>
      </form>
      <p className="text-xs text-muted">
        Your foods filter as you type. <strong>Search</strong> also checks Open Food Facts (UK products).
      </p>

      <section>
        <h3 className="mb-1 text-sm font-semibold text-muted">{q.trim() ? 'My foods' : 'Favourites & recent'}</h3>
        {local.length === 0 && <p className="py-2 text-sm text-muted">{q.trim() ? 'No saved food matches.' : 'Foods you log show up here.'}</p>}
        <ul className="space-y-1">
          {local.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-left"
                onClick={() => onPick(f.id)}
              >
                <span className="min-w-0">
                  <span className="block truncate">
                    {f.favourite && <span className="text-warn">★ </span>}
                    {f.name}
                  </span>
                  <span className="text-xs text-muted">
                    {f.brand ? `${f.brand} · ` : ''}
                    {f.per100g.kcal} kcal · {formatNumber(f.per100g.protein)} g P per 100 g
                  </span>
                </span>
                {f.lastQuantity && (
                  <span className="shrink-0 text-xs text-muted">
                    last: {f.lastQuantity.amount}
                    {f.lastQuantity.unit === 'g' ? ' g' : ` ${f.lastQuantity.unit === 'serving' ? 'serv.' : (f.unitLabel ?? 'unit')}`}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {online && (
        <section>
          <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-muted">
            Open Food Facts
            {online.fromCache && online.fetchedAt && <Badge tone="muted">saved {formatDate(online.fetchedAt)}</Badge>}
          </h3>
          {online.error && <p className="mb-2 text-sm text-warn">{online.error}</p>}
          {online.results.length === 0 && !online.error && <p className="py-2 text-sm text-muted">No products found. Try fewer words, scan the barcode, or add it yourself.</p>}
          <ul className="space-y-1">
            {online.results.map((r, i) => (
              <li key={r.barcode ?? `${r.name}-${i}`}>
                <button
                  type="button"
                  className="flex min-h-12 w-full flex-col rounded-xl border border-line bg-surface px-3 py-2 text-left"
                  onClick={() => void pickOff(r)}
                >
                  <span className="truncate">{r.name}</span>
                  <span className="text-xs text-muted">
                    {[r.brand, r.packLabel].filter(Boolean).join(' · ')}
                    {r.brand || r.packLabel ? ' · ' : ''}
                    {r.per100g.kcal} kcal · {formatNumber(r.per100g.protein)} g P per 100 g
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {online.skipped > 0 && <p className="mt-1 text-xs text-muted">{online.skipped} result(s) hidden: incomplete nutrition data.</p>}
        </section>
      )}

      <Link to={`/food/new${q.trim() ? `?name=${encodeURIComponent(q.trim())}` : ''}`} className="flex min-h-12 items-center justify-center rounded-xl border border-dashed border-line text-sm text-accent">
        + Create a food from the label
      </Link>
    </div>
  );
}

/* ---------- Scan ---------- */

function ScanTab({ onFound }: { onFound: (foodId: string, warnings: string[]) => void }): ReactNode {
  const [scanning, setScanning] = useState(false);
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState<{ tone: 'muted' | 'warn'; text: string; createUrl?: string } | null>(null);

  async function handle(raw: string): Promise<void> {
    setScanning(false);
    const v = validateBarcode(raw);
    if (!v.ok) {
      setStatus({ tone: 'warn', text: `${raw}: ${v.error}` });
      return;
    }
    setStatus({ tone: 'muted', text: `Looking up ${v.code}…` });
    const r = await lookupBarcode(v.code);
    switch (r.kind) {
      case 'found':
        setStatus({ tone: 'muted', text: `${v.code}: ${r.food.name}${r.fromCache ? ' (saved on this phone)' : ''}` });
        onFound(r.food.id, r.warnings);
        break;
      case 'not-found':
        setStatus({ tone: 'warn', text: `${v.code} isn't on Open Food Facts. Add it from the label once and it'll scan instantly next time.`, createUrl: `/food/new?barcode=${v.code}` });
        break;
      case 'incomplete': {
        const p = new URLSearchParams({ barcode: v.code, ...(r.partial.name && { name: r.partial.name }), ...(r.partial.brand && { brand: r.partial.brand }) });
        setStatus({ tone: 'warn', text: r.error, createUrl: `/food/new?${p.toString()}` });
        break;
      }
      case 'error':
        setStatus({ tone: 'warn', text: r.error, createUrl: `/food/new?barcode=${v.code}` });
        break;
    }
  }

  return (
    <div className="space-y-3">
      {scanning ? (
        <Suspense fallback={<Empty>Starting camera…</Empty>}>
          <BarcodeScanner onDetected={(code) => void handle(code)} onCancel={() => setScanning(false)} />
        </Suspense>
      ) : (
        <Button variant="primary" className="w-full text-lg" onClick={() => setScanning(true)}>
          Scan barcode
        </Button>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void handle(typed);
        }}
      >
        <Input inputMode="numeric" placeholder="or type the barcode digits" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Barcode" />
        <Button type="submit" disabled={!typed.trim()} className="shrink-0">
          Look up
        </Button>
      </form>
      {status && (
        <Card className="p-3">
          <p className={`text-sm ${status.tone === 'warn' ? 'text-warn' : 'text-muted'}`}>{status.text}</p>
          {status.createUrl && (
            <Link to={status.createUrl} className="mt-2 flex min-h-12 items-center justify-center rounded-xl bg-surface-2 text-sm text-accent">
              Add it from the label
            </Link>
          )}
        </Card>
      )}
      <p className="text-xs text-muted">Scanned products are saved on your phone, so they work offline next time. The camera needs the HTTPS (deployed) version of the app.</p>
    </div>
  );
}

/* ---------- Quick add (manual macros) ---------- */

function QuickAddTab({ at, onLogged }: { at: Date; onLogged: (e: FoodEntry) => void }): ReactNode {
  const [name, setName] = useState('');
  const [fields, setFields] = useState<MacroFieldState>(EMPTY_MACRO_FIELDS);
  const parsed = parseMacroFields(fields);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed.ok) return;
        void logManual({ name: name || 'Quick add', ...parsed.value }, at).then((entry) => {
          setName('');
          setFields(EMPTY_MACRO_FIELDS);
          onLogged(entry);
        });
      }}
    >
      <label className="block">
        <Label>What was it? (optional)</Label>
        <Input placeholder="e.g. Meal deal" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <MacroFields value={fields} onChange={setFields} />
      <Button type="submit" variant="primary" className="w-full text-lg" disabled={!parsed.ok}>
        {parsed.ok ? `Log ${parsed.value.kcal} kcal at ${formatTime(at)}` : 'Enter calories or macros'}
      </Button>
    </form>
  );
}

/* ---------- Saved meals ---------- */

function MealsTab({ at, onLogged }: { at: Date; onLogged: (entries: FoodEntry[], name: string) => void }): ReactNode {
  const meals = useLiveQuery(async () => {
    const list = await allMeals();
    return Promise.all(list.map(async (m) => ({ meal: m, ...(await resolveMeal(m)) })));
  }, []);
  if (!meals) return <Empty>Loading…</Empty>;
  if (meals.length === 0) {
    return <Empty>No saved meals yet. On the Food screen, tap "Save as meal" under any meal you've logged.</Empty>;
  }
  const log = (m: SavedMeal): void => void logMeal(m, at).then((r) => onLogged(r.entries, m.name));
  return (
    <ul className="space-y-2">
      {meals.map(({ meal, totals, items, missing }) => (
        <li key={meal.id}>
          <Card className="p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">
                  {meal.favourite && <span className="text-warn">★ </span>}
                  {meal.name}
                </p>
                <p className="text-xs text-muted">
                  {totals.kcal} kcal · {formatNumber(totals.protein, 0)} P · {formatNumber(totals.carbs, 0)} C · {formatNumber(totals.fat, 0)} F
                </p>
                <p className="truncate text-xs text-muted">{items.map((i) => i.name).join(', ')}</p>
                {missing > 0 && <p className="text-xs text-warn">{missing} item(s) skipped: food deleted.</p>}
              </div>
              <Button variant="primary" className="shrink-0" onClick={() => log(meal)}>
                Log
              </Button>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}
