import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { TenantDb } from '../../db/tenant-db';

export const UpdateShopSchema = z.object({ keepsStock: z.boolean() });

/** The caller's own shop (RLS) and its settings. */
@Injectable()
export class ShopService {
  constructor(private readonly tenantDb: TenantDb) {}

  async get() {
    const shop = await this.tenantDb.trx.selectFrom('shops').select(['name', 'vat_number', 'keeps_stock']).executeTakeFirstOrThrow();
    return { name: shop.name, vatNumber: shop.vat_number, keepsStock: shop.keeps_stock };
  }

  async update(input: z.output<typeof UpdateShopSchema>) {
    await this.tenantDb.trx.updateTable('shops').set({ keeps_stock: input.keepsStock }).execute();
    return this.get();
  }
}
