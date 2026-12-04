import { describe, expect, it } from 'vitest';
import type { AdminShop } from '../api/types';
import { activeThisWeek, daysSince, matchesShop } from './adminShops';

const now = Date.parse('2026-12-04T12:00:00Z');
const shop = (over: Partial<AdminShop> = {}): AdminShop => ({
  shopId: 's',
  shopName: 'Автосервиз Иванов',
  vatNumber: 'BG204512378',
  ownerName: 'Иван Иванов',
  ownerEmail: 'ivan@ivanov-auto.bg',
  createdAt: '2026-11-01T00:00:00Z',
  suspended: false,
  lastActive: '2026-12-04T08:00:00Z',
  people: 2,
  workOrders30d: 5,
  own: false,
  ...over,
});

describe('daysSince', () => {
  it('counts whole days, and is null when it never happened', () => {
    expect(daysSince('2026-12-04T08:00:00Z', now)).toBe(0);
    expect(daysSince('2026-12-03T11:00:00Z', now)).toBe(1);
    expect(daysSince('2026-11-10T12:00:00Z', now)).toBe(24);
    expect(daysSince(null, now)).toBeNull();
  });
});

describe('matchesShop', () => {
  it('matches name, VAT number, owner and email, in any case', () => {
    for (const s of ['иванов', 'bg2045', 'ИВАН', 'ivanov-auto']) expect(matchesShop(shop(), s)).toBe(true);
    expect(matchesShop(shop(), 'петров')).toBe(false);
    expect(matchesShop(shop({ vatNumber: null, ownerEmail: null }), '  ')).toBe(true);
  });
});

describe('activeThisWeek', () => {
  it('counts shops active in the last 7 days that are not suspended', () => {
    const shops = [
      shop(),
      shop({ lastActive: '2026-11-20T00:00:00Z' }),
      shop({ lastActive: null }),
      shop({ suspended: true }),
    ];
    expect(activeThisWeek(shops, now)).toBe(1);
  });
});
