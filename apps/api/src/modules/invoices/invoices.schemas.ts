import { z } from 'zod';
import { PageQuery, sortParams } from '../../common/pagination';

/** Numbers are issued in date order, so `issued` sorts by number. */
export const INVOICE_SORTS = ['issued', 'total', 'owed'] as const;

export const ListInvoicesQuery = PageQuery.extend({
  ...sortParams(INVOICE_SORTS, 'issued', 'desc'),
  status: z.enum(['issued', 'paid', 'void']).optional(),
  workOrderId: z.uuid().optional(),
});
export type ListInvoicesInput = z.output<typeof ListInvoicesQuery>;

export const CreatePaymentSchema = z.object({
  amountCents: z.number().int().min(1).max(100_000_000),
  method: z.enum(['cash', 'card', 'transfer']),
  /** When the money was received; defaults to now. Can be backdated, not future-dated. */
  paidAt: z.iso
    .datetime({ offset: true })
    .transform((s) => new Date(s))
    .refine((d) => d.getTime() <= Date.now() + 60_000, 'cannot be in the future')
    .optional(),
});
export type CreatePaymentInput = z.output<typeof CreatePaymentSchema>;
