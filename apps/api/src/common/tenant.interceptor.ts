import { CallHandler, ExecutionContext, Injectable, NestInterceptor, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { from, lastValueFrom, Observable } from 'rxjs';
import { TenantDb } from '../db/tenant-db';

/**
 * Wraps every authenticated request in one tenant transaction: all its queries
 * see only the caller's shop, commit together, and roll back on any error.
 * Public routes (login, health) run without one.
 *
 * A suspended shop's requests answer 401 at once, even with an access token
 * that hasn't expired yet; its refresh tokens were revoked, so the web app
 * then ends the session.
 */
@Injectable()
export class TenantInterceptor implements NestInterceptor {
  constructor(private readonly tenantDb: TenantDb) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const user = context.switchToHttp().getRequest<Request>().user;
    if (!user) return next.handle();
    return from(
      this.tenantDb.run(user, async (trx) => {
        const shop = await trx.selectFrom('shops').select('suspended_at').where('id', '=', user.shopId).executeTakeFirst();
        if (shop?.suspended_at) throw new UnauthorizedException({ code: 'SHOP_SUSPENDED', message: 'This shop has been suspended' });
        return lastValueFrom(next.handle(), { defaultValue: undefined });
      }),
    );
  }
}
