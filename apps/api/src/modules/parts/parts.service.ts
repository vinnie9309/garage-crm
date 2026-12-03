import { Injectable, NotFoundException } from '@nestjs/common';
import { type RawBuilder, type Selectable, sql } from 'kysely';
import { z } from 'zod';
import { containsPattern, decodeCursor, sortedBy, toPage } from '../../common/pagination';
import { TenantDb } from '../../db/tenant-db';
import type { Parts } from '../../db/types';
import type { CreatePartInput, ListPartsInput, PART_SORTS, UpdatePartInput } from './parts.schemas';

const COLUMNS = [
  'id', 'sku', 'name', 'supplier_id', 'cost_cents', 'price_cents', 'qty_on_hand', 'reorder_level', 'created_at', 'updated_at',
] as const;
type PartRow = Pick<Selectable<Parts>, (typeof COLUMNS)[number]>;

/** The parts catalogue. Stock levels change only through StockService. */
/** What each sortable column sorts by. */
const SORTS: Record<(typeof PART_SORTS)[number], RawBuilder<unknown>> = {
  sku: sql`sku`,
  price: sql`price_cents`,
  cost: sql`cost_cents`,
};

@Injectable()
export class PartsService {
  constructor(private readonly tenantDb: TenantDb) {}

  async list({ q, lowStock, sort, dir, limit, cursor }: ListPartsInput) {
    let query = this.tenantDb.trx
      .selectFrom('parts')
      .select(COLUMNS)
      .select(SORTS[sort].as('sort_key'))
      .limit(limit + 1);
    if (q) {
      const pattern = containsPattern(q);
      query = query.where((eb) => eb.or([eb('sku', 'ilike', pattern), eb('name', 'ilike', pattern)]));
    }
    if (lowStock) query = query.whereRef('qty_on_hand', '<=', 'reorder_level');
    query = sortedBy(query, SORTS[sort], dir, cursor);
    return toPage(await query.execute(), limit, (r) => [r.sort_key, r.id], toDto);
  }

  /**
   * Parts matching what is being typed on a work order: from the catalogue, then
   * parts typed in on earlier jobs (with the price they had last time). At most 10.
   */
  async suggestions(q: string) {
    const trx = this.tenantDb.trx;
    const pattern = containsPattern(q);
    const [catalogue, typed] = await Promise.all([
      trx
        .selectFrom('parts')
        .select(['name', 'sku', 'price_cents'])
        .where((eb) => eb.or([eb('sku', 'ilike', pattern), eb('name', 'ilike', pattern)]))
        .orderBy('name')
        .limit(10)
        .execute(),
      sql<{ name: string; sku: string | null; price_cents: number }>`
        SELECT DISTINCT ON (lower(name), lower(coalesce(sku, ''))) name, sku, unit_price_cents AS price_cents
        FROM part_lines
        WHERE part_id IS NULL AND (name ILIKE ${pattern} OR sku ILIKE ${pattern})
        ORDER BY lower(name), lower(coalesce(sku, '')), created_at DESC
        LIMIT 10
      `.execute(trx),
    ]);
    const seen = new Set<string>();
    return [...catalogue, ...typed.rows]
      .filter((p) => {
        const key = `${p.name.toLowerCase()}|${(p.sku ?? '').toLowerCase()}`;
        return !seen.has(key) && seen.add(key);
      })
      .slice(0, 10)
      .map((p) => ({ name: p.name, sku: p.sku, priceCents: p.price_cents }));
  }

  async get(id: string) {
    const row = await this.tenantDb.trx.selectFrom('parts').select(COLUMNS).where('id', '=', id).executeTakeFirst();
    if (!row) throw new NotFoundException();
    return toDto(row);
  }

  async create(input: CreatePartInput) {
    const row = await this.tenantDb.trx
      .insertInto('parts')
      .values({
        shop_id: this.tenantDb.tenant.shopId,
        sku: input.sku,
        name: input.name,
        supplier_id: input.supplierId,
        cost_cents: input.costCents,
        price_cents: input.priceCents,
        reorder_level: input.reorderLevel,
      })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    return toDto(row);
  }

  /** Price changes apply to new part lines only: existing lines keep the price they were added with. */
  async update(id: string, input: UpdatePartInput) {
    const row = await this.tenantDb.trx
      .updateTable('parts')
      .set({
        sku: input.sku,
        name: input.name,
        supplier_id: input.supplierId,
        cost_cents: input.costCents,
        price_cents: input.priceCents,
        reorder_level: input.reorderLevel,
      })
      .where('id', '=', id)
      .returning(COLUMNS)
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
    return toDto(row);
  }

  /** The part's stock ledger, newest first. */
  async movements(id: string, limit: number, cursor?: string) {
    await this.get(id);
    let query = this.tenantDb.trx
      .selectFrom('stock_movements')
      .select(['id', 'qty_delta', 'reason', 'work_order_id', 'user_id', 'created_at'])
      // Text keeps Postgres's microseconds; a JS Date would round them off and skip rows between pages.
      .select(sql<string>`created_at::text`.as('created_at_key'))
      .where('part_id', '=', id)
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1);
    if (cursor) {
      const [at, movementId] = decodeCursor(cursor, z.tuple([z.string(), z.uuid()]));
      query = query.where(sql<boolean>`(created_at, id) < (${at}::timestamptz, ${movementId}::uuid)`);
    }
    return toPage(await query.execute(), limit, (r) => [r.created_at_key, r.id], (r) => ({
      id: r.id,
      qtyDelta: r.qty_delta,
      reason: r.reason,
      workOrderId: r.work_order_id,
      userId: r.user_id,
      createdAt: r.created_at,
    }));
  }
}

function toDto(row: PartRow) {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    supplierId: row.supplier_id,
    costCents: row.cost_cents,
    priceCents: row.price_cents,
    qtyOnHand: row.qty_on_hand,
    reorderLevel: row.reorder_level,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
