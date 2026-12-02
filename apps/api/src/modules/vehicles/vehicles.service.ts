import { Injectable, NotFoundException } from '@nestjs/common';
import type { Selectable } from 'kysely';
import { z } from 'zod';
import { containsPattern, decodeCursor, toPage } from '../../common/pagination';
import { TenantDb } from '../../db/tenant-db';
import type { Vehicles } from '../../db/types';
import { type CreateVehicleInput, type ListVehiclesInput, normalizePlate, type UpdateVehicleInput } from './vehicles.schemas';

const COLUMNS = [
  'id', 'customer_id', 'plate', 'vin', 'make', 'model', 'year', 'engine', 'mileage_km', 'created_at', 'updated_at',
] as const;
type VehicleRow = Pick<Selectable<Vehicles>, (typeof COLUMNS)[number]>;

/** Vehicles of the caller's shop; RLS scopes every query. */
@Injectable()
export class VehiclesService {
  constructor(private readonly tenantDb: TenantDb) {}

  async list({ q, customerId, limit, cursor }: ListVehiclesInput) {
    let query = this.tenantDb.trx
      .selectFrom('vehicles')
      .select(COLUMNS)
      .orderBy('plate') // unique per shop, so it is a complete sort key
      .limit(limit + 1);
    if (customerId) query = query.where('customer_id', '=', customerId);
    if (q) {
      const ids = normalizePlate(q);
      const text = containsPattern(q);
      query = query.where((eb) =>
        eb.or([
          ...(ids ? [eb('plate', 'like', containsPattern(ids)), eb('vin', 'like', containsPattern(ids))] : []),
          eb('make', 'ilike', text),
          eb('model', 'ilike', text),
        ]),
      );
    }
    if (cursor) {
      const [plate] = decodeCursor(cursor, z.tuple([z.string()]));
      query = query.where('plate', '>', plate);
    }
    return toPage(await query.execute(), limit, (r) => [r.plate], toDto);
  }

  /** The vehicle with its owner's contact details. */
  async get(id: string) {
    const row = await this.tenantDb.trx.selectFrom('vehicles').select(COLUMNS).where('id', '=', id).executeTakeFirst();
    if (!row) throw new NotFoundException();
    const customer = await this.tenantDb.trx
      .selectFrom('customers')
      .select(['id', 'name', 'phone', 'email'])
      .where('id', '=', row.customer_id)
      .executeTakeFirstOrThrow();
    return { ...toDto(row), customer };
  }

  /** Work orders for this vehicle, newest first. */
  async history(id: string) {
    const exists = await this.tenantDb.trx.selectFrom('vehicles').select('id').where('id', '=', id).executeTakeFirst();
    if (!exists) throw new NotFoundException();
    const rows = await this.tenantDb.trx
      .selectFrom('work_orders')
      .select(['id', 'number', 'status', 'complaint', 'diagnosis', 'mileage_in_km', 'opened_at', 'completed_at'])
      .where('vehicle_id', '=', id)
      .orderBy('opened_at', 'desc')
      .execute();
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      status: r.status,
      complaint: r.complaint,
      diagnosis: r.diagnosis,
      mileageInKm: r.mileage_in_km,
      openedAt: r.opened_at,
      completedAt: r.completed_at,
    }));
  }

  /** A customerId from another shop fails the composite foreign key: 422 REFERENCE_NOT_FOUND. */
  async create(input: CreateVehicleInput) {
    const row = await this.tenantDb.trx
      .insertInto('vehicles')
      // Required columns restated so the compiler sees them as defined.
      .values({
        shop_id: this.tenantDb.tenant.shopId,
        ...toColumns(input),
        customer_id: input.customerId,
        plate: input.plate,
        make: input.make,
        model: input.model,
      })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    return toDto(row);
  }

  async update(id: string, input: UpdateVehicleInput) {
    const row = await this.tenantDb.trx
      .updateTable('vehicles')
      .set(toColumns(input))
      .where('id', '=', id)
      .returning(COLUMNS)
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
    return toDto(row);
  }

  /** Fails with 409 IN_USE once the vehicle has work orders or appointments. */
  async remove(id: string) {
    const row = await this.tenantDb.trx.deleteFrom('vehicles').where('id', '=', id).returning('id').executeTakeFirst();
    if (!row) throw new NotFoundException();
  }
}

function toColumns(input: Partial<CreateVehicleInput>) {
  return {
    customer_id: input.customerId,
    plate: input.plate,
    vin: input.vin,
    make: input.make,
    model: input.model,
    year: input.year,
    engine: input.engine,
    mileage_km: input.mileageKm,
  };
}

function toDto(row: VehicleRow) {
  return {
    id: row.id,
    customerId: row.customer_id,
    plate: row.plate,
    vin: row.vin,
    make: row.make,
    model: row.model,
    year: row.year,
    engine: row.engine,
    mileageKm: row.mileage_km,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
