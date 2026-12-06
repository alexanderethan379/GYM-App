# CLAUDE.md — Lean 80

Personal, single-user, local-first training & nutrition coach PWA. The full product spec is in [SPEC.md](./SPEC.md); read it before changing behaviour.

## Stack
- React 19 + TypeScript 7 (strict) + Vite 8
- Tailwind CSS 4 via @tailwindcss/vite (dark mode via `class`, dark by default)
- vite-plugin-pwa (installable, offline app shell)
- Dexie (IndexedDB) for all storage. No backend, no login, no paid APIs
- Recharts for charts, Vitest for tests
- Deploy: Vercel or Netlify static hosting

## Commands
- `npm install` — install dependencies
- `npm run dev` — dev server (add `--host` to open on a phone on the same Wi-Fi)
- `npm test` — run Vitest once
- `npm run build` — type-check and production build
- `npm run lint` — type-check only (no ESLint yet)

## Folder layout
```
src/
  app/          App shell, routing, section menu, action dock
  features/     One folder per area: workouts, nutrition, cardio, body, coach, today, review, progress, settings
  domain/       Pure logic, no React or Dexie imports (parser, e1RM, plates, coach rules)
  coach/        Coach engine: rules/, config.ts (all thresholds), types.ts
  db/           Dexie schema, migrations, repositories, demo data seed
  ui/           Shared presentational components
  lib/          Small helpers (dates, units, ids, formatting)
```

## Conventions
- **Pure core, thin UI.** Parser, calculations and every coach rule live in `src/domain` or `src/coach` as pure functions: `(input data, config, now) => result`. No `Date.now()`, no DB, no React inside them. Pass `now` in explicitly so tests are deterministic.
- **Every coach recommendation** returns `{ id, title, message, because: string[], confidence: 'low' | 'medium' | 'high', priority, category }`. `because` lists the concrete data that triggered it. Low confidence when data is thin.
- **All coach thresholds** live in `src/coach/config.ts` (one typed object with defaults). Settings can override them; overrides are stored in the settings table.
- **Guardrails** (never below BMR, deficit ≤ 500 kcal/day, loss ≤ 1 %/week) are applied as a final pass over every nutrition recommendation, not per rule.
- **Wording:** guidance, not medical advice. Plain English, UK spelling.
- **Parser never guesses silently.** It returns parsed sets plus any warnings; the UI always shows the result for confirmation before saving.
- **Data model:** every record has `id` (UUID string via `crypto.randomUUID()`), `createdAt`, `updatedAt` (ISO strings), and optional `deletedAt` (soft delete) so cloud sync can be added later. Event records (sets, food entries, cardio, weigh-ins) also carry the user-editable timestamp of when it happened (`at`).
- **Units:** store kg, g, km, minutes. Display 24-hour time and UK dates (`dd/MM/yyyy`). Format through `src/lib/format.ts` only.
- **Dexie schema changes** must bump the version and add a migration; never edit an old version in place.
- **Look:** Graphite theme (charcoal, lime accent `--color-accent`, Space Grotesk headings, JetBrains Mono for numbers via `.num`). Use theme tokens from `src/index.css`, never raw hex. Navigation is the page title (section menu) plus the floating action dock; fixed bottom bars sit at `bottom-[var(--dock)]`.
- **Mobile first:** design at 375 px wide, tap targets ≥ 44 px, primary actions reachable by thumb (bottom of screen).
- **Tests:** every parser case and every coach rule has unit tests, using the examples from SPEC.md as test cases. Run `npm test` and `npm run build` before committing.
- **Types:** no `any`. Prefer discriminated unions and explicit return types on exported functions.

## Phases
1. Setup, data layer, workout logging + parser, weigh-ins
2. Nutrition (manual → Open Food Facts search → barcode)
3. Cardio, coach engine, Today screen
4. Weekly review, charts, extras, export/import

Each phase must be fully working (tests + build passing) before the next starts.
