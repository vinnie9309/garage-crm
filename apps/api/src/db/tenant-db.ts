import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable } from '@nestjs/common';
import { Kysely, sql, type Transaction } from 'kysely';
import { KYSELY } from './database';
import type { DB } from './types';

export interface Tenant {
  shopId: string;
  userId: string;
}

const storage = new AsyncLocalStorage<{ tenant: Tenant; trx: Transaction<DB> }>();

/**
 * Database access scoped to one shop and one acting user.
 *
 * run() opens a transaction and sets app.shop_id / app.user_id for it, which
 * the RLS policies and the audit trigger read. Authenticated requests get one
 * automatically (TenantInterceptor); services use `trx` to query within it.
 */
@Injectable()
export class TenantDb {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  run<T>(tenant: Tenant, fn: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(async (trx) => {
      await sql`
        SELECT set_config('app.shop_id', ${tenant.shopId}, true),
               set_config('app.user_id', ${tenant.userId}, true)
      `.execute(trx);
      return storage.run({ tenant: { shopId: tenant.shopId, userId: tenant.userId }, trx }, () => fn(trx));
    });
  }

  /** The current tenant transaction. Throws outside one, so tenant data can't be read unscoped. */
  get trx(): Transaction<DB> {
    return this.current().trx;
  }

  get tenant(): Tenant {
    return this.current().tenant;
  }

  private current() {
    const ctx = storage.getStore();
    if (!ctx) throw new Error('No tenant transaction: this code must run inside an authenticated request');
    return ctx;
  }
}
