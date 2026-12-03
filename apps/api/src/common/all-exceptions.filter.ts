import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { Response } from 'express';

/** Every error response has this shape. */
export interface ErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

/** Friendlier messages for unique constraints users can hit. */
const UNIQUE_MESSAGES: Record<string, string> = {
  users_email_key: 'Email is already registered',
  vehicles_shop_id_plate_key: 'A vehicle with this plate already exists',
  vehicles_shop_id_vin_key: 'A vehicle with this VIN already exists',
  parts_shop_id_sku_key: 'A part with this SKU already exists',
};

const EXCLUSION_MESSAGES: Record<string, string> = {
  appointments_no_overlap: 'This mechanic already has an appointment at that time',
};

/**
 * Turns every error into `{ code, message, details? }` with the right status.
 * Postgres constraint errors become 4xx instead of 500s, so services can rely
 * on the database's constraints rather than re-checking them first. Postgres
 * error details (which can contain row values) are never sent to clients.
 * Only 5xx go to Sentry: a 4xx is the caller's mistake (wrong password,
 * duplicate plate) and would bury the real failures.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const [status, body] = toResponse(exception);
    if (status >= 500) {
      this.logger.error(exception);
      Sentry.captureException(exception);
    }
    host.switchToHttp().getResponse<Response>().status(status).json(body);
  }
}

function toResponse(e: unknown): [number, ErrorBody] {
  if (e instanceof HttpException) {
    const status = e.getStatus();
    const res = e.getResponse();
    if (typeof res === 'object' && res !== null && 'code' in res) return [status, res as ErrorBody];
    const message = typeof res === 'string' ? res : (res as { message?: string | string[] }).message;
    return [
      status,
      { code: HttpStatus[status] ?? 'ERROR', message: Array.isArray(message) ? message.join('; ') : (message ?? e.message) },
    ];
  }

  const pg = e as { code?: string; constraint?: string; detail?: string } | null;
  switch (pg?.code) {
    case '23505': {
      // A known constraint name is safe to send: clients use it to say which field clashed, in their own language.
      const known = pg.constraint && pg.constraint in UNIQUE_MESSAGES ? pg.constraint : undefined;
      return [409, {
        code: 'ALREADY_EXISTS',
        message: known ? UNIQUE_MESSAGES[known] : 'A record with these values already exists',
        ...(known && { details: { constraint: known } }),
      }];
    }
    case '23503':
      return pg.detail?.includes('is still referenced')
        ? [409, { code: 'IN_USE', message: 'This record is still used by other records' }]
        : [422, { code: 'REFERENCE_NOT_FOUND', message: 'A referenced record does not exist' }];
    case '23514':
      return [422, { code: 'CONSTRAINT_VIOLATION', message: `Value breaks the rule "${pg.constraint}"` }];
    case '23P01':
      return [409, {
        code: 'OVERLAP',
        message: (pg.constraint && EXCLUSION_MESSAGES[pg.constraint]) ?? 'This overlaps with an existing record',
      }];
    case '22P02':
    case '22003':
      return [400, { code: 'INVALID_INPUT', message: 'Invalid input value' }];
  }
  return [500, { code: 'INTERNAL_ERROR', message: 'Something went wrong' }];
}
