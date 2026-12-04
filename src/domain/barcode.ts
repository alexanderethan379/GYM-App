/**
 * Barcode validation for EAN-13, EAN-8, UPC-A and UPC-E (8 digits).
 * A camera can misread a digit, so codes are checked before looking them up.
 */

export type BarcodeCheck = { ok: true; code: string } | { ok: false; error: string };

/** GS1 check digit for the digits before the last one. */
export function gs1CheckDigit(body: string): number {
  let sum = 0;
  // Weights alternate 3,1,3,1… starting from the rightmost body digit.
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[body.length - 1 - i]);
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function normaliseBarcode(raw: string): string {
  return raw.replace(/[\s-]/g, '');
}

export function validateBarcode(raw: string): BarcodeCheck {
  const code = normaliseBarcode(raw);
  if (!/^\d+$/.test(code)) return { ok: false, error: 'A barcode is digits only.' };
  if (![8, 12, 13, 14].includes(code.length)) {
    return { ok: false, error: `Barcodes have 8, 12, 13 or 14 digits; this has ${code.length}.` };
  }
  const expected = gs1CheckDigit(code.slice(0, -1));
  if (Number(code.at(-1)) !== expected) {
    return { ok: false, error: `Check digit doesn't match (expected ${expected}). Re-scan or type it in.` };
  }
  return { ok: true, code };
}
