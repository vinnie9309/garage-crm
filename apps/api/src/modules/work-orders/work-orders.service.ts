import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { type Selectable, sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { decodeCursor, toPage } from '../../common/pagination';
import { TenantDb } from '../../db/tenant-db';
import type { DB, WorkOrders } from '../../db/types';
import type { AuthUser } from '../auth/auth-user';
import { laborNetCents, partNetCents, totals, vatCents } from '../invoices/invoice-math';
import { StockService } from '../parts/stock.service';
import { allowedActions, isEditable, refusal, STATUS_AFTER } from './work-order-status';
import {
  type ActionInput,
  type CreateWorkOrderInput,
  type ListWorkOrdersInput,
  MECHANIC_FIELDS,
  type UpdateWorkOrderInput,
} from './work-orders.schemas';

const COLUMNS = [
  'id', 'number', 'status', 'vehicle_id', 'complaint', 'diagnosis', 'mileage_in_km', 'advisor_id',
  'opened_at', 'completed_at', 'approved_total_cents', 'waiting', 'waiting_reason', 'version', 'created_at', 'updated_at',
] as const;
type WorkOrderRow = Pick<Selectable<WorkOrders>, (typeof COLUMNS)[number]>;

/**
 * Work orders of the caller's shop (RLS). Mechanics only see orders that have
 * a labour line assigned to them; to them, every other order does not exist.
 */
@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly stock: StockService,
  ) {}

  /** Newest first (by number). */
  async list({ status, mechanicId, vehicleId, limit, cursor }: ListWorkOrdersInput, user: AuthUser) {
    let query = this.tenantDb.trx
      .selectFrom('work_orders as wo')
      .innerJoin('vehicles as v', 'v.id', 'wo.vehicle_id')
      .select(COLUMNS.map((c) => `wo.${c}` as const))
      .select(['v.plate', 'v.make', 'v.model'])
      .orderBy('wo.number', 'desc')
      .limit(limit + 1);
    if (status) query = query.where('wo.status', '=', status);
    if (vehicleId) query = query.where('wo.vehicle_id', '=', vehicleId);
    if (mechanicId) query = query.where('wo.id', 'in', this.assignedTo(mechanicId));
    if (user.role === 'mechanic') query = query.where('wo.id', 'in', this.assignedTo(user.userId));
    if (cursor) {
      const [number] = decodeCursor(cursor, z.tuple([z.number().int()]));
      query = query.where('wo.number', '<', number);
    }
    return toPage(await query.execute(), limit, (r) => [r.number], (r) => ({
      ...toDto(r, user),
      vehicle: { id: r.vehicle_id, plate: r.plate, make: r.make, model: r.model },
    }));
  }

  /** The order with its vehicle and all of its lines. */
  async get(id: string, user: AuthUser) {
    let query = this.tenantDb.trx.selectFrom('work_orders').select(COLUMNS).where('id', '=', id);
    if (user.role === 'mechanic') query = query.where('id', 'in', this.assignedTo(user.userId));
    const row = await query.executeTakeFirst();
    if (!row) throw new NotFoundException();

    const trx = this.tenantDb.trx;
    const [vehicle, shop, laborLines, partLines] = await Promise.all([
      trx
        .selectFrom('vehicles as v')
        .innerJoin('customers as c', 'c.id', 'v.customer_id')
        .select(['v.id', 'v.plate', 'v.make', 'v.model', 'v.customer_id', 'c.name as customer_name', 'c.phone as customer_phone'])
        .where('v.id', '=', row.vehicle_id)
        .executeTakeFirstOrThrow(),
      trx.selectFrom('shops').select(['name', 'vat_number']).executeTakeFirstOrThrow(),
      trx
        .selectFrom('labor_lines')
        .select(['id', 'mechanic_id', 'description', 'hours_x100', 'rate_cents', 'vat_bp'])
        .where('work_order_id', '=', id)
        .orderBy('created_at')
        .orderBy('id')
        .execute(),
      partLinesQuery(trx).where('pl.work_order_id', '=', id).orderBy('pl.created_at').orderBy('pl.id').execute(),
    ]);
    return {
      ...toDto(row, user),
      vehicle: { id: vehicle.id, plate: vehicle.plate, make: vehicle.make, model: vehicle.model, customerId: vehicle.customer_id },
      // For the printed offer.
      customer: { name: vehicle.customer_name, phone: vehicle.customer_phone },
      shop: { name: shop.name, vatNumber: shop.vat_number },
      laborLines: laborLines.map(toLaborLineDto),
      partLines: partLines.map(toPartLineDto),
    };
  }

  /** Opens a draft order. Numbers are per shop, 1, 2, 3, … */
  async create(input: CreateWorkOrderInput, user: AuthUser) {
    const { shopId } = this.tenantDb.tenant;
    const trx = this.tenantDb.trx;
    // Serialise number assignment per shop until this transaction ends, so two
    // orders opened at once can't both take MAX + 1.
    await sql`SELECT pg_advisory_xact_lock(hashtext('work_orders.number'), hashtext(${shopId}))`.execute(trx);
    const { next } = await trx
      .selectFrom('work_orders')
      .select(sql<number>`COALESCE(MAX(number), 0) + 1`.as('next'))
      .executeTakeFirstOrThrow();
    const row = await trx
      .insertInto('work_orders')
      .values({
        shop_id: shopId,
        number: next,
        vehicle_id: input.vehicleId,
        complaint: input.complaint,
        mileage_in_km: input.mileageInKm,
        advisor_id: user.userId,
      })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    return toDto(row, user);
  }

  async update(id: string, input: UpdateWorkOrderInput, user: AuthUser) {
    if (user.role === 'mechanic') {
      const denied = Object.keys(input).filter((k) => !MECHANIC_FIELDS.includes(k));
      if (denied.length > 0) throw new ForbiddenException(`Mechanics cannot change: ${denied.join(', ')}`);
    }
    const current = await this.lock(id, user, input.version);
    if (!isEditable(current.status)) throw notEditable(current.status);

    const row = await this.tenantDb.trx
      .updateTable('work_orders')
      .set((eb) => ({
        complaint: input.complaint,
        diagnosis: input.diagnosis,
        mileage_in_km: input.mileageInKm,
        version: eb('version', '+', 1),
      }))
      .where('id', '=', id)
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    return toDto(row, user);
  }

  /**
   * Takes one of the actions the order's reader may take (see work-order-status.ts).
   * Finishing takes the parts out of stock and reopening puts them back, to be taken
   * again when it's done. Approving remembers the total; going back to an offer forgets it.
   */
  async act(id: string, { action, version, reason }: ActionInput, user: AuthUser) {
    const current = await this.lock(id, user, version);
    const refused = refusal(current, user.role, action);
    if (refused === 'state') {
      const state = current.waiting ? 'waiting' : current.status;
      throw new ConflictException({ code: 'INVALID_TRANSITION', message: `Cannot ${action} a work order that is ${state}` });
    }
    if (refused === 'role') throw new ForbiddenException(`Mechanics cannot ${action} a work order`);

    if (action === 'finish') await this.stock.consumeForWorkOrder(id);
    if (action === 'reopen') await this.stock.returnForWorkOrder(id);
    // Remember what the customer agreed to, so later changes to the total stand out.
    const approvedTotal = action === 'approve' ? await this.totalCents(id) : undefined;

    const row = await this.tenantDb.trx
      .updateTable('work_orders')
      .set((eb) => ({
        status: STATUS_AFTER[action],
        version: eb('version', '+', 1),
        waiting: action === 'pause',
        waiting_reason: action === 'pause' ? reason || null : null,
        ...(action === 'finish' && { completed_at: sql<Date>`now()` }),
        ...(action === 'reopen' && { completed_at: null }),
        ...(approvedTotal !== undefined && { approved_total_cents: approvedTotal }),
        ...(action === 'backToOffer' && { approved_total_cents: null }),
      }))
      .where('id', '=', id)
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    return toDto(row, user);
  }

  /**
   * Locks the order row until the request's transaction ends, so changes to
   * it (and to its lines) happen one at a time. 404 if the caller can't see
   * it; 409 VERSION_CONFLICT if `version` is given and someone else has
   * changed the order since the caller read it.
   */
  async lock(id: string, user: AuthUser, version?: number) {
    let query = this.tenantDb.trx.selectFrom('work_orders').select(['id', 'status', 'waiting', 'version']).where('id', '=', id).forUpdate();
    if (user.role === 'mechanic') query = query.where('id', 'in', this.assignedTo(user.userId));
    const row = await query.executeTakeFirst();
    if (!row) throw new NotFoundException();
    if (version !== undefined && row.version !== version) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: 'This work order was changed by someone else. Reload it and try again.',
        details: { currentVersion: row.version },
      });
    }
    return row;
  }

  /** The order's total with VAT, rounded per line exactly as its invoice will be. */
  private async totalCents(id: string) {
    const trx = this.tenantDb.trx;
    const [labor, parts] = await Promise.all([
      trx.selectFrom('labor_lines').select(['hours_x100', 'rate_cents', 'vat_bp']).where('work_order_id', '=', id).execute(),
      trx.selectFrom('part_lines').select(['qty', 'unit_price_cents', 'vat_bp']).where('work_order_id', '=', id).execute(),
    ]);
    const nets = [
      ...labor.map((l) => ({ net: laborNetCents(l.hours_x100, l.rate_cents), vatBp: l.vat_bp })),
      ...parts.map((l) => ({ net: partNetCents(l.qty, l.unit_price_cents), vatBp: l.vat_bp })),
    ];
    return totals(nets.map((l) => ({ netCents: l.net, vatCents: vatCents(l.net, l.vatBp) }))).totalCents;
  }

  /** Ids of orders with a labour line for this mechanic. */
  private assignedTo(mechanicId: string) {
    return this.tenantDb.trx.selectFrom('labor_lines').select('work_order_id').where('mechanic_id', '=', mechanicId);
  }
}

