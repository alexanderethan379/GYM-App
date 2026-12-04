# Build "Lean 80": my personal training & nutrition coach app

## Goal
Build a personal, mobile-first web app (installable PWA) that tracks my training, food/macros, cardio and bodyweight. It should also give me rule-based coaching that always explains its reasoning. Single user (me). It must be fast to use one-handed between sets at the gym.

## About me (seed data, editable in Settings)
- Ethan, 19, male, 180 cm (5'11")
- Bodyweight 72.5 kg, ~12–13% body fat (estimate)
- Goal: lean bulk to 80 kg with minimal fat gain
- Priority muscles: side delts, upper back, chest. Legs are lagging behind upper body
- Current programme: [6-day Push/Pull/Legs ×2. Paste exercises, sets, rep ranges]
- I want to compare a higher-volume version against a low-volume version (2 sets × 2 exercises per muscle)
- Progression method: double progression
- Unavailable: work Thu & Sun 14:00–20:00 [edit]
- Usual wake time / gym time / bedtime: [fill in]
- Units: kg, g, km, 24-hour time, UK date format

## Tech stack
- React + TypeScript + Vite, Tailwind CSS
- vite-plugin-pwa (installable, works offline)
- Dexie (IndexedDB) for local-first storage. No backend or login for v1
- Recharts for charts, Vitest for tests
- Free deploy to Vercel or Netlify
- If a different stack is clearly better, explain why before starting.

## 1. Workout logging
- Programme builder: days → exercises → sets, rep range, target RIR, rest time, muscle group(s)
- "Today's session" loads the next workout in my rotation and shows last session's numbers beside each exercise
- Quick-entry parser that turns free text into sets. It must handle:
  - "2 sets 6 reps each 65kg" → 2 × 6 @ 65 kg
  - "2x6 @ 65" and "2x6 65kg"
  - "65kg 8, 7, 6" → three sets at 65 kg (8, 7, 6 reps)
  - "60 x 10, 62.5 x 8"
  - "bw x 12" (bodyweight) and "+10kg x 8" (weighted dips/pull-ups)
  - Always show the parsed result for confirmation. Never guess silently.
- Optional RIR/RPE and notes per set
- Rest timer that starts automatically after each set, with vibration
- Plate calculator (20 kg bar)
- Per-exercise progress: top set, estimated 1RM (Epley), volume, PR badges
- Double-progression prompts. Example: "Bench: 3×8 @ 65 kg, all reps hit. Try 67.5 kg next session, aim 3×6+." (Increments are configurable: +2.5 kg barbell, +1–2 kg dumbbell)
- Stall detection: no progress in 3 sessions → suggest a fix (change rep range, adjust sets, deload)
- Weekly hard sets per muscle group vs target ranges. Highlight my priority muscles and the upper vs lower volume balance
- Programme blocks: tag sessions to a block (e.g., "High volume, weeks 1–6") and compare blocks by e1RM gain per week and weight change

## 2. Nutrition & macros
Support both:
- Manual macro entry (kcal, protein, carbs, fat, time)
- Food search via the Open Food Facts API (covers UK brands like Tesco, Aldi and Sainsbury's), plus barcode scanning with the phone camera. Fall back to manual entry if a product isn't found
- Custom foods and saved meals (e.g., "Usual breakfast") for one-tap logging
- Recent and favourite foods at the top
- Quantities in grams, servings or units, with macros recalculating automatically
- Every entry has a timestamp (defaults to now, editable), because the coach depends on it
- Cache foods locally so logging works offline
- Daily view: kcal/protein/carbs/fat progress vs target, plus a meal timeline

## 3. Cardio
- Log type (walk, incline treadmill, bike, run, rower…), duration, distance, average HR or intensity (Zone 2 / moderate / hard), estimated kcal
- Weekly target (default 3 sessions / 120 min Zone 2, editable)

## 4. Bodyweight & measurements
- Daily morning weigh-in, shown as raw points plus a 7-day moving average trend line
- Weekly rate of change vs target rate
- Optional weekly waist/chest/arm/thigh measurements (waist rising faster than weight = too much fat gain)
- Optional progress photos stored locally

## 5. Coach (recommendation engine)
Rules-based, deterministic and offline. Every recommendation must show the "because" (the data that triggered it). It should flag low confidence when there isn't much data yet. Put all thresholds in one config file, editable in Settings. Keep the rules in a pure, fully tested module, separate from the UI.

a) Training window after a meal
- Large meal (≥60 g carbs, ≥700 kcal, or high fat): train 2–3 h later
- Moderate meal (30–60 g carbs): 1–2 h later
- Small carb snack (<30 g, low fat/fibre): 30–60 min later
- Nothing eaten in 4 h: suggest 20–40 g fast carbs 30–60 min before training
- Respect my unavailable times
- Example: "You had 85 g carbs at 12:00, so your best training window is 14:00–15:00."

b) Next meal
- 4–5 protein feeds per day, 3–5 h apart, ~0.4 g/kg protein each
- Post-workout meal within ~2 h of finishing
- Example: "Gym finished 16:30. Eat by 18:00: aim for 35 g protein, 70 g carbs."
- End-of-day check: "45 g protein short with 3 h until bed, e.g. 250 g Greek yoghurt + a whey shake."

