import { describe, expect, it } from 'vitest';
import { monthsInRange } from './reports';

describe('monthsInRange', () => {
  it('adds the months with no invoices as zero', () => {
    const items = [{ month: '2026-03', netCents: 1000, vatCents: 200 }];
    expect(monthsInRange(items, '2026-01-01', '2026-04-30')).toEqual([
      { month: '2026-01', netCents: 0, vatCents: 0 },
      { month: '2026-02', netCents: 0, vatCents: 0 },
      { month: '2026-03', netCents: 1000, vatCents: 200 },
      { month: '2026-04', netCents: 0, vatCents: 0 },
    ]);
  });

  it('includes the part-months at both ends, across a new year', () => {
    expect(monthsInRange([], '2025-11-20', '2026-01-05').map((m) => m.month)).toEqual(['2025-11', '2025-12', '2026-01']);
  });

  it('gives one month when the range is inside it', () => {
    expect(monthsInRange([], '2026-05-10', '2026-05-10').map((m) => m.month)).toEqual(['2026-05']);
  });
});
