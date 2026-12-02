import { describe, expect, it } from 'vitest';
import { divRound, laborNetCents, partNetCents, totals, vatCents } from './invoice-math';

describe('invoice math', () => {
  it('rounds half up exactly, where floating point would not', () => {
    // 1.005 * 100 is 100.49999… in floating point, so Math.round gives 100.
    expect(divRound(10_050, 100)).toBe(101);
    expect(divRound(10_049, 100)).toBe(100);
    expect(divRound(0, 100)).toBe(0);
  });

  it('prices labour from hours × 100 and the hourly rate', () => {
    expect(laborNetCents(150, 6000)).toBe(9000); // 1.5 h at 60.00
    expect(laborNetCents(5, 3333)).toBe(167); // 0.05 h at 33.33 = 1.6665 → 1.67
  });

  it('rounds VAT per line, then sums', () => {
    const lines = [999, 999, 999].map((net) => ({ netCents: net, vatCents: vatCents(net, 2000) }));
    // Each line: 9.99 × 20% = 1.998 → 2.00. Rounding the sum instead would give 5.99.
    expect(lines.map((l) => l.vatCents)).toEqual([200, 200, 200]);
    expect(totals(lines)).toEqual({ subtotalCents: 2997, vatCents: 600, totalCents: 3597 });
  });

  it('handles zero-rated lines and empty invoices', () => {
    expect(vatCents(partNetCents(3, 1250), 0)).toBe(0);
    expect(totals([])).toEqual({ subtotalCents: 0, vatCents: 0, totalCents: 0 });
  });
});
