import { z } from 'zod';
import { PageQuery, sortParams } from '../../common/pagination';

const fields = {
  type: z.enum(['person', 'company']),
  name: z.string().trim().min(1).max(200),
  phone: z.string().trim().max(40).nullish(),
  email: z.string().trim().toLowerCase().pipe(z.email()).nullish(),
  vatNumber: z.string().trim().max(20).nullish(),
  notes: z.string().max(2000).nullish(),
};

export const CreateCustomerSchema = z.object({ ...fields, type: fields.type.default('person') });
export type CreateCustomerInput = z.output<typeof CreateCustomerSchema>;

export const UpdateCustomerSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to change');
export type UpdateCustomerInput = z.output<typeof UpdateCustomerSchema>;

export const CUSTOMER_SORTS = ['name'] as const;

export const ListCustomersQuery = PageQuery.extend({
  ...sortParams(CUSTOMER_SORTS, 'name', 'asc'),
  /** Matches name, phone, email or VAT number (case-insensitive, anywhere in the value). */
  q: z.string().trim().min(1).max(100).optional(),
});
export type ListCustomersInput = z.output<typeof ListCustomersQuery>;
