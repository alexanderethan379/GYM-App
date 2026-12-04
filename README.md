# Lean 80

A personal, offline-first training and nutrition coach that installs on your phone as an app (PWA). Built for one user, one-handed use between sets, and rule-based coaching that always explains itself. The full spec is in [SPEC.md](./SPEC.md), and coding conventions are in [CLAUDE.md](./CLAUDE.md).

All data stays on your device (IndexedDB). There is no server, no login and no paid API.

## Status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Setup, data layer, workout logging + parser, weigh-ins | ✅ Done |
| 2 | Nutrition: manual → Open Food Facts search → barcode | ✅ Done |
| 3 | Cardio, coach engine, Today screen | Next |
| 4 | Weekly review, charts, extras, export/import | Planned |

### What works in Phase 1
- **Programme builder:** days → exercises → sets, rep range, target RIR and rest. Seeded with the current 6-day PPL.
- **Today's session:** starts the next day in the rotation and shows last session's numbers beside each exercise.
- **Quick entry:** type `2x6 @ 65`, `65kg 8, 7, 6`, `60 x 10, 62.5 x 8`, `bw x 12` or `+10kg x 8`. The parsed result is always shown before you log it, and ambiguous input like `2x6` is rejected with a hint.
- **One-tap repeat** of the last set, plus a set editor for RIR, RPE, notes and warm-up flags.
- **Rest timer:** starts automatically after each set and vibrates (Android) and beeps when it ends.
- **Plate calculator:** 20 kg bar, configurable plates.
- **Exercise progress:** top set, estimated 1RM (Epley), volume, PR badges and an e1RM chart.
- **Coaching (training):** double-progression prompts, stall detection after 3 sessions, and weekly hard sets per muscle vs target (priority muscles and upper/lower balance highlighted). Each one has a "Because…" button.
- **Weigh-ins:** daily entries, 7-day moving average trend and weekly rate vs the target band.
- **Demo data:** Settings → *Load demo data* adds 3 weeks of workouts and weigh-ins.

### What works in Phase 2
- **Food tab:** daily kcal / protein / carbs / fat bars against today's target, a training-day or rest-day badge, and a meal timeline (entries within 45 minutes are grouped into one meal). Swipe between days with ‹ ›.
- **Targets:** Mifflin-St Jeor BMR × activity factor + 250 kcal, protein 2.0 g/kg, fat max(0.8 g/kg, 25 % of kcal), carbs fill the rest; +20 g carbs on training days, −60 g on rest days. Tap *How are these targets set?* for the working. Calories never go below BMR (guardrail). All values are editable in Settings → Nutrition targets.
- **Add food:** one screen with a *When* field (defaults to now, always editable) and four tabs:
  - *Search:* favourites and recent foods first, your saved foods filter as you type, and **Search** also queries Open Food Facts (UK products). Results are cached on the phone, so repeat searches work offline.
  - *Scan:* camera barcode scanning (built-in detector on Android Chrome, bundled ZXing decoder on iPhone, works offline once installed). Barcodes are checksum-validated; misreads are rejected rather than guessed. Unknown or incomplete products go straight to *Add it from the label* with the barcode filled in.
  - *Quick add:* manual kcal / protein / carbs / fat. Leave kcal blank and it is worked out from the macros.
  - *Meals:* log a saved meal in one tap.
- **Quantities** in grams, servings ("pot (170 g)") or units ("slice", "egg"), with macros recalculating live. The last amount is remembered per food.
- **Custom foods** from the label, per 100 g or per serving. 31 generic UK foods are pre-loaded so logging works offline from day one.
- **Saved meals:** tap *Save as meal* under any logged meal; ★ favourites appear as one-tap buttons on the Food tab.
- **Edit or delete** any entry (time, amount, or macros for quick adds), with Undo.
- **Today screen:** macro progress card.
- **Demo data** now includes 3 weeks of food diary (4–5 meals a day, timed around training) and a "Usual breakfast" saved meal.

## Run it

Requires Node.js 20+.

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests (parser, calculations, coach rules)
npm run build        # type-check + production build into dist/
npm run preview      # serve the production build (service worker active)
```

### Try it on your phone (same Wi-Fi)

```bash
npm run build
npx vite preview --host
```

Open the `Network:` address it prints on your phone. Installing it as an app needs HTTPS, so for the home-screen install use a deployed copy (below).

### Deploy for free

- **Vercel:** import the GitHub repo. Framework preset *Vite*, build `npm run build`, output `dist`. `vercel.json` already handles page routes.
- **Netlify:** build `npm run build`, publish `dist`. `public/_redirects` already handles page routes.

Then open the URL on your phone. On iPhone use Safari → Share → *Add to Home Screen*. On Android use Chrome → ⋮ → *Install app*.

## Project layout

```
src/
  app/        App shell, routes, bottom nav, data hooks
  features/   workouts, nutrition, body, today, settings
  domain/     Pure logic: parser, strength maths, plates, rotation, bodyweight trend,
              nutrition maths, barcode validation, Open Food Facts mapping
  coach/      config.ts (all thresholds), types.ts, rules/ (pure + tested)
  db/         Dexie schema, repository, seed data, demo data
  ui/         Shared components
  lib/        Formatting (UK dates, 24-hour time), dates, ids
```

Lean 80 gives guidance, not medical advice.
