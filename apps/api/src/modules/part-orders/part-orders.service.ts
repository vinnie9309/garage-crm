import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantDb } from '../../db/tenant-db';
import { supplierIdNamed } from '../parts/suppliers';
import { partLinesQuery, toPartLineDto } from '../work-orders/work-orders.service';
import type { CreateShopOrderInput } from './part-orders.schemas';

/** Work orders whose parts can still be ordered: approved by the customer and not finished. */
const IN_REPAIR = ['approved', 'in_progress', 'waiting'] as const;

@Injectable()
export class PartOrdersService {
  constructor(private readonly tenantDb: TenantDb) {}

  /**
   * Every part with this status: those for the cars in repair, and (once
   * ordered) the shop's own orders. Soonest expected first, late ones on top,
   * then those with no date. Unpaged: a shop has a few dozen at most.
   */
  async list(status: 'needed' | 'ordered') {
    const forCars = await partLinesQuery(this.tenantDb.trx)
      .innerJoin('work_orders as wo', 'wo.id', 'pl.work_order_id')
      .innerJoin('vehicles as v', 'v.id', 'wo.vehicle_id')
      .select(['wo.id as work_order_id', 'wo.number as work_order_number', 'v.plate', 'v.make', 'v.model'])
      .where('pl.order_status', '=', status)
      .where('wo.status', 'in', IN_REPAIR)
      .orderBy('wo.number')
      .orderBy('pl.id')
      .limit(500)
      .execute();
    const forShop = status === 'ordered' ? await this.shopOrders().where('o.status', '=', 'ordered').orderBy('o.created_at').limit(500).execute() : [];

    const items = [
      ...forCars.map((r) => ({
        ...toPartLineDto(r),
        workOrder: { id: r.work_order_id, number: r.work_order_number },
        vehicle: { plate: r.plate, make: r.make, model: r.model },
      })),
      ...forShop.map(toShopOrderDto),
    ];
    // YYYY-MM-DD sorts as text; no date goes last.
    return items.sort((a, b) => (a.expectedOn ?? '9999').localeCompare(b.expectedOn ?? '9999'));
  }

  /** Records a part ordered for the shop itself. */
  async createShopOrder(input: CreateShopOrderInput) {
    const { id } = await this.tenantDb.trx
      .insertInto('shop_part_orders')
      .values({
        shop_id: this.tenantDb.tenant.shopId,
        name: input.name,
        sku: input.sku ?? null,
        qty: input.qty,
        supplier_id: input.supplierName ? await supplierIdNamed(this.tenantDb, input.supplierName) : null,
        expected_on: input.expectedOn ?? null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return this.shopOrder(id);
  }

  /** The part has arrived. */
  async receiveShopOrder(id: string) {
    const row = await this.tenantDb.trx
      .updateTable('shop_part_orders')
      .set({ status: 'received' })
      .where('id', '=', id)
      .where('status', '=', 'ordered')
      .returning('id')
      .executeTakeFirst();
    if (!row) throw await this.missingOrReceived(id);
    return this.shopOrder(id);
  }

  /** Takes back an order made by mistake; one that has arrived stays on record. */
  async deleteShopOrder(id: string) {
    const row = await this.tenantDb.trx
      .deleteFrom('shop_part_orders')
      .where('id', '=', id)
      .where('status', '=', 'ordered')
      .returning('id')
      .executeTakeFirst();
    if (!row) throw await this.missingOrReceived(id);
  }

  async suppliers() {
    return this.tenantDb.trx.selectFrom('suppliers').select(['id', 'name']).orderBy('name').execute();
  }

  private shopOrders() {
    return this.tenantDb.trx
      .selectFrom('shop_part_orders as o')
      .leftJoin('suppliers as s', 's.id', 'o.supplier_id')
      .select(['o.id', 'o.name', 'o.sku', 'o.qty', 'o.status', 's.name as supplier_name', sql<string | null>`o.expected_on::text`.as('expected_on')]);
  }

  private async shopOrder(id: string) {
    return toShopOrderDto(await this.shopOrders().where('o.id', '=', id).executeTakeFirstOrThrow());
  }

  private async missingOrReceived(id: string) {
    const exists = await this.tenantDb.trx.selectFrom('shop_part_orders').select('id').where('id', '=', id).executeTakeFirst();
    return exists ? new ConflictException({ code: 'PART_RECEIVED', message: 'This part has already arrived' }) : new NotFoundException();
  }
}

/** Shaped like a part line, with no car, work order or price. */
function toShopOrderDto(r: { id: string; name: string; sku: string | null; qty: number; status: 'needed' | 'ordered' | 'received'; supplier_name: string | null; expected_on: string | null }) {
  return {
    id: r.id,
    partId: null,
    sku: r.sku,
    name: r.name,
    qty: r.qty,
    orderStatus: r.status,
    supplierName: r.supplier_name,
    expectedOn: r.expected_on,
    workOrder: null,
    vehicle: null,
  };
}
