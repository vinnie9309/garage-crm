import { Injectable, NotFoundException } from '@nestjs/common';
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

  /** A manual correction, e.g. after counting the shelf. The count may go below zero. */
  async adjust(partId: string, qtyDelta: number) {
    const part = await this.tenantDb.trx
      .updateTable('parts')
      .set((eb) => ({ qty_on_hand: eb('qty_on_hand', '+', qtyDelta) }))
      .where('id', '=', partId)
      .returning(['id', 'qty_on_hand'])
      .executeTakeFirst();
    if (!part) throw new NotFoundException();
    await this.record([{ part_id: partId, qty_delta: qtyDelta, reason: 'adjustment' }]);
    return { qtyOnHand: part.qty_on_hand };
  }

  /** Whether the caller's shop keeps stock. Most don't: they buy parts for each job. */
  async keepsStock() {
    const shop = await this.tenantDb.trx.selectFrom('shops').select('keeps_stock').executeTakeFirstOrThrow();
    return shop.keeps_stock;
  }

  /**
   * Takes a finished work order's catalogue parts out of stock, if the shop keeps
   * stock. A short count never holds up the repair: it goes below zero and shows on
   * the parts page. The parts rows are locked in id order, so two orders finishing
   * at once queue instead of deadlocking.
   */
  async consumeForWorkOrder(workOrderId: string) {
    if (!(await this.keepsStock())) return;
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
      UPDATE parts SET qty_on_hand = parts.qty_on_hand - pl.qty
      FROM part_lines pl
      WHERE pl.part_id = parts.id AND pl.work_order_id = ${workOrderId}
    `.execute(this.tenantDb.trx);
    await this.record(lines.map((l) => ({ part_id: l.id, qty_delta: -l.qty, reason: 'work_order' as const, work_order_id: workOrderId })));
  }

  /**
   * Puts back what finishing this work order took out of stock (per its movements, so
   * nothing is returned that was never taken, e.g. when the shop kept no stock then).
   */
  async returnForWorkOrder(workOrderId: string) {
    const taken = await this.tenantDb.trx
      .selectFrom('stock_movements')
      .select(['part_id', sql<number>`-SUM(qty_delta)::int`.as('qty')])
      .where('work_order_id', '=', workOrderId)
      .where('reason', '=', 'work_order')
      .groupBy('part_id')
      .having(sql`SUM(qty_delta)`, '<', 0)
      .orderBy('part_id')
      .execute();
    for (const { part_id, qty } of taken) {
      await this.tenantDb.trx.updateTable('parts').set((eb) => ({ qty_on_hand: eb('qty_on_hand', '+', qty) })).where('id', '=', part_id).execute();
    }
    if (taken.length > 0) {
      await this.record(taken.map((t) => ({ part_id: t.part_id, qty_delta: t.qty, reason: 'work_order' as const, work_order_id: workOrderId })));
    }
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
