import type { AppointmentStatus, InvoiceStatus, WorkOrderStatus } from '../api/types';

/** Bulgaria has used the euro since 1 January 2026. */
const money = new Intl.NumberFormat('bg-BG', { style: 'currency', currency: 'EUR' });
const dateTime = new Intl.DateTimeFormat('bg-BG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Sofia' });
const date = new Intl.DateTimeFormat('bg-BG', { dateStyle: 'medium', timeZone: 'Europe/Sofia' });
const time = new Intl.DateTimeFormat('bg-BG', { timeStyle: 'short', timeZone: 'Europe/Sofia' });

export const formatMoney = (cents: number) => money.format(cents / 100);
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatDate = (iso: string) => date.format(new Date(iso));
export const formatTime = (iso: string) => time.format(new Date(iso));
/** Bulgarian invoice numbers are printed as 10 digits. */
export const invoiceNumber = (n: number) => String(n).padStart(10, '0');

export const formatKm = (km: number | null) => (km === null ? '—' : `${km.toLocaleString('bg-BG')} km`);

/** Euros typed by a person (e.g. 45.5) → integer cents, as the API expects. */
export const toCents = (euros: number) => Math.round(euros * 100);

export const WORK_ORDER_STATUS: Record<WorkOrderStatus, { label: string; color: string }> = {
  draft: { label: 'Draft', color: 'gray' },
  approved: { label: 'Approved', color: 'blue' },
  in_progress: { label: 'In progress', color: 'orange' },
  done: { label: 'Done', color: 'green' },
  invoiced: { label: 'Invoiced', color: 'teal' },
  cancelled: { label: 'Cancelled', color: 'red' },
};

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; color: string }> = {
  issued: { label: 'Unpaid', color: 'orange' },
  paid: { label: 'Paid', color: 'green' },
  void: { label: 'Void', color: 'gray' },
};

export const APPOINTMENT_STATUS: Record<AppointmentStatus, { label: string; color: string }> = {
  booked: { label: 'Booked', color: 'blue' },
  done: { label: 'Done', color: 'green' },
  cancelled: { label: 'Cancelled', color: 'gray' },
};

/** Same rounding as the API's invoice math: half up, per line, in whole cents. */
const divRound = (a: number, b: number) => Math.floor((2 * a + b) / (2 * b));
export const lineVatCents = (netCents: number, vatBp: number) => divRound(netCents * vatBp, 10_000);
export const laborNetCents = (hours: number, rateCents: number) => divRound(Math.round(hours * 100) * rateCents, 100);
