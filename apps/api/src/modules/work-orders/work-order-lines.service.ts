import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantDb } from '../../db/tenant-db';
import type { AuthUser } from '../auth/auth-user';
import { StockService } from '../parts/stock.service';
import { supplierIdNamed } from '../parts/suppliers';
import { isEditable } from './work-order-status';
import type {
  CreateLaborLineInput,
  CreatePartLineInput,
  UpdateLaborLineInput,
  UpdatePartLineInput,
} from './work-orders.schemas';
import { notEditable, partLinesQuery, toLaborLineDto, toPartLineDto, WorkOrdersService } from './work-orders.service';

const LABOR_COLUMNS = ['id', 'mechanic_id', 'description', 'hours_x100', 'rate_cents', 'vat_bp'] as const;

/**
 * Labour and part lines. Every change first locks the order and checks it is
 * still open, so a line can't slip in while the order is being completed (it
 * would be billed without its stock being taken).
 */
@Injectable()
export class WorkOrderLinesService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly workOrders: WorkOrdersService,
    private readonly stock: StockService,
  ) {}

  async addLabor(workOrderId: string, input: CreateLaborLineInput, user: AuthUser) {
    await this.lockOpen(workOrderId, user);
    const row = await this.tenantDb.trx
      .insertInto('labor_lines')
      .values({
        shop_id: this.tenantDb.tenant.shopId,
        work_order_id: workOrderId,
        mechanic_id: input.mechanicId,
        description: input.description,
        hours_x100: Math.round(input.hours * 100),
        rate_cents: input.rateCents,
        vat_bp: input.vatBp,
      })
      .returning(LABOR_COLUMNS)
      .executeTakeFirstOrThrow();
    return toLaborLineDto(row);
  }

  async updateLabor(workOrderId: string, lineId: string, input: UpdateLaborLineInput, user: AuthUser) {
    await this.lockOpen(workOrderId, user);
    const row = await this.tenantDb.trx
      .updateTable('labor_lines')
      .set({
        mechanic_id: input.mechanicId,
        description: input.description,
        hours_x100: input.hours === undefined ? undefined : Math.round(input.hours * 100),
        rate_cents: input.rateCents,
        vat_bp: input.vatBp,
      })
      .where('id', '=', lineId)
      .where('work_order_id', '=', workOrderId)
      .returning(LABOR_COLUMNS)
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
    return toLaborLineDto(row);
  }

  async removeLabor(workOrderId: string, lineId: string, user: AuthUser) {
    await this.lockOpen(workOrderId, user);
    const row = await this.tenantDb.trx
      .deleteFrom('labor_lines')
      .where('id', '=', lineId)
      .where('work_order_id', '=', workOrderId)
      .returning('id')
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
  }

  /**
   * A catalogue part copies its current price; the same part again adds to the
   * existing line's qty. Where the shop keeps stock, it counts as received when the
   * stock covers it. Otherwise, and for a typed-in part, it starts as needing ordering.
   */
  async addPart(workOrderId: string, input: CreatePartLineInput, user: AuthUser) {
    await this.lockOpen(workOrderId, user);
    const base = {
      shop_id: this.tenantDb.tenant.shopId,
      work_order_id: workOrderId,
      qty: input.qty,
      vat_bp: input.vatBp,
      supplier_id: input.supplierName ? await supplierIdNamed(this.tenantDb, input.supplierName) : null,
      expected_on: input.expectedOn ?? null,
    };

    if (!('partId' in input)) {
      const { id } = await this.tenantDb.trx
        .insertInto('part_lines')
        .values({ ...base, name: input.name, sku: input.sku ?? null, unit_price_cents: input.unitPriceCents, order_status: input.orderStatus ?? 'needed' })
        .returning('id')
        .executeTakeFirstOrThrow();
      return this.partLine(id);
    }

    const part = await this.tenantDb.trx
      .selectFrom('parts')
      .select(['price_cents', 'qty_on_hand'])
      .where('id', '=', input.partId)
      .executeTakeFirst();
    if (!part) throw new UnprocessableEntityException({ code: 'REFERENCE_NOT_FOUND', message: 'Part not found' });

    const { id } = await this.tenantDb.trx
      .insertInto('part_lines')
      .values({
        ...base,
        part_id: input.partId,
        unit_price_cents: part.price_cents,
        order_status: input.orderStatus ?? ((await this.stock.keepsStock()) && part.qty_on_hand >= input.qty ? 'received' : 'needed'),
      })
      .onConflict((oc) =>
        oc.columns(['work_order_id', 'part_id']).doUpdateSet((eb) => ({ qty: eb('part_lines.qty', '+', eb.ref('excluded.qty')) })),
      )
      .returning('id')
      .executeTakeFirstOrThrow();
    return this.partLine(id);
  }

  /**
   * Changes the line's amounts or where the part is on its way. Where the shop keeps
   * stock, receiving a catalogue part books it into stock, so finishing the repair can
   * take it out again; a received part therefore stays received.
   */
  async updatePart(workOrderId: string, lineId: string, input: UpdatePartLineInput, user: AuthUser) {
    await this.lockOpen(workOrderId, user);
    const current = await this.tenantDb.trx
      .selectFrom('part_lines')
      .select(['order_status'])
      .where('id', '=', lineId)
      .where('work_order_id', '=', workOrderId)
      .executeTakeFirst();
    if (!current) throw new NotFoundException();
    if (current.order_status === 'received' && input.orderStatus && input.orderStatus !== 'received') {
      throw new ConflictException({ code: 'PART_RECEIVED', message: 'This part has already arrived' });
    }

    const supplierId = input.supplierName ? await supplierIdNamed(this.tenantDb, input.supplierName) : input.supplierName;
    const row = await this.tenantDb.trx
      .updateTable('part_lines')
      .set({
        qty: input.qty,
        unit_price_cents: input.unitPriceCents,
        vat_bp: input.vatBp,
        order_status: input.orderStatus,
        supplier_id: supplierId,
        expected_on: input.expectedOn,
      })
      .where('id', '=', lineId)
      .returning(['id', 'part_id', 'qty', 'order_status'])
      .executeTakeFirstOrThrow();

    if (row.part_id && current.order_status !== 'received' && row.order_status === 'received' && (await this.stock.keepsStock())) {
      await this.stock.receive(row.part_id, row.qty);
    }
    return this.partLine(row.id);
  }

  private async partLine(id: string) {
    return toPartLineDto(await partLinesQuery(this.tenantDb.trx).where('pl.id', '=', id).executeTakeFirstOrThrow());
  }

  async removePart(workOrderId: string, lineId: string, user: AuthUser) {
    await this.lockOpen(workOrderId, user);
    const row = await this.tenantDb.trx
      .deleteFrom('part_lines')
      .where('id', '=', lineId)
      .where('work_order_id', '=', workOrderId)
      .returning('id')
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
  }

  private async lockOpen(workOrderId: string, user: AuthUser) {
    const order = await this.workOrders.lock(workOrderId, user);
    if (!isEditable(order.status)) throw notEditable(order.status);
  }
}

