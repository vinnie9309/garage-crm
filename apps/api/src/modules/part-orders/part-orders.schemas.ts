import { z } from 'zod';
import { supplierName } from '../work-orders/work-orders.schemas';

export const PartOrdersQuery = z.object({ status: z.enum(['needed', 'ordered']) });
export type PartOrdersInput = z.output<typeof PartOrdersQuery>;

/** A part the shop orders for itself, typed in. */
export const CreateShopOrderSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    sku: z.string().trim().max(60).transform((s) => s || null).nullish(),
    qty: z.number().int().min(1).max(10_000),
    supplierName: supplierName.nullish(),
    expectedOn: z.iso.date().nullish(),
  })
  .strict();
export type CreateShopOrderInput = z.output<typeof CreateShopOrderSchema>;

/** The only change: it arrived. */
export const UpdateShopOrderSchema = z.object({ status: z.literal('received') }).strict();
