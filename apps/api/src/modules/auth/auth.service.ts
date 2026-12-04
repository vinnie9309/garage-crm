import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException, HttpException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Kysely, sql, type Transaction } from 'kysely';
import { isUniqueViolation } from '../../common/pg-errors';
import { CONFIG, type Config } from '../../config';
import { KYSELY } from '../../db/database';
import { TenantDb } from '../../db/tenant-db';
import type { DB, UserRole } from '../../db/types';
import { isAdminEmail } from './admins';
import type { AuthUser } from './auth-user';
import { type RegisterShopInput, TERMS_VERSION } from './auth.schemas';
import { getDummyHash, hashPassword, verifyPassword } from './passwords';
import { ACCESS_TOKEN_TTL_SECONDS, hashRefreshToken, TokenService } from './token.service';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/** A sign-up that waits for the operator's approval: no tokens until then. */
export interface PendingSignup {
  pending: true;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly tenantDb: TenantDb,
    private readonly tokens: TokenService,
  ) {}

  /**
   * Creates a shop and its owner in one transaction. The shop then waits for the
   * operator's approval, except the operator's own, which is logged in at once.
   */
  async registerShop(input: RegisterShopInput): Promise<TokenPair | PendingSignup> {
    // A bot filled in the hidden field: look like a normal sign-up, store nothing.
    if (input.website) return { pending: true };

    const approved = isAdminEmail(this.config, input.email);
    if (!approved) await this.checkRoomForSignups();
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
          approved_at: approved ? new Date() : null,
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
      return approved ? this.issueTokens(trx, user) : { pending: true as const };
    });
  }

  /** Turns sign-ups away while too many already wait, so a flood can't pile up unseen. */
  private async checkRoomForSignups() {
    const { rows } = await sql<{ count: number }>`SELECT pending_signup_count() AS count`.execute(this.db);
    if (rows[0].count >= this.config.MAX_PENDING_SIGNUPS) {
      throw new HttpException({ code: 'SIGNUPS_PAUSED', message: 'Too many sign-ups are waiting for approval; try again later' }, 503);
    }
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
    return this.tenantDb.run(user, async (trx) => {
      // Told only after the right password, so it reveals nothing to a guesser.
      const shop = await trx.selectFrom('shops').select(['approved_at', 'suspended_at']).where('id', '=', user.shopId).executeTakeFirstOrThrow();
      if (!shop.approved_at) throw new ForbiddenException({ code: 'PENDING_APPROVAL', message: 'This shop is waiting for approval' });
      if (shop.suspended_at) throw new ForbiddenException({ code: 'SHOP_SUSPENDED', message: 'This shop has been suspended' });
      return this.issueTokens(trx, user);
    });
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
