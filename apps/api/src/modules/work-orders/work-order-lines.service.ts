import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TenantDb } from '../../db/tenant-db';
import type { AuthUser } from '../auth/auth-user';
import { isEditable } from './work-order-status';
import type {
  CreateLaborLineInput,
  CreatePartLineInput,
  UpdateLaborLineInput,
  UpdatePartLineInput,
} from './work-orders.schemas';
import { notEditable, toLaborLineDto, WorkOrdersService } from './work-orders.service';

const LABOR_COLUMNS = ['id', 'mechanic_id', 'description', 'hours_x100', 'rate_cents', 'vat_bp'] as const;
const PART_COLUMNS = ['id', 'part_id', 'qty', 'unit_price_cents', 'vat_bp'] as const;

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

  /** Copies the part's current price onto the line. The same part again adds to the existing line's qty. */
  async addPart(workOrderId: string, input: CreatePartLineInput, user: AuthUser) {
    await this.lockOpen(workOrderId, user);
    const part = await this.tenantDb.trx
      .selectFrom('parts')
      .select('price_cents')
      .where('id', '=', input.partId)
      .executeTakeFirst();
    if (!part) throw new UnprocessableEntityException({ code: 'REFERENCE_NOT_FOUND', message: 'Part not found' });

    const row = await this.tenantDb.trx
      .insertInto('part_lines')
      .values({
        shop_id: this.tenantDb.tenant.shopId,
        work_order_id: workOrderId,
        part_id: input.partId,
        qty: input.qty,
        unit_price_cents: part.price_cents,
        vat_bp: input.vatBp,
      })
      .onConflict((oc) =>
        oc.columns(['work_order_id', 'part_id']).doUpdateSet((eb) => ({ qty: eb('part_lines.qty', '+', eb.ref('excluded.qty')) })),
      )
      .returning(PART_COLUMNS)
      .executeTakeFirstOrThrow();
    return toPartLineDto(row);
  }

  async updatePart(workOrderId: string, lineId: string, input: UpdatePartLineInput, user: AuthUser) {
    await this.lockOpen(workOrderId, user);
    const row = await this.tenantDb.trx
      .updateTable('part_lines')
      .set({ qty: input.qty, unit_price_cents: input.unitPriceCents, vat_bp: input.vatBp })
      .where('id', '=', lineId)
      .where('work_order_id', '=', workOrderId)
      .returning(PART_COLUMNS)
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
    return toPartLineDto(row);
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

function toPartLineDto(l: { id: string; part_id: string; qty: number; unit_price_cents: number; vat_bp: number }) {
  return { id: l.id, partId: l.part_id, qty: l.qty, unitPriceCents: l.unit_price_cents, vatBp: l.vat_bp };
}
