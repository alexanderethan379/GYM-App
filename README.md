# Lean 80

A personal, offline-first training and nutrition coach that installs on your phone as an app (PWA). Built for one user, one-handed use between sets, and rule-based coaching that always explains itself. The full spec is in [SPEC.md](./SPEC.md), and coding conventions are in [CLAUDE.md](./CLAUDE.md).

All data stays on your device (IndexedDB). There is no server, no login and no paid API.

## Status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Setup, data layer, workout logging + parser, weigh-ins | ✅ Done |
| 2 | Nutrition: manual → Open Food Facts search → barcode | ✅ Done |
| 3 | Cardio, coach engine, Today screen | ✅ Done |
| 4 | Weekly review, charts, extras, export/import | ✅ Done |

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
- **Food diary:** daily kcal / protein / carbs / fat bars against today's target, a training-day or rest-day badge, and a meal timeline (entries within 45 minutes are grouped into one meal). Swipe between days with ‹ ›.
- **Targets:** Mifflin-St Jeor BMR × activity factor + 250 kcal, protein 2.0 g/kg, fat max(0.8 g/kg, 25 % of kcal), carbs fill the rest; +20 g carbs on training days, −60 g on rest days. Tap *How are these targets set?* for the working. Calories never go below BMR (guardrail). All values are editable in Settings → Nutrition targets.
- **Add food:** one screen with a *When* field (defaults to now, always editable) and four tabs:
  - *Search:* favourites and recent foods first, your saved foods filter as you type, and **Search** also queries Open Food Facts (UK products). Results are cached on the phone, so repeat searches work offline.
  - *Scan:* camera barcode scanning (built-in detector on Android Chrome, bundled ZXing decoder on iPhone, works offline once installed). Barcodes are checksum-validated; misreads are rejected rather than guessed. Unknown or incomplete products go straight to *Add it from the label* with the barcode filled in.
  - *Quick add:* manual kcal / protein / carbs / fat. Leave kcal blank and it is worked out from the macros.
  - *Meals:* log a saved meal in one tap.
- **Quantities** in grams, servings ("pot (170 g)") or units ("slice", "egg"), with macros recalculating live. The last amount is remembered per food.
- **Custom foods** from the label, per 100 g or per serving. 31 generic UK foods are pre-loaded so logging works offline from day one.
- **Saved meals:** tap *Save as meal* under any logged meal; ★ favourites appear as one-tap buttons on the Food diary.
- **Edit or delete** any entry (time, amount, or macros for quick adds), with Undo.
- **Today screen:** macro progress card.
- **Demo data** now includes 3 weeks of food diary (4–5 meals a day, timed around training) and a "Usual breakfast" saved meal.

### What works in Phase 3
- **Today screen:** a *Next action* card (e.g. "Train 14:00–15:00", "Eat by 18:00", "Lighter session today") with its reasoning, today's workout with a Start button (or "Planned rest day"), macro progress, cardio this week, the weight trend mini-chart, a quick check-in (sleep last night, steps yesterday) and a coach feed of the next 5 most relevant recommendations. Every card has *Because…* and flags low confidence when data is thin.
- **Cardio:** Train → *Cardio* (or tap the Today card). Log type, minutes, distance, average HR and intensity (Zone 2 / moderate / hard); kcal is estimated from METs and your weight, and an HR outside your Zone 2 (about 121–141 bpm at age 19) gets a hint. Weekly progress vs 3 sessions / 120 min and a plan for the rest of the week.
- **Coach engine** (`src/coach`, pure and deterministic, all SPEC examples are tests):
  - *Training window:* large / moderate / small meal → train 2–3 h / 1–2 h / 30–60 min later; nothing for 4 h → 20–40 g fast carbs first. Skips your unavailable times (Thu and Sun 14:00–20:00) and plans a carb top-up for the next free slot.
  - *Next meal:* post-workout meal within 90 min (0.4 g/kg protein, 0.8 g/kg carbs), protein feeds 3–5 h apart, and an end-of-day check ("45 g protein short with 3 h until bed, e.g. 250 g Greek yoghurt + a whey shake").
  - *Adaptive calories:* after 14 days of food and weigh-ins, estimates real TDEE from intake vs trend weight and proposes ±100–150 kcal when you're outside target ±0.1 %/week. Tap *Apply* to accept; it waits a week before the next change. Holds off if you're not eating to the current target.
  - *Cardio catch-up:* spreads missed sessions over the rest of the week, max one a day, rest days and post-upper days first, only easy walking before leg day.
  - *Training flags:* stalls (now counting extra reps on back-off sets as progress), weekly volume (from Saturday), and fatigue: reps down on 2+ exercises plus poor sleep → lighter session.
  - *Body:* sudden weigh-in jumps (>1.5 kg) and loss faster than 1 %/week are flagged; steps vs your 10k target.
  - *Guardrails:* one final pass over every calorie suggestion: never below BMR, deficit ≤ 500 kcal/day, loss ≤ 1 %/week.
