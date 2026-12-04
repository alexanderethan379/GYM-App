/**
 * Quick-entry parser: turns free text such as "2x6 @ 65" or "65kg 8, 7, 6"
 * into a list of sets. It never guesses silently: anything ambiguous is
 * returned as an error with a hint, and unusual values come back as warnings
 * so the UI can ask for confirmation.
 */

export type Load =
  | { kind: 'kg'; kg: number }
  | { kind: 'bodyweight' }
  | { kind: 'bodyweight-plus'; addedKg: number };

export interface ParsedSet {
  reps: number;
  load: Load;
  rir?: number;
  rpe?: number;
}

export type ParseResult =
  | { ok: true; sets: ParsedSet[]; warnings: string[] }
  | { ok: false; error: string };

const NUM = String.raw`\d+(?:\.\d+)?`;
// A weight token: "65", "65kg", "bw", "bw+10", "+10kg"
const WEIGHT = String.raw`(bw\s*\+\s*${NUM}\s*(?:kg)?|bw|\+\s*${NUM}\s*(?:kg)?|${NUM}\s*(?:kg)?)`;

const SETS_REPS_WORDS = new RegExp(
  String.raw`^(\d+)\s*sets?\s*(?:of\s*)?(?:x\s*)?(\d+)\s*(?:reps?)?\s*(?:each)?(?:\s*(?:@|at)\s*|\s+)${WEIGHT}$`,
);
const SETS_X_REPS_WEIGHT = new RegExp(String.raw`^(\d+)\s*x\s*(\d+)\s*(?:reps?)?(?:\s*(?:@|at)\s*|\s+)${WEIGHT}$`);
const WEIGHT_THEN_REPS_LIST = new RegExp(String.raw`^${WEIGHT}(?:\s*(?:x|for|:)\s*|\s+)(\d+(?:\s*,\s*\d+)*)$`);
const WEIGHT_X_REPS = new RegExp(String.raw`^${WEIGHT}\s*x\s*(\d+)$`);

