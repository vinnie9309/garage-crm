import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { isUniqueViolation } from '../../common/pg-errors';
import { TenantDb } from '../../db/tenant-db';
import { email, newPassword } from '../auth/auth.schemas';
import { hashPassword } from '../auth/passwords';

const role = z.enum(['owner', 'advisor', 'mechanic']);

export const CreateUserSchema = z.object({
  email,
  fullName: z.string().trim().min(1).max(200),
  role,
  password: newPassword,
});

export const UpdateUserSchema = z
  .object({
    fullName: z.string().trim().min(1).max(200),
    role,
    active: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to change');

const COLUMNS = ['id', 'email', 'full_name', 'role', 'active', 'deleted_at', 'created_at'] as const;

/** Users of the caller's shop. Every query runs in the request's tenant transaction, so RLS scopes it. */
@Injectable()
export class UsersService {
  constructor(private readonly tenantDb: TenantDb) {}

  /** Everyone, deleted people included (marked), so past work can still show their names. */
  async list() {
    const rows = await this.tenantDb.trx.selectFrom('users').select(COLUMNS).orderBy('created_at').execute();
    return rows.map(toDto);
  }

  async get(id: string) {
    const row = await this.tenantDb.trx.selectFrom('users').select(COLUMNS).where('id', '=', id).executeTakeFirst();
    if (!row) throw new NotFoundException();
    return toDto(row);
  }

  async create(input: z.output<typeof CreateUserSchema>) {
    const passwordHash = await hashPassword(input.password);
    try {
      const row = await this.tenantDb.trx
        .insertInto('users')
        .values({
          shop_id: this.tenantDb.tenant.shopId,
          email: input.email,
          full_name: input.fullName,
          role: input.role,
          password_hash: passwordHash,
        })
        .returning(COLUMNS)
        .executeTakeFirstOrThrow();
      return toDto(row);
    } catch (err) {
      if (isUniqueViolation(err, 'users_email_key')) throw new ConflictException('Email is already registered');
      throw err;
    }
  }

  async update(id: string, input: z.output<typeof UpdateUserSchema>) {
    const self = id === this.tenantDb.tenant.userId;
    if (self && ((input.role !== undefined && input.role !== 'owner') || input.active === false)) {
      throw new BadRequestException('You cannot demote or deactivate yourself');
    }

    const row = await this.tenantDb.trx
      .updateTable('users')
      .set({ full_name: input.fullName, role: input.role, active: input.active })
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .returning(COLUMNS)
      .executeTakeFirst();
    if (!row) throw new NotFoundException();

    if (input.active === false) await this.endSessions(id);
    return toDto(row);
  }

  /**
   * Deletes a person: they can't sign in, they leave the staff page and pickers, and
   * their email is free again. The row stays (marked deleted) so past work keeps their name.
   */
  async remove(id: string) {
    if (id === this.tenantDb.tenant.userId) throw new BadRequestException('You cannot delete yourself');
    const row = await this.tenantDb.trx
      .updateTable('users')
      .set({ deleted_at: new Date(), active: false })
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .returning('id')
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
    await this.endSessions(id);
  }

  /** Ends their sessions now; access tokens still expire within 15 minutes. */
  private async endSessions(userId: string) {
    await this.tenantDb.trx
      .updateTable('refresh_tokens')
      .set({ revoked_at: new Date() })
      .where('user_id', '=', userId)
      .where('revoked_at', 'is', null)
      .execute();
  }
}

function toDto(row: { id: string; email: string; full_name: string; role: string; active: boolean; deleted_at: Date | null; created_at: Date }) {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    active: row.active,
    deleted: row.deleted_at !== null,
    createdAt: row.created_at,
  };
}
