import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { type RawBuilder, type Selectable, sql } from 'kysely';
import { z } from 'zod';
import { sortedBy, toPage } from '../../common/pagination';
import { TenantDb } from '../../db/tenant-db';
import type { Invoices } from '../../db/types';
import type { AuthUser } from '../auth/auth-user';
import { partLinesQuery, WorkOrdersService } from '../work-orders/work-orders.service';
import { laborNetCents, partNetCents, totals, vatCents } from './invoice-math';
import type { CreatePaymentInput, INVOICE_SORTS, ListInvoicesInput } from './invoices.schemas';

const COLUMNS = [
  'id', 'number', 'status', 'work_order_id', 'issued_at', 'subtotal_cents', 'vat_cents', 'total_cents', 'created_at', 'updated_at',
] as const;
type InvoiceRow = Pick<Selectable<Invoices>, (typeof COLUMNS)[number]>;

/** Sum of an invoice's payments, as a correlated subquery column. */
const paidCents = sql<number>`(SELECT COALESCE(SUM(p.amount_cents), 0)::int FROM payments p WHERE p.invoice_id = invoices.id)`;

/** What each sortable column sorts by. */
const SORTS: Record<(typeof INVOICE_SORTS)[number], RawBuilder<unknown>> = {
  issued: sql`number`,
  total: sql`total_cents`,
  owed: sql`CASE WHEN status = 'void' THEN 0 ELSE total_cents - ${paidCents} END`, // as balanceCents shows it
};

