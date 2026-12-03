import { z } from 'zod';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

export const CreateAppointmentSchema = z
  .object({
    vehicleId: z.uuid(),
    mechanicId: z.uuid(),
    startsAt: instant,
    endsAt: instant,
    note: z.string().trim().max(1000).nullish(),
  })
  .refine((a) => a.endsAt > a.startsAt, { message: 'must be after startsAt', path: ['endsAt'] })
  .refine((a) => a.endsAt.getTime() - a.startsAt.getTime() <= 12 * HOUR, { message: 'an appointment is at most 12 hours', path: ['endsAt'] });
export type CreateAppointmentInput = z.output<typeof CreateAppointmentSchema>;

/** Any field can change, in any status: a no-show can be moved, cancelled or reopened. */
export const UpdateAppointmentSchema = z
  .object({
    vehicleId: z.uuid(),
    mechanicId: z.uuid(),
    startsAt: instant,
    endsAt: instant,
    note: z.string().trim().max(1000).nullable(),
    status: z.enum(['booked', 'done', 'cancelled']),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to change');
export type UpdateAppointmentInput = z.output<typeof UpdateAppointmentSchema>;

/** A calendar window: appointments that overlap [from, to). */
export const ListAppointmentsQuery = z
  .object({
    from: instant,
    to: instant,
    mechanicId: z.uuid().optional(),
    vehicleId: z.uuid().optional(),
    status: z.enum(['booked', 'cancelled', 'done']).optional(),
  })
  .refine((q) => q.to > q.from, { message: 'must be after from', path: ['to'] })
  .refine((q) => q.to.getTime() - q.from.getTime() <= 62 * DAY, { message: 'the window can be at most 62 days', path: ['to'] });
export type ListAppointmentsInput = z.output<typeof ListAppointmentsQuery>;
