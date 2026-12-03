import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';
import { mondayOf, startingOn, workDays } from './appointments';

describe('week helpers', () => {
  it('finds the Monday of the week, Sundays included', () => {
    expect(mondayOf(dayjs('2026-12-03T15:00')).format('YYYY-MM-DD')).toBe('2026-11-30'); // Thursday
    expect(mondayOf(dayjs('2026-12-06T09:00')).format('YYYY-MM-DD')).toBe('2026-11-30'); // Sunday
  });
  it('lists Monday to Saturday', () => {
    expect(workDays(dayjs('2026-11-30')).map((d) => d.format('ddd'))).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  });
  it('picks the appointments that start on a day', () => {
    const items = [{ startsAt: '2026-12-01T09:00:00' }, { startsAt: '2026-12-02T09:00:00' }];
    expect(startingOn(items, dayjs('2026-12-01'))).toEqual([items[0]]);
  });
});
