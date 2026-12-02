import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Selectable } from 'kysely';
import { TenantDb } from '../../db/tenant-db';
import type { Appointments } from '../../db/types';
import type { AuthUser } from '../auth/auth-user';
import type { CreateAppointmentInput, ListAppointmentsInput, UpdateAppointmentInput } from './appointments.schemas';

const COLUMNS = [
  'id', 'vehicle_id', 'mechanic_id', 'starts_at', 'ends_at', 'status', 'note', 'created_at', 'updated_at',
] as const;
type AppointmentRow = Pick<Selectable<Appointments>, (typeof COLUMNS)[number]>;

/**
 * The shop's booking calendar. Double-booking a mechanic is prevented by the
 * database itself: the appointments_no_overlap exclusion constraint rejects
 * any live appointment whose time range overlaps another of the same
 * mechanic's, even when two requests race. The filter turns that into 409.
 */
@Injectable()
export class AppointmentsService {
  constructor(private readonly tenantDb: TenantDb) {}

  /** Mechanics see only their own calendar. */
  async list({ from, to, mechanicId, vehicleId, status }: ListAppointmentsInput, user: AuthUser) {
    let query = this.tenantDb.trx
      .selectFrom('appointments as a')
      .innerJoin('vehicles as v', 'v.id', 'a.vehicle_id')
      .select(COLUMNS.map((c) => `a.${c}` as const))
      .select(['v.plate', 'v.make', 'v.model'])
      .where('a.starts_at', '<', to)
      .where('a.ends_at', '>', from)
      .orderBy('a.starts_at')
      .orderBy('a.id');
    if (mechanicId) query = query.where('a.mechanic_id', '=', mechanicId);
    if (user.role === 'mechanic') query = query.where('a.mechanic_id', '=', user.userId);
    if (vehicleId) query = query.where('a.vehicle_id', '=', vehicleId);
    if (status) query = query.where('a.status', '=', status);
    const rows = await query.execute();
    return { items: rows.map((r) => ({ ...toDto(r), vehicle: { id: r.vehicle_id, plate: r.plate, make: r.make, model: r.model } })) };
  }

  async get(id: string, user: AuthUser) {
    let query = this.tenantDb.trx.selectFrom('appointments').select(COLUMNS).where('id', '=', id);
    if (user.role === 'mechanic') query = query.where('mechanic_id', '=', user.userId);
    const row = await query.executeTakeFirst();
    if (!row) throw new NotFoundException();
    return toDto(row);
  }

  async create(input: CreateAppointmentInput) {
    await this.assertActiveStaff(input.mechanicId);
    const row = await this.tenantDb.trx
      .insertInto('appointments')
      .values({
        shop_id: this.tenantDb.tenant.shopId,
        vehicle_id: input.vehicleId,
        mechanic_id: input.mechanicId,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        note: input.note,
      })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    return toDto(row);
  }

  /** Booked appointments can be moved, reassigned, done or cancelled; done and cancelled ones are final. */
  async update(id: string, input: UpdateAppointmentInput) {
    const current = await this.tenantDb.trx
      .selectFrom('appointments')
      .select('status')
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!current) throw new NotFoundException();
    if (current.status !== 'booked') {
      throw new ConflictException({ code: 'APPOINTMENT_CLOSED', message: `A ${current.status} appointment can no longer be changed` });
    }
    if (input.mechanicId) await this.assertActiveStaff(input.mechanicId);

    // A CHECK constraint rejects an end before the start (422), whichever of the two changed.
    const row = await this.tenantDb.trx
      .updateTable('appointments')
      .set({
        vehicle_id: input.vehicleId,
        mechanic_id: input.mechanicId,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        note: input.note,
        status: input.status,
      })
      .where('id', '=', id)
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    return toDto(row);
  }

  /** The composite foreign key keeps mechanics within the shop; this also rules out deactivated staff. */
  private async assertActiveStaff(userId: string) {
    const user = await this.tenantDb.trx.selectFrom('users').select('active').where('id', '=', userId).executeTakeFirst();
    if (!user?.active) {
      throw new UnprocessableEntityException({ code: 'REFERENCE_NOT_FOUND', message: 'Mechanic not found or not active' });
    }
  }
}

function toDto(row: AppointmentRow) {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    mechanicId: row.mechanic_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