- **Settings → Coach settings:** every threshold, editable, with per-section reset; the current calorie target and its history. **Settings → Unavailable times** is now editable.
- **Demo data** adds 3 weeks of cardio (none yet this week, so the catch-up plan shows), sleep and steps check-ins, a weight trend slightly above target (so the adaptive coach suggests a change), a flat last session and a short night (so the fatigue check fires).

### What works in Phase 4
- **Weekly review** (Today → *Weekly review*, or Body): generated on Sunday from 12:00 and saved, so past weeks keep what the coach said. One-line summary ("6/6 sessions, 17 PRs, +0.2 kg trend: on target."), average intake and protein vs target, trend weight change vs target, sessions, PRs (one per exercise, its best of the week), hard sets per muscle with target bands, cardio minutes, sleep/steps/energy/creatine averages, a "Worth fixing" list, and **next week's calorie adjustment** with its reasoning and an *Apply* button. ‹ › browses earlier weeks; mid-week it shows the week so far.
- **Charts** (*Progress*): bodyweight with trend and goal line, weekly average calories and protein vs target, hard sets per week (upper/lower/core), cardio minutes vs target, waist vs trend weight. 8 / 12 / 26 weeks.
- **Measurements and progress photos** (Body → *Measurements & photos*): waist, chest, arm, thigh with change since the first entry. A new coach rule flags *waist rising faster than weight* (percentage change over at least 14 days, ignoring < 1 cm tape noise). Photos are shrunk to 1280 px JPEG, stored only on the phone, with a first-vs-selected comparison per pose.
- **Programme blocks** (Train → *Blocks*): start a new block (optionally switching programme, e.g. to the low-volume version); the old one ends yesterday. Blocks are compared by average e1RM gain per week (least-squares across exercises trained twice or more), bodyweight change per week, sessions and hard sets per week, with a one-line verdict.
- **Daily check-in** on Today: sleep, energy 1–5, water, creatine tick, and yesterday's steps.
- **Backup and export** (Settings): full JSON backup (photos optional), any table as CSV (opens in Excel/Sheets), and import of either. Imports always show a preview (new / newer / unchanged per table) and default to *merge, newer wins*; *replace* is for restoring onto a new phone.
- **Reminders** (the agreed v1 plan, no push server): in-app nudges on Today (weigh in until 12:00, check-in, "Weekly review ready" on Sunday/Monday), plus *Add to calendar (.ics)*: repeating weigh-in, check-in, creatine, protein-feed and Sunday-review events with alerts, timed from your wake time and bedtime.
- **Polish:** fixed sideways scrolling on Settings at 375 px; new screens keep 44 px+ tap targets and dark mode.
- **Demo data** is now 6 weeks in two blocks (original lower-volume PPL, then the revised PPL), with weekly measurements and full check-ins.
- **Data:** Dexie schema v3 adds `photos` and `reviews` tables (no migration of existing data needed).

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
  app/        App shell, routes, section menu, action dock, data hooks
  features/   workouts, nutrition, cardio, body, coach, today, review, settings
  domain/     Pure logic: parser, strength maths, plates, rotation, bodyweight trend,
              nutrition maths, barcode validation, Open Food Facts mapping
  coach/      config.ts (all thresholds), types.ts, rules/ (pure + tested)
  db/         Dexie schema, repository, seed data, demo data
  ui/         Shared components
  lib/        Formatting (UK dates, 24-hour time), dates, ids
```

Lean 80 gives guidance, not medical advice.
