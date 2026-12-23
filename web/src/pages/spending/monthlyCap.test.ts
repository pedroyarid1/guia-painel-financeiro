import { describe, expect, it } from 'vitest';
import { capSeriesMonths } from './monthlyCap.ts';

describe('capSeriesMonths', () => {
  it('clamps requested months cleanly', () => {
    expect(capSeriesMonths(8, 12)).toBe(8);
    expect(capSeriesMonths(15, 12)).toBe(12);
    expect(capSeriesMonths(0, 12)).toBe(12);
  });
});