c) Macro targets (lean bulk)
- Protein 1.8–2.2 g/kg (default 2.0), fat at least 0.8 g/kg, carbs fill the rest
- Slightly more carbs on training days than rest days (configurable)
- Starting calories = Mifflin-St Jeor BMR × activity factor + 250 kcal

d) Adaptive targets
- Target gain: 0.25–0.5% bodyweight per week (default 0.25%)
- After 14+ days of data, estimate my real TDEE from average intake vs trend-weight change (~7,700 kcal per kg)
- Weekly adjustment: ±100–150 kcal when the trend is outside the target band
- Example: "Trend +0.6 kg in 2 weeks (target +0.36 kg). Daily target lowered from 3,100 to 3,000 kcal."

e) Cardio catch-up
- Plan the rest of the week against the weekly target
- Spread missed sessions over the remaining days (max 1 extra per day). Prefer rest days or after upper sessions, and no hard cardio right before leg day
- Example: "No cardio Monday or Tuesday. Plan: Wed 40 min incline walk after upper, Fri 40 min Zone 2 bike, Sat 40 min walk. That still hits 120 min."

f) Training flags
- Progression and stall prompts (see section 1)
- Fatigue: reps dropping on 2+ exercises vs last session, plus poor sleep if logged → suggest a lighter session
- Volume: "Side delts: 6 hard sets this week vs a 12–20 target."

g) Guardrails
- Never recommend intake below estimated BMR, a deficit over 500 kcal/day, or weight loss above 1% bodyweight per week
- Flag sudden unexplained weight jumps so I can check the data
- Word everything as guidance, not medical advice

## 6. Today screen (home)
- "Next action" card (e.g., "Train 14:00–15:00", "Eat by 18:00")
- Macro progress, today's workout with a Start button, cardio this week, weight trend mini-chart
- Coach feed: the 3–5 most relevant recommendations, each with its "because"

## 7. Weekly review (auto-generated Sunday)
- Average intake vs target, trend weight change vs target, sessions completed, PRs, sets per muscle, cardio minutes
- Next week's calorie adjustment, with reasoning
- One-line summary, e.g. "5/6 sessions, 3 PRs, +0.2 kg trend: on target."

## Extras
- Daily check-in: sleep hours, energy (1–5), steps, water, creatine tick-box
- Export/import all data as JSON and CSV (backup, since the data lives on my phone)
- Dark mode, large tap targets, one-handed use
- Optional reminders (weigh-in, meals, gym window): before building, tell me what's realistic for an installed PWA on my phone

## Data model
Tables for: settings/profile, exercises, programmes, blocks, sessions, sets, foods, food entries, saved meals, cardio, weigh-ins, measurements, daily check-ins. Use IDs and timestamps everywhere so cloud sync can be added later.

## How to work
1. First save this spec as SPEC.md and create a CLAUDE.md with key conventions. Then give me a short build plan and ask up to 5 questions about anything unclear.
2. Build in phases, each fully working before moving on:
   - Phase 1: setup, data layer, workout logging + parser, weigh-ins
   - Phase 2: nutrition (manual → Open Food Facts search → barcode)
   - Phase 3: cardio, coach engine, Today screen
   - Phase 4: weekly review, charts, extras, export/import
3. Write unit tests for the parser and every coach rule, using the examples above as test cases.
4. Add a "Load demo data" button with 2–3 weeks of realistic data so I can see the coach working straight away.
5. After each phase, tell me how to run it, what to test on my phone, and what comes next.
6. Typed, clean code. No paid APIs.
