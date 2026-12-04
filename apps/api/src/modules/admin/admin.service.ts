import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { CONFIG, type Config } from '../../config';
import { TenantDb } from '../../db/tenant-db';
import { isAdminEmail } from '../auth/admins';

/**
 * The operator's view across shops: sign-ups waiting for approval, and the
 * approved shops with usage counts. The app role sees only its own shop, so
 * this goes through the database functions of migrations 0021 and 0022.
 */
@Injectable()
export class AdminService {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly tenantDb: TenantDb,
  ) {}

  async pendingSignups() {
    await this.requireAdmin();
    const { rows } = await sql<{
      shop_id: string;
      shop_name: string;
      vat_number: string | null;
      owner_name: string;
      owner_email: string;
      created_at: Date;
    }>`SELECT * FROM pending_signups()`.execute(this.tenantDb.trx);
    return rows.map((r) => ({
      shopId: r.shop_id,
      shopName: r.shop_name,
      vatNumber: r.vat_number,
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
      createdAt: r.created_at.toISOString(),
    }));
  }

  async approve(shopId: string) {
    await this.requireAdmin();
    await this.expectDone(sql<{ done: boolean }>`SELECT approve_signup(${shopId}) AS done`);
  }

  /** Deletes the waiting shop and its owner, so the email can sign up again. */
  async reject(shopId: string) {
    await this.requireAdmin();
    await this.expectDone(sql<{ done: boolean }>`SELECT reject_signup(${shopId}) AS done`);
  }

  /** Approved shops with usage counts only; their own data (customers, cars, invoices) stays theirs. */
  async shops() {
    await this.requireAdmin();
    const { rows } = await sql<{
      shop_id: string;
      shop_name: string;
      vat_number: string | null;
      owner_name: string | null;
      owner_email: string | null;
      created_at: Date;
      suspended_at: Date | null;
      last_active: Date | null;
      people: number;
      work_orders_30d: number;
    }>`SELECT * FROM admin_shops()`.execute(this.tenantDb.trx);
    return rows.map((r) => ({
      shopId: r.shop_id,
      shopName: r.shop_name,
      vatNumber: r.vat_number,
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
      createdAt: r.created_at.toISOString(),
      suspended: r.suspended_at !== null,
      lastActive: r.last_active?.toISOString() ?? null,
      people: r.people,
      workOrders30d: r.work_orders_30d,
      own: r.shop_id === this.tenantDb.tenant.shopId,
    }));
  }

  /** Blocks the shop's logins and ends its open sessions; the data stays. */
  async suspend(shopId: string) {
    await this.requireAdmin();
    if (shopId === this.tenantDb.tenant.shopId) throw new BadRequestException('You cannot suspend your own shop');
    await this.expectDone(sql<{ done: boolean }>`SELECT suspend_shop(${shopId}) AS done`);
  }

  async restore(shopId: string) {
    await this.requireAdmin();
    await this.expectDone(sql<{ done: boolean }>`SELECT restore_shop(${shopId}) AS done`);
  }

  private async expectDone(query: ReturnType<typeof sql<{ done: boolean }>>) {
    const { rows } = await query.execute(this.tenantDb.trx);
    if (!rows[0].done) throw new NotFoundException('No shop in that state with this id');
  }

  /** Only the operator's logins, whatever their role in their own shop. */
  private async requireAdmin() {
    const me = await this.tenantDb.trx
      .selectFrom('users')
      .select('email')
      .where('id', '=', this.tenantDb.tenant.userId)
      .executeTakeFirstOrThrow();
    if (!isAdminEmail(this.config, me.email)) throw new ForbiddenException();
  }
}
