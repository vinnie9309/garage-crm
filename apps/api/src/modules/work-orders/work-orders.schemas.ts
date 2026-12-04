import { z } from 'zod';
import { PageQuery } from '../../common/pagination';
import { CreateCustomerSchema } from '../customers/customers.schemas';
import { CreateVehicleSchema } from '../vehicles/vehicles.schemas';
import { ACTIONS } from './work-order-status';

/** Bulgarian standard VAT rate, in basis points (20%). */
const DEFAULT_VAT_BP = 2000;

const vatBp = z.number().int().min(0).max(10_000);
const cents = z.number().int().min(0).max(100_000_000);
const nonEmpty = (v: object) => Object.keys(v).length > 0;

export const CreateWorkOrderSchema = z.object({
  vehicleId: z.uuid(),
  /** Optional: a routine job like an oil change needs no description. */
  complaint: z.string().trim().max(2000).default(''),
  mileageInKm: z.number().int().min(0).max(5_000_000).nullish(),
});
export type CreateWorkOrderInput = z.output<typeof CreateWorkOrderSchema>;

/**
 * A new work order from one form, with its car and owner. Each is a saved
 * record (with `id`, whose fields are updated where they differ) or a new one.
 */
export const IntakeSchema = CreateWorkOrderSchema.omit({ vehicleId: true }).extend({
  owner: CreateCustomerSchema.pick({ name: true, phone: true }).extend({ id: z.uuid().optional() }),
  vehicle: CreateVehicleSchema.pick({ plate: true, make: true, model: true }).extend({ id: z.uuid().optional() }),
});
export type IntakeInput = z.output<typeof IntakeSchema>;

/** `version` is the one the client last saw; a stale version gets 409 VERSION_CONFLICT. */
export const UpdateWorkOrderSchema = z.object({
  version: z.number().int().min(1),
  complaint: z.string().trim().max(2000).optional(),
  diagnosis: z.string().trim().max(5000).nullish(),
  mileageInKm: z.number().int().min(0).max(5_000_000).nullish(),
}).refine((v) => Object.keys(v).length > 1, 'Provide at least one field to change');
export type UpdateWorkOrderInput = z.output<typeof UpdateWorkOrderSchema>;

/** Fields a mechanic may change on a job they work on. */
export const MECHANIC_FIELDS: readonly string[] = ['version', 'diagnosis', 'mileageInKm'];

export const ActionSchema = z.object({
  action: z.enum(ACTIONS),
  version: z.number().int().min(1),
  /** What a paused repair is waiting for, e.g. "a part"; only kept while it waits. */
  reason: z.string().trim().max(200).optional(),
});
export type ActionInput = z.output<typeof ActionSchema>;

export const ListWorkOrdersQuery = PageQuery.extend({
  status: z.enum(['draft', 'in_progress', 'done', 'invoiced', 'cancelled']).optional(),
  /** Orders with a labour line for this mechanic. */
  mechanicId: z.uuid().optional(),
  vehicleId: z.uuid().optional(),
});
export type ListWorkOrdersInput = z.output<typeof ListWorkOrdersQuery>;

/** Hours in steps of 0.01 (stored as hours × 100), e.g. 1.5 for an hour and a half. */
const hours = z.number().positive().max(1000).multipleOf(0.01);

export const CreateLaborLineSchema = z.object({
  description: z.string().trim().min(1).max(500),
  hours,
  rateCents: cents,
  vatBp: vatBp.default(DEFAULT_VAT_BP),
  mechanicId: z.uuid().nullish(),
});
export type CreateLaborLineInput = z.output<typeof CreateLaborLineSchema>;

export const UpdateLaborLineSchema = z
  .object({
    description: z.string().trim().min(1).max(500),
    hours,
    rateCents: cents,
    vatBp,
    mechanicId: z.uuid().nullable(),
  })
  .partial()
  .refine(nonEmpty, 'Provide at least one field to change');
export type UpdateLaborLineInput = z.output<typeof UpdateLaborLineSchema>;

const qty = z.number().int().min(1).max(10_000);
export const supplierName = z.string().trim().min(1).max(200);
const expectedOn = z.iso.date();

/** A part can be added as already ordered, e.g. from the orders page. */
const orderFields = {
  orderStatus: z.enum(['needed', 'ordered']).optional(),
  supplierName: supplierName.nullish(),
  expectedOn: expectedOn.nullish(),
};

/**
 * A part from the catalogue (its price is copied; adding one already on the
 * order raises its qty), or one typed in with its own name and price, which
 * never touches stock. Without an orderStatus, a catalogue part the stock
 * covers counts as received and any other part needs ordering.
 */
export const CreatePartLineSchema = z.union([
  z.object({ partId: z.uuid(), qty, vatBp: vatBp.default(DEFAULT_VAT_BP), ...orderFields }).strict(),
  z
    .object({
      name: z.string().trim().min(1).max(200),
      sku: z.string().trim().max(60).transform((s) => s || null).nullish(),
      qty,
      unitPriceCents: cents,
      vatBp: vatBp.default(DEFAULT_VAT_BP),
      ...orderFields,
    })
    .strict(),
]);
export type CreatePartLineInput = z.output<typeof CreatePartLineSchema>;

export const PART_ORDER_STATUSES = ['needed', 'ordered', 'received'] as const;

/**
 * unitPriceCents can be lowered for a discount; it never follows later catalogue price changes.
 * The order fields track the part's way to the shop; a new supplier name adds the supplier.
 */
export const UpdatePartLineSchema = z
  .object({
    qty,
    unitPriceCents: cents,
    vatBp,
    orderStatus: z.enum(PART_ORDER_STATUSES),
    supplierName: supplierName.nullable(),
    expectedOn: expectedOn.nullable(),
  })
  .partial()
  .refine(nonEmpty, 'Provide at least one field to change');
export type UpdatePartLineInput = z.output<typeof UpdatePartLineSchema>;
