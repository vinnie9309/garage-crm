import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { UserRole } from '../../db/types';

/** The caller, as proven by their access token. */
export interface AuthUser {
  userId: string;
  shopId: string;
  role: UserRole;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export const IS_PUBLIC = 'auth:isPublic';
/** Route needs no access token. Everything else does. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'auth:roles';
/** Route is limited to these roles (checked after authentication). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Request>().user,
);
