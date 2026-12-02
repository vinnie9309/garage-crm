import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import { CONFIG, type Config } from '../../config';
import type { AuthUser } from './auth-user';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ISSUER = 'garage-crm';
const AUDIENCE = 'garage-crm-api';

const claims = z.object({
  sub: z.uuid(),
  shop: z.uuid(),
  role: z.enum(['owner', 'advisor', 'mechanic']),
});

/** Refresh tokens are stored only as SHA-256 hashes; a database leak doesn't leak sessions. */
export const hashRefreshToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class TokenService {
  private readonly key: Uint8Array;

  constructor(@Inject(CONFIG) config: Config) {
    this.key = new TextEncoder().encode(config.JWT_SECRET);
  }

  /** Short-lived JWT (HS256) carrying who the caller is, which shop, and their role. */
  signAccessToken(user: AuthUser): Promise<string> {
    return new SignJWT({ shop: user.shopId, role: user.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.key);
  }

  /** The token's user, or null if it is invalid, expired, or signed with another key. */
  async verifyAccessToken(token: string): Promise<AuthUser | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      const c = claims.parse(payload);
      return { userId: c.sub, shopId: c.shop, role: c.role };
    } catch {
      return null;
    }
  }

  /** Opaque random refresh token (256 bits) and what to store for it. */
  newRefreshToken() {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: hashRefreshToken(token), expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS) };
  }
}
