import { z } from 'zod';
import { PageQuery } from '../../common/pagination';

export const ListInvoicesQuery = PageQuery.extend({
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