/**
 * Invoices are never deleted or edited: a mistake is fixed by voiding the
 * invoice (its number stays used) and issuing a new one.
 */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly workOrders: WorkOrdersService,
  ) {}

  /**
   * Bills a finished work order. Numbers are 1, 2, 3, … per shop with no gaps:
   * the counter row is incremented inside this transaction, so concurrent
   * invoices queue on its row lock, and if anything fails afterwards the
   * rollback hands the number back.
   */
  async issue(workOrderId: string, user: AuthUser) {
    const order = await this.workOrders.lock(workOrderId, user);
    if (order.status !== 'done') {
      throw new ConflictException({
        code: 'INVALID_TRANSITION',
        message: `Only finished work orders can be invoiced; this one is ${order.status}`,
      });
    }
    const lines = await this.lines(workOrderId);
    if (lines.length === 0) {
      throw new ConflictException({ code: 'NOTHING_TO_INVOICE', message: 'This work order has no labour or part lines' });
    }
    const sum = totals(lines);

    const trx = this.tenantDb.trx;
    const { shopId } = this.tenantDb.tenant;
    const { last_number: number } = await trx
      .insertInto('invoice_counters')
      .values({ shop_id: shopId, last_number: 1 })
      .onConflict((oc) => oc.column('shop_id').doUpdateSet((eb) => ({ last_number: eb('invoice_counters.last_number', '+', 1) })))
      .returning('last_number')
      .executeTakeFirstOrThrow();

    const invoice = await trx
      .insertInto('invoices')
      .values({
        shop_id: shopId,
        work_order_id: workOrderId,
        number,
        subtotal_cents: sum.subtotalCents,
        vat_cents: sum.vatCents,
        total_cents: sum.totalCents,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .updateTable('work_orders')
      .set((eb) => ({ status: 'invoiced', version: eb('version', '+', 1) }))
      .where('id', '=', workOrderId)
      .execute();
    return this.get(invoice.id);
  }

  /** Newest first (by number) unless another sort is asked for. */
  async list({ status, workOrderId, sort, dir, limit, cursor }: ListInvoicesInput) {
    let query = this.tenantDb.trx
      .selectFrom('invoices')
      .select(COLUMNS)
      .select(paidCents.as('paid_cents'))
      .select(SORTS[sort].as('sort_key'))
      .limit(limit + 1);
    if (status) query = query.where('status', '=', status);
    if (workOrderId) query = query.where('work_order_id', '=', workOrderId);
    query = sortedBy(query, SORTS[sort], dir, cursor);
    return toPage(await query.execute(), limit, (r) => [r.sort_key, r.id], (r) => toDto(r, r.paid_cents));
  }

  /** Everything needed to print the invoice: seller, buyer, vehicle, lines, payments. */
  async get(id: string) {
    const trx = this.tenantDb.trx;
    const row = await trx.selectFrom('invoices').select(COLUMNS).select(paidCents.as('paid_cents')).where('id', '=', id).executeTakeFirst();
    if (!row) throw new NotFoundException();

    const [header, lines, payments] = await Promise.all([
      trx
        .selectFrom('work_orders as wo')
        .innerJoin('vehicles as v', 'v.id', 'wo.vehicle_id')
        .innerJoin('customers as c', 'c.id', 'v.customer_id')
        .innerJoin('shops as s', 's.id', 'wo.shop_id')
        .select([
          'wo.number as work_order_number', 'v.id as vehicle_id', 'v.plate', 'v.make', 'v.model', 'v.vin',
          'c.id as customer_id', 'c.name as customer_name', 'c.vat_number as customer_vat_number',
          's.name as shop_name', 's.vat_number as shop_vat_number',
        ])
        .where('wo.id', '=', row.work_order_id)
        .executeTakeFirstOrThrow(),
      this.lines(row.work_order_id),
      trx
        .selectFrom('payments')
        .select(['id', 'amount_cents', 'method', 'paid_at'])
        .where('invoice_id', '=', id)
        .orderBy('paid_at')
        .orderBy('id')
        .execute(),
    ]);
    return {
      ...toDto(row, row.paid_cents),
      seller: { name: header.shop_name, vatNumber: header.shop_vat_number },
      buyer: { id: header.customer_id, name: header.customer_name, vatNumber: header.customer_vat_number },
      vehicle: { id: header.vehicle_id, plate: header.plate, make: header.make, model: header.model, vin: header.vin },
      workOrderNumber: header.work_order_number,
      lines,
      payments: payments.map((p) => ({ id: p.id, amountCents: p.amount_cents, method: p.method, paidAt: p.paid_at })),
    };
  }

  /**
   * Records a payment. The invoice row is locked first so two payments can't
   * both pass the overpayment check; the one that covers the balance marks it paid.
   */
  async addPayment(invoiceId: string, input: CreatePaymentInput) {
    const trx = this.tenantDb.trx;
    const invoice = await this.lock(invoiceId, ['status', 'total_cents']);
    if (invoice.status !== 'issued') {
      throw new ConflictException({ code: 'INVOICE_CLOSED', message: `Cannot pay an invoice that is ${invoice.status}` });
    }
    const balance = invoice.total_cents - invoice.paid_cents;
    if (input.amountCents > balance) {
      throw new ConflictException({
        code: 'OVERPAYMENT',
        message: 'The payment is more than the amount still owed',
        details: { balanceCents: balance },
      });
    }

    await trx
      .insertInto('payments')
      .values({
        shop_id: this.tenantDb.tenant.shopId,
        invoice_id: invoiceId,
        amount_cents: input.amountCents,
        method: input.method,
        paid_at: input.paidAt,
      })
      .execute();
    if (input.amountCents === balance) {
      await trx.updateTable('invoices').set({ status: 'paid' }).where('id', '=', invoiceId).execute();
    }
    return this.get(invoiceId);
  }

  /**
   * Cancels an unpaid invoice. Its number stays used (numbering has no gaps,
   * and voided invoices are kept), and the work order goes back to `done` so
   * a corrected invoice can be issued.
   */
  async void(invoiceId: string) {
    const trx = this.tenantDb.trx;
    const invoice = await this.lock(invoiceId, ['status', 'work_order_id']);
    if (invoice.status === 'void') throw new ConflictException({ code: 'INVOICE_CLOSED', message: 'This invoice is already void' });
    if (invoice.paid_cents > 0) {
      throw new ConflictException({ code: 'HAS_PAYMENTS', message: 'An invoice with payments cannot be voided' });
    }

    await trx.updateTable('invoices').set({ status: 'void' }).where('id', '=', invoiceId).execute();
    await trx
      .updateTable('work_orders')
      .set((eb) => ({ status: 'done', version: eb('version', '+', 1) }))
      .where('id', '=', invoice.work_order_id)
      .execute();
    return this.get(invoiceId);
  }

  /**
   * Locks the invoice row, then reads its payments total. The total is read
   * after the lock is granted, so it includes any payment that was committed
   * while this request was waiting.
   */
  private async lock<C extends 'status' | 'total_cents' | 'work_order_id'>(id: string, columns: C[]) {
    const trx = this.tenantDb.trx;
    const invoice = await trx.selectFrom('invoices').select(columns).where('id', '=', id).forUpdate().executeTakeFirst();
    if (!invoice) throw new NotFoundException();
    const { paid } = await trx
      .selectFrom('payments')
      .select(sql<number>`COALESCE(SUM(amount_cents), 0)::int`.as('paid'))
      .where('invoice_id', '=', id)
      .executeTakeFirstOrThrow();
    return { ...invoice, paid_cents: paid };
  }

  /** The work order's lines with their amounts. Lines are frozen once the order is done, so these match the invoice. */
  private async lines(workOrderId: string) {
    const trx = this.tenantDb.trx;
    const [labor, parts] = await Promise.all([
      trx
        .selectFrom('labor_lines')
        .select(['description', 'hours_x100', 'rate_cents', 'vat_bp'])
        .where('work_order_id', '=', workOrderId)
        .orderBy('created_at')
        .orderBy('id')
        .execute(),
      partLinesQuery(trx).where('pl.work_order_id', '=', workOrderId).orderBy('pl.created_at').orderBy('pl.id').execute(),
    ]);
    const withVat = <T extends { netCents: number; vatBp: number }>(l: T) => ({ ...l, vatCents: vatCents(l.netCents, l.vatBp) });
    return [
      ...labor.map((l) =>
        withVat({
          kind: 'labor' as const,
          description: l.description,
          qty: l.hours_x100 / 100,
          unitPriceCents: l.rate_cents,
          netCents: laborNetCents(l.hours_x100, l.rate_cents),
          vatBp: l.vat_bp,
        }),
      ),
      ...parts.map((l) =>
        withVat({
          kind: 'part' as const,
          description: l.sku ? `${l.name} (${l.sku})` : l.name,
          qty: l.qty,
          unitPriceCents: l.unit_price_cents,
          netCents: partNetCents(l.qty, l.unit_price_cents),
          vatBp: l.vat_bp,
        }),
      ),
    ];
  }
}

function toDto(row: InvoiceRow, paid: number) {
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    workOrderId: row.work_order_id,
    issuedAt: row.issued_at,
    subtotalCents: row.subtotal_cents,
    vatCents: row.vat_cents,
    totalCents: row.total_cents,
    paidCents: paid,
    balanceCents: row.status === 'void' ? 0 : row.total_cents - paid,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
