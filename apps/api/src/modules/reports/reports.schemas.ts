import { z } from 'zod';

const DAY = 86_400_000;

/** Calendar dates in the shop's time zone, both inclusive: from=2026-11-01&to=2026-11-30 is November. */
const DateRange = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine((r) => r.from <= r.to, { message: 'must not be before from', path: ['to'] })
  .refine((r) => Date.parse(r.to) - Date.parse(r.from) <= 731 * DAY, { message: 'the range can be at most two years', path: ['to'] });

export const RevenueQuery = DateRange.and(z.object({ groupBy: z.enum(['month', 'mechanic']).default('month') }));
export type RevenueInput = z.output<typeof RevenueQuery>;

export const UtilisationQuery = DateRange;
export type UtilisationInput = z.output<typeof UtilisationQuery>;

export const TopPartsQuery = DateRange.and(z.object({ limit: z.coerce.number().int().min(1).max(50).default(10) }));
export type TopPartsInput = z.output<typeof TopPartsQuery>;
