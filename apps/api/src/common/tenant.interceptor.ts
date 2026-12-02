import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { from, lastValueFrom, Observable } from 'rxjs';
import { TenantDb } from '../db/tenant-db';

/**
 * Wraps every authenticated request in one tenant transaction: all its queries
 * see only the caller's shop, commit together, and roll back on any error.
 * Public routes (login, health) run without one.
 */
@Injectable()
export class TenantInterceptor implements NestInterceptor {
  constructor(private readonly tenantDb: TenantDb) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const user = context.switchToHttp().getRequest<Request>().user;
    if (!user) return next.handle();
    return from(
      this.tenantDb.run(user, () => lastValueFrom(next.handle(), { defaultValue: undefined })),
    );
  }
}