export function notEditable(status: string) {
  return new ConflictException({ code: 'WORK_ORDER_CLOSED', message: `A work order that is ${status} can no longer be changed` });
}

export function toLaborLineDto(l: {
  id: string;
  mechanic_id: string | null;
  description: string;
  hours_x100: number;
  rate_cents: number;
  vat_bp: number;
}) {
  return {
    id: l.id,
    mechanicId: l.mechanic_id,
    description: l.description,
    hours: l.hours_x100 / 100,
    rateCents: l.rate_cents,
    vatBp: l.vat_bp,
  };
}

/** The order as its reader sees it, with the actions they may take and whether its lines can still change. */
function toDto(row: WorkOrderRow, user: AuthUser) {
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    vehicleId: row.vehicle_id,
    complaint: row.complaint,
    diagnosis: row.diagnosis,
    mileageInKm: row.mileage_in_km,
    advisorId: row.advisor_id,
    openedAt: row.opened_at,
    completedAt: row.completed_at,
    approvedTotalCents: row.approved_total_cents,
    waiting: row.waiting,
    waitingReason: row.waiting_reason,
    actions: allowedActions(row, user.role),
    editable: isEditable(row.status),
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Part lines with their name and number, whether typed in or from the catalogue, and their supplier. */
export function partLinesQuery(trx: Transaction<DB>) {
  return trx
    .selectFrom('part_lines as pl')
    .leftJoin('parts as p', 'p.id', 'pl.part_id')
    .leftJoin('suppliers as s', 's.id', 'pl.supplier_id')
    .select((eb) => [
      'pl.id', 'pl.part_id', 'pl.qty', 'pl.unit_price_cents', 'pl.vat_bp', 'pl.order_status', 's.name as supplier_name',
      eb.fn.coalesce('p.name', 'pl.name').$notNull().as('name'),
      eb.fn.coalesce('p.sku', 'pl.sku').as('sku'),
      sql<string | null>`pl.expected_on::text`.as('expected_on'),
    ]);
}

export function toPartLineDto(l: Awaited<ReturnType<ReturnType<typeof partLinesQuery>['executeTakeFirstOrThrow']>>) {
  return {
    id: l.id,
    partId: l.part_id,
    sku: l.sku,
    name: l.name,
    qty: l.qty,
    unitPriceCents: l.unit_price_cents,
    vatBp: l.vat_bp,
    orderStatus: l.order_status,
    supplierName: l.supplier_name,
    expectedOn: l.expected_on,
  };
}
