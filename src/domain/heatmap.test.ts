import { describe, expect, it } from 'vitest';
import { heatFor } from './heatmap';

describe('heatFor (muscle heatmap)', () => {
  it('SPEC example: side delts 6 sets vs a 12–20 target is below, half way there', () => {
    expect(heatFor(6, { min: 12, max: 20 })).toEqual({ status: 'below', level: 0.5, setsToMin: 6 });
  });
  it('in range and above', () => {
    expect(heatFor(12, { min: 12, max: 20 }).status).toBe('in-range');
    expect(heatFor(20, { min: 12, max: 20 }).status).toBe('in-range');
    expect(heatFor(21, { min: 12, max: 20 }).status).toBe('above');
  });
  it('no sets yet against a real target', () => {
    expect(heatFor(0, { min: 10, max: 20 })).toEqual({ status: 'none', level: 0, setsToMin: 10 });
  });
  it('muscles with no minimum stay neutral until trained', () => {
    expect(heatFor(0, { min: 0, max: 12 }).status).toBe('untargeted');
    expect(heatFor(3.5, { min: 0, max: 12 }).status).toBe('in-range');
    expect(heatFor(13, { min: 0, max: 12 }).status).toBe('above');
  });
  it('counts half sets from secondary work', () => {
    expect(heatFor(9.5, { min: 12, max: 20 }).setsToMin).toBe(2.5);
  });
});
