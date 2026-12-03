import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { TenantDb } from '../../db/tenant-db';

/**
 * The only code that changes stock. Every change updates parts.qty_on_hand and
 * appends a stock_movements row in the same transaction, so qty_on_hand always
 * equals the sum of the part's movements.
 */
@Injectable()
export class StockService {
  constructor(private readonly tenantDb: TenantDb) {}

  async receive(partId: string, qty: number, costCents?: number) {
    const part = await this.tenantDb.trx
      .updateTable('parts')
      .set((eb) => ({ qty_on_hand: eb('qty_on_hand', '+', qty), ...(costCents !== undefined && { cost_cents: costCents }) }))
      .where('id', '=', partId)
      .returning(['id', 'qty_on_hand'])
      .executeTakeFirst();
    if (!part) throw new NotFoundException();
    await this.record([{ part_id: partId, qty_delta: qty, reason: 'purchase' }]);
    return { qtyOnHand: part.qty_on_hand };
  }

  async adjust(partId: string, qtyDelta: number) {
    const part = await this.tenantDb.trx
      .updateTable('parts')
      .set((eb) => ({ qty_on_hand: eb('qty_on_hand', '+', qtyDelta) }))
      .where('id', '=', partId)
      .where((eb) => eb(eb('qty_on_hand', '+', qtyDelta), '>=', 0))
      .returning(['id', 'qty_on_hand'])
      .executeTakeFirst();
    if (!part) {
      const exists = await this.tenantDb.trx.selectFrom('parts').select('id').where('id', '=', partId).executeTakeFirst();
      if (!exists) throw new NotFoundException();
      throw new ConflictException({ code: 'INSUFFICIENT_STOCK', message: 'Not enough stock to remove that many' });
    }
    await this.record([{ part_id: partId, qty_delta: qtyDelta, reason: 'adjustment' }]);
    return { qtyOnHand: part.qty_on_hand };
  }

  /**
   * Takes a work order's parts out of stock, all or nothing.
   *
   * The parts rows are locked in id order, so two orders completing at once
   * queue on the same rows instead of deadlocking, and the second one sees the
   * stock the first left behind. Any shortfall fails the whole completion.
   */
  async consumeForWorkOrder(workOrderId: string) {
    const lines = await this.tenantDb.trx
      .selectFrom('part_lines')
      .innerJoin('parts', 'parts.id', 'part_lines.part_id')
      .select(['parts.id', 'parts.sku', 'parts.name', 'parts.qty_on_hand', 'part_lines.qty'])
      .where('part_lines.work_order_id', '=', workOrderId)
      .orderBy('parts.id')
      .forUpdate('parts')
      .execute();

    const short = lines.filter((l) => l.qty_on_hand < l.qty);
    if (short.length > 0) {
      throw new ConflictException({
        code: 'INSUFFICIENT_STOCK',
        message: 'Not enough stock to complete this work order',
        details: short.map((l) => ({ partId: l.id, sku: l.sku, name: l.name, needed: l.qty, available: l.qty_on_hand })),
      });
    }
    if (lines.length === 0) return;

    await sql`
      UPDATE parts SET qty_on_hand = parts.qty_on_hand - pl.qty
      FROM part_lines pl
      WHERE pl.part_id = parts.id AND pl.work_order_id = ${workOrderId}
    `.execute(this.tenantDb.trx);
    await this.record(lines.map((l) => ({ part_id: l.id, qty_delta: -l.qty, reason: 'work_order' as const, work_order_id: workOrderId })));
  }

  /** Puts a reopened work order's parts back into stock: the reverse of consumeForWorkOrder. */
  async returnForWorkOrder(workOrderId: string) {
    const lines = await this.tenantDb.trx
      .selectFrom('part_lines')
      .innerJoin('parts', 'parts.id', 'part_lines.part_id')
      .select(['parts.id', 'part_lines.qty'])
      .where('part_lines.work_order_id', '=', workOrderId)
      .orderBy('parts.id')
      .forUpdate('parts')
      .execute();
    if (lines.length === 0) return;

    await sql`
      UPDATE parts SET qty_on_hand = parts.qty_on_hand + pl.qty
      FROM part_lines pl
      WHERE pl.part_id = parts.id AND pl.work_order_id = ${workOrderId}
    `.execute(this.tenantDb.trx);
    await this.record(lines.map((l) => ({ part_id: l.id, qty_delta: l.qty, reason: 'work_order' as const, work_order_id: workOrderId })));
  }

  private async record(
    movements: { part_id: string; qty_delta: number; reason: 'purchase' | 'adjustment' | 'work_order'; work_order_id?: string }[],
  ) {
    const { shopId, userId } = this.tenantDb.tenant;
    await this.tenantDb.trx
      .insertInto('stock_movements')
      .values(movements.map((m) => ({ ...m, shop_id: shopId, user_id: userId })))
      .execute();
  }
}
