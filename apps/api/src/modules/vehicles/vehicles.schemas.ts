import { z } from 'zod';
import { PageQuery } from '../../common/pagination';

/** Bulgarian plates use only Cyrillic letters that look like Latin ones; store them as Latin. */
const CYRILLIC_TO_LATIN: Record<string, string> = {
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X',
};

/** "са 1234-кх" → "CA1234KX": uppercase, Cyrillic look-alikes to Latin, separators removed. */
export function normalizePlate(input: string): string {
  return input
    .toUpperCase()
    .replace(/[АВЕКМНОРСТУХ]/g, (c) => CYRILLIC_TO_LATIN[c])
    .replace(/[^A-Z0-9]/g, '');
}

const plate = z.string().max(30).transform(normalizePlate).pipe(z.string().min(2, 'plate is too short').max(12));

const vin = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^[A-HJ-NPR-Z0-9]{17}$/, 'must be 17 characters: A-Z and 0-9, without I, O or Q'));

const fields = {
  customerId: z.uuid(),
  /** Optional: a car can be booked in before anyone has noted its plate. */
  plate: plate.nullish(),
  vin: vin.nullish(),
  make: z.string().trim().min(1).max(60),
  model: z.string().trim().max(60).transform((m) => m || null).nullish(),
  year: z.number().int().min(1900).max(2100).nullish(),
  engine: z.string().trim().max(60).nullish(),
  mileageKm: z.number().int().min(0).max(5_000_000).nullish(),
};

export const CreateVehicleSchema = z.object(fields);
export type CreateVehicleInput = z.output<typeof CreateVehicleSchema>;

/** Changing customerId transfers the vehicle to another customer of the same shop. */
export const UpdateVehicleSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to change');
export type UpdateVehicleInput = z.output<typeof UpdateVehicleSchema>;

export const ListVehiclesQuery = PageQuery.extend({
  /** Matches plate or VIN (normalised like stored plates), or make/model. */
  q: z.string().trim().min(1).max(100).optional(),
  customerId: z.uuid().optional(),
});
export type ListVehiclesInput = z.output<typeof ListVehiclesQuery>;
