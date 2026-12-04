/** RFC 4180 CSV: comma separated, CRLF rows, fields quoted when needed. */

function cell(v: unknown): string {
  if (v === undefined || v === null) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows to CSV. Columns default to every key seen, in first-seen order. Objects and arrays become JSON. */
export function toCsv(rows: readonly Record<string, unknown>[], columns?: readonly string[]): string {
  const cols = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const lines = [cols.map(cell).join(',')];
  for (const r of rows) lines.push(cols.map((c) => cell(r[c])).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/** CSV text to rows of cells. Handles quotes, escaped quotes, commas and newlines inside quotes, and a UTF-8 BOM. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/** Fields that always stay text, even when they look like numbers (barcodes, dates, ids). */
const TEXT_FIELDS = new Set(['id', 'name', 'brand', 'barcode', 'notes', 'note', 'day', 'type', 'dayName', 'title', 'label', 'reason', 'key', 'query', 'summary']);

function isTextField(col: string): boolean {
  return TEXT_FIELDS.has(col) || /(Id|Label|Date|At|^at)$/.test(col) || col === 'at';
}

/**
 * CSV made by toCsv back into records. Empty cells are left out, JSON
 * objects/arrays are parsed, "true"/"false" become booleans, and numbers
 * become numbers except in text fields such as ids, dates and barcodes.
 */
export function rowsFromCsv(text: string): Record<string, unknown>[] {
  const [header, ...body] = parseCsv(text);
  if (!header) return [];
  return body.map((cells) => {
    const out: Record<string, unknown> = {};
    header.forEach((col, i) => {
      const raw = cells[i] ?? '';
      if (raw === '') return;
      if (isTextField(col)) out[col] = raw;
      else if (/^[[{]/.test(raw)) {
        try {
          out[col] = JSON.parse(raw);
        } catch {
          out[col] = raw;
        }
      } else if (raw === 'true' || raw === 'false') out[col] = raw === 'true';
      else if (/^-?\d+(\.\d+)?$/.test(raw)) out[col] = Number(raw);
      else out[col] = raw;
    });
    return out;
  });
}
