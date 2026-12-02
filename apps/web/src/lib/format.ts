import type { AppointmentStatus, InvoiceStatus, WorkOrderStatus } from '../api/types';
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

export const formatKm = (km: number | null) => (km === null ? '—' : `${fmt().number.format(km)} km`);

/** Euros typed by a person (e.g. 45.5) → integer cents, as the API expects. */
export const toCents = (euros: number) => Math.round(euros * 100);

/** Badge colours per status. The labels are translated: `status.<kind>.<status>` in i18n. */
export const STATUS_COLORS = {
  workOrder: { draft: 'gray', approved: 'blue', in_progress: 'orange', done: 'green', invoiced: 'teal', cancelled: 'red' },
  invoice: { issued: 'orange', paid: 'green', void: 'gray' },
  appointment: { booked: 'blue', done: 'green', cancelled: 'gray' },
} satisfies {
  workOrder: Record<WorkOrderStatus, string>;
  invoice: Record<InvoiceStatus, string>;
  appointment: Record<AppointmentStatus, string>;
};

/** Same rounding as the API's invoice math: half up, per line, in whole cents. */
const divRound = (a: number, b: number) => Math.floor((2 * a + b) / (2 * b));
export const lineVatCents = (netCents: number, vatBp: number) => divRound(netCents * vatBp, 10_000);
export const laborNetCents = (hours: number, rateCents: number) => divRound(Math.round(hours * 100) * rateCents, 100);

/** "VW Golf", or just "VW" when the model isn't known. */
export const carName = (v: { make: string; model: string | null }) => (v.model ? `${v.make} ${v.model}` : v.make);

/** "CA1234KX · VW Golf", leaving out a missing plate. */
export const carLabel = (v: { plate: string | null; make: string; model: string | null }) =>
  v.plate ? `${v.plate} · ${carName(v)}` : carName(v);
