import { describe, expect, it } from 'vitest';
import { parseCsv, rowsFromCsv, toCsv } from './csv';

describe('csv', () => {
  it('quotes commas, quotes and newlines, and JSON-encodes objects', () => {
    const csv = toCsv([
      { id: 'a', name: 'Greek yoghurt, 0%', notes: 'He said "go"', load: { kind: 'kg', kg: 65 } },
      { id: 'b', name: 'Two\nlines', reps: 8 },
    ]);
    expect(csv).toBe(
      'id,name,notes,load,reps\r\n' +
        'a,"Greek yoghurt, 0%","He said ""go""","{""kind"":""kg"",""kg"":65}",\r\n' +
        'b,"Two\nlines",,,8\r\n',
    );
  });

  it('parses quoted fields, CRLF and a BOM', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n1,\r\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['1', ''],
    ]);
  });

  it('round-trips records with types restored', () => {
    const rows = [
      { id: '1', at: '2026-12-04T07:30:00.000Z', kg: 72.5, notes: 'after loo' },
      { id: '2', barcode: '5000112637922', favourite: true, per100g: { kcal: 59, protein: 10 }, day: '2026-12-04' },
    ];
    expect(rowsFromCsv(toCsv(rows))).toEqual(rows);
  });

  it('keeps ids, dates and barcodes as text even when numeric', () => {
    const [r] = rowsFromCsv('id,sessionId,barcode,reps\r\n123,456,0012,8\r\n');
    expect(r).toEqual({ id: '123', sessionId: '456', barcode: '0012', reps: 8 });
  });
});
