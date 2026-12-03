import dayjs from 'dayjs';

export interface MonthRevenue {
  month: string; // YYYY-MM
  netCents: number;
  vatCents: number;
}

/**
 * Every month from `from` to `to` (YYYY-MM-DD), with its revenue. The API lists
 * only months with invoices; here the others are zero, so the chart shows them as empty.
 */
export function monthsInRange(items: MonthRevenue[], from: string, to: string): MonthRevenue[] {
  const byMonth = new Map(items.map((m) => [m.month, m]));
  const months: MonthRevenue[] = [];
  for (let m = dayjs(from).startOf('month'); !m.isAfter(to); m = m.add(1, 'month')) {
    const month = m.format('YYYY-MM');
    const found = byMonth.get(month);
    months.push({ month, netCents: found?.netCents ?? 0, vatCents: found?.vatCents ?? 0 });
  }
  return months;
}
