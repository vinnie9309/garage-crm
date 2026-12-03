import { Injectable, NotFoundException } from '@nestjs/common';
import { type RawBuilder, type Selectable, sql } from 'kysely';
import { containsPattern, sortedBy, sortText, toPage } from '../../common/pagination';
import { TenantDb } from '../../db/tenant-db';
import type { Customers } from '../../db/types';
import type { CreateCustomerInput, CUSTOMER_SORTS, ListCustomersInput, UpdateCustomerInput } from './customers.schemas';

const COLUMNS = ['id', 'type', 'name', 'phone', 'email', 'vat_number', 'notes', 'created_at', 'updated_at'] as const;
type CustomerRow = Pick<Selectable<Customers>, (typeof COLUMNS)[number]>;

/** What each sortable column sorts by. */
const SORTS: Record<(typeof CUSTOMER_SORTS)[number], RawBuilder<unknown>> = {
  name: sortText(sql`name`),
};

/** Customers of the caller's shop; RLS scopes every query. */
@Injectable()
export class CustomersService {
  constructor(private readonly tenantDb: TenantDb) {}

  async list({ q, sort, dir, limit, cursor }: ListCustomersInput) {
    let query = this.tenantDb.trx
      .selectFrom('customers')
      .select(COLUMNS)
      .select(SORTS[sort].as('sort_key'))
      .limit(limit + 1);
    if (q) {
      const pattern = containsPattern(q);
      query = query.where((eb) =>
        eb.or([
          eb('name', 'ilike', pattern),
          eb('phone', 'ilike', pattern),
          eb('email', 'ilike', pattern),
          eb('vat_number', 'ilike', pattern),
        ]),
      );
    }
    query = sortedBy(query, SORTS[sort], dir, cursor);
    return toPage(await query.execute(), limit, (r) => [r.sort_key, r.id], toDto);
  }

  /** The customer with a summary of their vehicles. */
  async get(id: string) {
    const row = await this.tenantDb.trx.selectFrom('customers').select(COLUMNS).where('id', '=', id).executeTakeFirst();
    if (!row) throw new NotFoundException();
    const vehicles = await this.tenantDb.trx
      .selectFrom('vehicles')
      .select(['id', 'plate', 'make', 'model', 'year'])
      .where('customer_id', '=', id)
      .orderBy('plate')
      .execute();
    return { ...toDto(row), vehicles };
  }

  async create(input: CreateCustomerInput) {
    const row = await this.tenantDb.trx
      .insertInto('customers')
      // Required columns restated so the compiler sees them as defined.
      .values({ shop_id: this.tenantDb.tenant.shopId, ...toColumns(input), name: input.name })
      .returning(COLUMNS)
      .executeTakeFirstOrThrow();
    return toDto(row);
  }

  async update(id: string, input: UpdateCustomerInput) {
    const row = await this.tenantDb.trx
      .updateTable('customers')
      .set(toColumns(input))
      .where('id', '=', id)
      .returning(COLUMNS)
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
    return toDto(row);
  }

  /** Fails with 409 IN_USE while the customer still owns vehicles (foreign key). */
  async remove(id: string) {
    const row = await this.tenantDb.trx.deleteFrom('customers').where('id', '=', id).returning('id').executeTakeFirst();
    if (!row) throw new NotFoundException();
  }
}

function toColumns(input: Partial<CreateCustomerInput>) {
  return {
    type: input.type,
    name: input.name,
    phone: input.phone,
    email: input.email,
    vat_number: input.vatNumber,
    notes: input.notes,
  };
}

function toDto(row: CustomerRow) {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    phone: row.phone,
    email: row.email,
    vatNumber: row.vat_number,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