function normalise(input: string): string {
  return input
    .toLowerCase()
    .replace(/[×*]/g, 'x')
    .replace(/kgs?\b|kilos?\b/g, 'kg')
    .replace(/bodyweight|body weight/g, 'bw')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseWeight(token: string): Load {
  const t = token.replace(/\s+/g, '').replace(/kg$/, '');
  if (t === 'bw') return { kind: 'bodyweight' };
  if (t.startsWith('bw+')) return { kind: 'bodyweight-plus', addedKg: Number(t.slice(3)) };
  if (t.startsWith('+')) return { kind: 'bodyweight-plus', addedKg: Number(t.slice(1)) };
  return { kind: 'kg', kg: Number(t) };
}

/** A weight token is explicit when it carries a unit, "bw" or a leading "+". */
function isExplicitWeight(token: string): boolean {
  return /kg|bw|\+/.test(token);
}

function extractEffort(text: string): { rest: string; rir?: number; rpe?: number } {
  let rest = text;
  let rir: number | undefined;
  let rpe: number | undefined;
  rest = rest.replace(new RegExp(String.raw`\brir\s*(${NUM})`), (_m, v: string) => {
    rir = Number(v);
    return '';
  });
  rest = rest.replace(new RegExp(String.raw`\brpe\s*(${NUM})`), (_m, v: string) => {
    rpe = Number(v);
    return '';
  });
  return { rest: rest.replace(/\s+/g, ' ').trim(), rir, rpe };
}

function repeat(count: number, reps: number, load: Load): ParsedSet[] {
  return Array.from({ length: count }, () => ({ reps, load }));
}

function validate(sets: ParsedSet[]): ParseResult {
  const warnings: string[] = [];
  for (const s of sets) {
    if (!Number.isInteger(s.reps) || s.reps < 1) {
      return { ok: false, error: `"${s.reps}" is not a valid rep count.` };
    }
    if (s.reps > 30) warnings.push(`${s.reps} reps is unusually high. Please check.`);
    const kg = s.load.kind === 'kg' ? s.load.kg : s.load.kind === 'bodyweight-plus' ? s.load.addedKg : 0;
    if (kg > 300) warnings.push(`${kg} kg is unusually heavy. Please check.`);
    if (s.load.kind === 'kg' && s.load.kg === 0) warnings.push('Weight is 0 kg. Use "bw" for bodyweight sets.');
  }
  if (sets.length > 10) warnings.push(`${sets.length} sets in one entry. Please check.`);
  return { ok: true, sets, warnings: [...new Set(warnings)] };
}

export function parseSets(input: string): ParseResult {
  const raw = normalise(input);
  if (!raw) return { ok: false, error: 'Type something like "2x6 @ 65" or "65kg 8, 7, 6".' };

  const { rest: text, rir, rpe } = extractEffort(raw);
  const withEffort = (sets: ParsedSet[]): ParsedSet[] =>
    sets.map((s) => ({ ...s, ...(rir !== undefined && { rir }), ...(rpe !== undefined && { rpe }) }));

  // "2 sets 6 reps each 65kg", "3 sets of 8 @ 60"
  let m = SETS_REPS_WORDS.exec(text);
  if (m) return validate(withEffort(repeat(Number(m[1]), Number(m[2]), parseWeight(m[3]!))));

  // "2x6 @ 65", "2x6 65kg", "3x10 bw"
  m = SETS_X_REPS_WEIGHT.exec(text);
  if (m) return validate(withEffort(repeat(Number(m[1]), Number(m[2]), parseWeight(m[3]!))));

  // "65kg 8, 7, 6", "bw x 12", "+10kg x 8"
  m = WEIGHT_THEN_REPS_LIST.exec(text);
  if (m && isExplicitWeight(m[1]!)) {
    const load = parseWeight(m[1]!);
    const reps = m[2]!.split(',').map((r) => Number(r.trim()));
    return validate(withEffort(reps.map((r) => ({ reps: r, load }))));
  }

  // "60 x 10, 62.5 x 8" (one or more weight x reps pairs)
  const parts = text.split(/\s*[,;]\s*/).filter(Boolean);
  const pairs = parts.map((p) => WEIGHT_X_REPS.exec(p));
  if (pairs.length > 0 && pairs.every((p) => p !== null)) {
    const sets = pairs.map((p) => ({ reps: Number(p![2]), load: parseWeight(p![1]!) }));
    if (sets.length === 1 && !isExplicitWeight(pairs[0]![1]!)) {
      const only = sets[0]!;
      if (only.load.kind === 'kg' && only.load.kg <= 10) {
        return {
          ok: false,
          error: `"${text}" is ambiguous: ${only.load.kg} sets of ${only.reps}, or ${only.load.kg} kg for ${only.reps}? Add a weight, e.g. "${only.load.kg}x${only.reps} @ 60" or "${only.load.kg}kg x ${only.reps}".`,
        };
      }
    }
    return validate(withEffort(sets));
  }

  if (m) {
    // Matched "<number> <reps list>" with no unit, e.g. "65 8, 7, 6".
    return {
      ok: false,
      error: `Not sure which number is the weight. Add "kg", e.g. "${m[1]}kg ${m[2]}".`,
    };
  }

  return {
    ok: false,
    error: 'Could not read that. Try "2x6 @ 65", "65kg 8, 7, 6", "60 x 10, 62.5 x 8" or "bw x 12".',
  };
}

export function describeLoad(load: Load): string {
  switch (load.kind) {
    case 'kg':
      return `${trimKg(load.kg)} kg`;
    case 'bodyweight':
      return 'bodyweight';
    case 'bodyweight-plus':
      return `BW + ${trimKg(load.addedKg)} kg`;
  }
}

/** Summarise sets the way a lifter would write them: "2 × 6 @ 65 kg" or "8, 7, 6 @ 65 kg". */
export function describeSets(sets: ParsedSet[]): string {
  const groups: { load: string; reps: number[] }[] = [];
  for (const s of sets) {
    const load = describeLoad(s.load);
    const last = groups[groups.length - 1];
    if (last && last.load === load) last.reps.push(s.reps);
    else groups.push({ load, reps: [s.reps] });
  }
  return groups
    .map((g) => {
      const allSame = g.reps.every((r) => r === g.reps[0]);
      const reps = allSame && g.reps.length > 1 ? `${g.reps.length} × ${g.reps[0]}` : g.reps.join(', ');
      return g.reps.length === 1 ? `1 × ${g.reps[0]} @ ${g.load}` : `${reps} @ ${g.load}`;
    })
    .join(', ');
}

function trimKg(kg: number): string {
  return Number.isInteger(kg) ? String(kg) : String(Math.round(kg * 100) / 100);
}
