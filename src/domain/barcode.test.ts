import { describe, expect, it } from 'vitest';
import { gs1CheckDigit, validateBarcode } from './barcode';

describe('validateBarcode', () => {
  it('accepts valid EAN-13, EAN-8 and UPC-A codes', () => {
    expect(validateBarcode('5000159484695')).toEqual({ ok: true, code: '5000159484695' });
    expect(validateBarcode('96385074')).toEqual({ ok: true, code: '96385074' });
    expect(validateBarcode('036000291452')).toEqual({ ok: true, code: '036000291452' });
  });
  it('strips spaces and dashes typed by hand', () => {
    expect(validateBarcode('5 000159 484695')).toEqual({ ok: true, code: '5000159484695' });
  });
  it('rejects a misread digit via the check digit', () => {
    const r = validateBarcode('5000159484694');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/expected 5/);
  });
  it('rejects wrong lengths and letters', () => {
    expect(validateBarcode('12345').ok).toBe(false);
    expect(validateBarcode('50001594846AB').ok).toBe(false);
  });
  it('computes GS1 check digits', () => {
    expect(gs1CheckDigit('400638133393')).toBe(1);
  });
});
