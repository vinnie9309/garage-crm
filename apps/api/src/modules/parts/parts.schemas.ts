import { z } from 'zod';
import { PageQuery, sortParams } from '../../common/pagination';

const cents = z.number().int().min(0).max(100_000_000);

const fields = {
  sku: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(200),
  supplierId: z.uuid().nullish(),
  costCents: cents,
  priceCents: cents,
  reorderLevel: z.number().int().min(0).max(100_000).default(0),
};

/** Stock starts at 0; use receive or adjust so every unit is in the ledger. */
export const CreatePartSchema = z.object(fields);
export type CreatePartInput = z.output<typeof CreatePartSchema>;

export const UpdatePartSchema = z
  .object({ ...fields, reorderLevel: fields.reorderLevel.removeDefault() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to change');
export type UpdatePartInput = z.output<typeof UpdatePartSchema>;

/** `sku` is the usual order; the others are what people sort by. */
export const PART_SORTS = ['sku', 'price', 'cost'] as const;

export const ListPartsQuery = PageQuery.extend({
  ...sortParams(PART_SORTS, 'sku', 'asc'),
  /** Matches SKU or name. */
  q: z.string().trim().min(1).max(100).optional(),
  /** Only parts at or below their reorder level. */
  lowStock: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});
export type ListPartsInput = z.output<typeof ListPartsQuery>;

export const ReceiveStockSchema = z.object({
  qty: z.number().int().min(1).max(100_000),
  /** Updates the part's cost to this delivery's unit cost. */
  costCents: cents.optional(),
});
export type ReceiveStockInput = z.output<typeof ReceiveStockSchema>;

export const AdjustStockSchema = z.object({
  /** Positive to add (e.g. found in a stock count), negative to remove (damaged, lost). */
  qtyDelta: z.number().int().min(-100_000).max(100_000).refine((n) => n !== 0, 'must not be 0'),
});
export type AdjustStockInput = z.output<typeof AdjustStockSchema>;

export const SuggestionsQuery = z.object({ q: z.string().trim().min(1).max(100) });
