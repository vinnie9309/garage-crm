import type { AdminShop } from '../api/types';

/** After this many days without activity, a shop's "last active" is highlighted. */
export const STALE_DAYS = 14;

const DAY = 86_400_000;

/** Whole days since `iso` (0 = within the last day), or null when it never happened. */
export function daysSince(iso: string | null, now = Date.now()) {
  if (!iso) return null;
  return Math.max(0, Math.floor((now - Date.parse(iso)) / DAY));
}

/** True if the shop's name, VAT number, owner or email contains `search` (any case). */
export function matchesShop(shop: AdminShop, search: string) {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [shop.shopName, shop.vatNumber, shop.ownerName, shop.ownerEmail].some((s) => s?.toLowerCase().includes(needle));
}

/** Shops that aren't suspended and were active in the last 7 days. */
export function activeThisWeek(shops: AdminShop[], now = Date.now()) {
  return shops.filter((s) => {
    const days = daysSince(s.lastActive, now);
    return !s.suspended && days !== null && days < 7;
  }).length;
}
