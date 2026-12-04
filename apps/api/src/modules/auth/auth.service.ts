import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Kysely, sql, type Transaction } from 'kysely';
import { isUniqueViolation } from '../../common/pg-errors';
import { KYSELY } from '../../db/database';
import { TenantDb } from '../../db/tenant-db';
import type { DB, UserRole } from '../../db/types';
import type { AuthUser } from './auth-user';
import { type RegisterShopInput, TERMS_VERSION } from './auth.schemas';
import { getDummyHash, hashPassword, verifyPassword } from './passwords';
import { ACCESS_TOKEN_TTL_SECONDS, hashRefreshToken, TokenService } from './token.service';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly tenantDb: TenantDb,
    private readonly tokens: TokenService,
  ) {}

  /** Creates a shop and its owner in one transaction, and logs the owner in. */
  async registerShop(input: RegisterShopInput): Promise<TokenPair> {
    const user: AuthUser = { userId: randomUUID(), shopId: randomUUID(), role: 'owner' };
    const passwordHash = await hashPassword(input.password);

    return this.tenantDb.run(user, async (trx) => {
      await trx
        .insertInto('shops')
        .values({
          id: user.shopId,
          name: input.shopName,
          vat_number: input.vatNumber ?? null,
          default_labor_rate_cents: input.laborRateCents,
          terms_accepted_at: new Date(),
          terms_version: TERMS_VERSION,
        })
        .execute();
      try {
        await trx
          .insertInto('users')
          .values({
            id: user.userId,
            shop_id: user.shopId,
            email: input.email,
            password_hash: passwordHash,
            full_name: input.fullName,
            role: 'owner',
          })
          .execute();
      } catch (err) {
        if (isUniqueViolation(err, 'users_email_key')) throw new ConflictException('Email is already registered');
        throw err;
      }
      return this.issueTokens(trx, user);
    });
  }

  async login(email: string, password: string): Promise<TokenPair> {
    const { rows } = await sql<{
      id: string;
      shop_id: string;
      role: UserRole;
      password_hash: string;
      active: boolean;
    }>`SELECT * FROM auth_find_user_by_email(${email})`.execute(this.db);
    const found = rows[0];

    // Always run one argon2 verification so unknown emails aren't faster to reject.
    const valid = await verifyPassword(found?.password_hash ?? (await getDummyHash()), password);
    if (!found || !valid || !found.active) throw new UnauthorizedException('Invalid email or password');

    const user: AuthUser = { userId: found.id, shopId: found.shop_id, role: found.role };
    return this.tenantDb.run(user, (trx) => this.issueTokens(trx, user));
  }

  /**
   * Rotates a refresh token: the presented one is revoked and a new pair issued.
   * Presenting an already-revoked token means it was copied, so every session
   * of that user is ended.
   */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const found = await this.findRefreshToken(refreshToken);
    if (!found) throw new UnauthorizedException();
    const user: AuthUser = { userId: found.user_id, shopId: found.shop_id, role: found.role };

    // Failures return null instead of throwing, so the revocations still commit.
    const pair = await this.tenantDb.run(user, async (trx) => {
      const rotated = await trx
        .updateTable('refresh_tokens')
        .set({ revoked_at: new Date() })
        .where('id', '=', found.token_id)
        .where('revoked_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      if (!rotated) {
        await trx
          .updateTable('refresh_tokens')
          .set({ revoked_at: new Date() })
          .where('user_id', '=', user.userId)
          .where('revoked_at', 'is', null)
          .execute();
        return null;
      }
      if (found.expires_at <= new Date() || !found.active) return null;
      return this.issueTokens(trx, user);
    });
    if (!pair) throw new UnauthorizedException();
    return pair;
  }

  async logout(refreshToken: string): Promise<void> {
    const found = await this.findRefreshToken(refreshToken);
    if (!found) return;
    await this.tenantDb.run({ userId: found.user_id, shopId: found.shop_id }, async (trx) => {
      await trx
        .updateTable('refresh_tokens')
        .set({ revoked_at: new Date() })
        .where('id', '=', found.token_id)
        .where('revoked_at', 'is', null)
        .execute();
      // A demo shop goes as soon as its visitor logs out (no-op for real shops).
      await sql`SELECT delete_current_demo_shop()`.execute(trx);
    });
  }

  private async findRefreshToken(token: string) {
    const { rows } = await sql<{
      token_id: string;
      user_id: string;
      shop_id: string;
      role: UserRole;
      active: boolean;
      expires_at: Date;
      revoked_at: Date | null;
    }>`SELECT * FROM auth_find_refresh_token(${hashRefreshToken(token)})`.execute(this.db);
    return rows[0];
  }

  /** Issues a token pair within a transaction scoped to the user's shop. */
  async issueTokens(trx: Transaction<DB>, user: AuthUser): Promise<TokenPair> {
    const refresh = this.tokens.newRefreshToken();
    await trx
      .insertInto('refresh_tokens')
      .values({ user_id: user.userId, shop_id: user.shopId, token_hash: refresh.hash, expires_at: refresh.expiresAt })
      .execute();
    return {
      accessToken: await this.tokens.signAccessToken(user),
      refreshToken: refresh.token,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }
}
