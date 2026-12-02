import { sql } from 'kysely';
import type { TenantDb } from '../../db/tenant-db';

/** The supplier with this name (ignoring case), added if the shop has none yet. */
export async function supplierIdNamed(tenantDb: TenantDb, name: string) {
  const { id } = await tenantDb.trx
    .insertInto('suppliers')
    .values({ shop_id: tenantDb.tenant.shopId, name })
    .onConflict((oc) => oc.expression(sql`shop_id, lower(name)`).doUpdateSet({ name: (eb) => eb.ref('suppliers.name') }))
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}
