import type { InvoiceDetail, WorkOrderDetail } from '../api/types';
import { laborNetCents, lineVatCents } from './format';

/** One line of a printed offer or invoice. Labour is counted in hours, parts in pieces. */
export interface DocumentLine {
  key: string;
  description: string;
  qty: number;
  hours: boolean;
  unitCents: number;
  netCents: number;
  vatCents: number;
  vatBp: number;
}

/** The offer's lines: labour first, then parts, priced the way the invoice will be. */
export function offerLines(wo: Pick<WorkOrderDetail, 'laborLines' | 'partLines'>): DocumentLine[] {
  const labour = wo.laborLines.map((l) => {
    const netCents = laborNetCents(l.hours, l.rateCents);
    return { key: l.id, description: l.description, qty: l.hours, hours: true, unitCents: l.rateCents, netCents, vatCents: lineVatCents(netCents, l.vatBp), vatBp: l.vatBp };
  });
  const parts = wo.partLines.map((l) => {
    const netCents = l.qty * l.unitPriceCents;
    return { key: l.id, description: l.name, qty: l.qty, hours: false, unitCents: l.unitPriceCents, netCents, vatCents: lineVatCents(netCents, l.vatBp), vatBp: l.vatBp };
  });
  return [...labour, ...parts];
}

/** The invoice's lines, as the API issued them. */
export function invoiceLines(inv: Pick<InvoiceDetail, 'lines'>): DocumentLine[] {
  return inv.lines.map((l, i) => ({
    key: String(i),
    description: l.description,
    qty: l.qty,
    hours: l.kind === 'labor',
    unitCents: l.unitPriceCents,
    netCents: l.netCents,
    vatCents: l.vatCents,
    vatBp: l.vatBp,
  }));
}
