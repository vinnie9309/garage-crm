import type { AppointmentStatus, InvoiceStatus, PartOrderStatus, WorkOrderStatus } from '../api/types';
import { intlLocale } from '../i18n';

/** Formatters for one locale, built once. Bulgaria has used the euro since 1 January 2026. */
const cache = new Map<string, ReturnType<typeof makeFormatters>>();
const makeFormatters = (locale: string) => ({
  money: new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }),
  dateTime: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Sofia' }),
  date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Europe/Sofia' }),
  time: new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'Europe/Sofia' }),
  number: new Intl.NumberFormat(locale),
});
function fmt() {
  const locale = intlLocale();
  if (!cache.has(locale)) cache.set(locale, makeFormatters(locale));
  return cache.get(locale)!;
}

export const formatMoney = (cents: number) => fmt().money.format(cents / 100);
export const formatDateTime = (iso: string) => fmt().dateTime.format(new Date(iso));
export const formatDate = (iso: string) => fmt().date.format(new Date(iso));
export const formatTime = (iso: string) => fmt().time.format(new Date(iso));
/** Bulgarian invoice numbers are printed as 10 digits. */
export const invoiceNumber = (n: number) => String(n).padStart(10, '0');

/** A YYYY-MM-DD date that has already passed in Sofia. */
export const isPast = (date: string) => date < new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Sofia' });

export const formatKm = (km: number | null) => (km === null ? '—' : `${fmt().number.format(km)} km`);

/** Euros typed by a person (e.g. 45.5) → integer cents, as the API expects. */
export const toCents = (euros: number) => Math.round(euros * 100);

/**
 * Colours per status, for badges, tab counters and the board's row edges. The
 * labels are translated: `status.<kind>.<status>` in i18n.
 */
export const STATUS_COLORS = {
  workOrder: { draft: 'orange', in_progress: 'blue', waiting: 'gray', done: 'green', invoiced: 'teal', cancelled: 'red' },
  invoice: { issued: 'orange', paid: 'green', void: 'gray' },
  appointment: { booked: 'blue', done: 'green', cancelled: 'gray' },
  partOrder: { needed: 'yellow', ordered: 'blue', received: 'green' },
} satisfies {
  workOrder: Record<WorkOrderStatus | 'waiting', string>; // a paused repair shows as waiting
  invoice: Record<InvoiceStatus, string>;
  appointment: Record<AppointmentStatus, string>;
  partOrder: Record<PartOrderStatus, string>;
};

/** Same rounding as the API's invoice math: half up, per line, in whole cents. */
const divRound = (a: number, b: number) => Math.floor((2 * a + b) / (2 * b));
export const lineVatCents = (netCents: number, vatBp: number) => divRound(netCents * vatBp, 10_000);
export const laborNetCents = (hours: number, rateCents: number) => divRound(Math.round(hours * 100) * rateCents, 100);

/** A work order's lines summed with the invoice's rounding (VAT per line). */
export function orderTotals(wo: {
  laborLines: { hours: number; rateCents: number; vatBp: number }[];
  partLines: { qty: number; unitPriceCents: number; vatBp: number }[];
}) {
  const lines = [
    ...wo.laborLines.map((l) => ({ net: laborNetCents(l.hours, l.rateCents), vatBp: l.vatBp })),
    ...wo.partLines.map((l) => ({ net: l.qty * l.unitPriceCents, vatBp: l.vatBp })),
  ];
  const netCents = lines.reduce((s, l) => s + l.net, 0);
  const vatCents = lines.reduce((s, l) => s + lineVatCents(l.net, l.vatBp), 0);
  return { netCents, vatCents, totalCents: netCents + vatCents };
}

/** "VW Golf", or just "VW" when the model isn't known. */
export const carName = (v: { make: string; model: string | null }) => (v.model ? `${v.make} ${v.model}` : v.make);

/** "CA1234KX · VW Golf", leaving out a missing plate. */
export const carLabel = (v: { plate: string | null; make: string; model: string | null }) =>
  v.plate ? `${v.plate} · ${carName(v)}` : carName(v);
