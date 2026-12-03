import { randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Kysely, sql } from 'kysely';
import { KYSELY } from '../../db/database';
import type { DB } from '../../db/types';
import { emptyRows, generateShop, insertRows, Random } from '../../demo/sample-data';
import { AuthService, type TokenPair } from './auth.service';
import { hashPassword } from './passwords';

/** At most this many demo shops exist at once; the oldest go first. */
export const DEMO_MAX_SHOPS = 20;
/** A demo shop that hasn't refreshed its session for this long is abandoned. */
const DEMO_IDLE = '30 minutes';
/** A demo shop is deleted this long after it was created, however busy. */
const DEMO_MAX_AGE = '2 hours';
const CLEANUP_EVERY_MS = 5 * 60_000;

/**
 * Private demo shops: each visitor gets a fresh shop full of sample data,
 * deleted when they log out, go idle, or it gets old. Deleting goes through
 * database functions that only ever touch shops marked is_demo.
 */
@Injectable()
export class DemoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DemoService.name);
  private timer?: NodeJS.Timeout;
  /** Demo users can't log in with a password: theirs is random and never shown. */
  private passwordHash?: Promise<string>;

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly auth: AuthService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.prune(DEMO_MAX_SHOPS).catch((err) => {
        this.logger.error(err);
        Sentry.captureException(err); // no request around it, so nothing else would report it
      });
    }, CLEANUP_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Creates a demo shop and logs the visitor in as its owner. */
  async start(): Promise<TokenPair> {
    await this.prune(DEMO_MAX_SHOPS - 1); // room for the new one

    const rows = emptyRows();
    const { shopId, ownerId } = generateShop(
      rows,
      {
        name: 'Демо автосервиз',
        emailDomain: `demo-${randomUUID()}.test`,
        passwordHash: await (this.passwordHash ??= hashPassword(randomBytes(32).toString('hex'))),
        counts: { customers: 30, vehicles: 40, workOrders: 80 },
        historyDays: 120,
        isDemo: true,
      },
      new Random(),
      Date.now(),
    );

    // Only the shop is set, not a user, so the sample rows aren't written to the audit log.
    return this.db.transaction().execute(async (trx) => {
      await sql`SELECT set_config('app.shop_id', ${shopId}, true)`.execute(trx);
      await insertRows(trx, rows);
      return this.auth.issueTokens(trx, { userId: ownerId, shopId, role: 'owner' });
    });
  }

  /** Deletes old, idle and over-the-cap demo shops, keeping at most `keep`. */
  async prune(keep: number): Promise<number> {
    const { rows } = await sql<{ deleted: number }>`
      SELECT prune_demo_shops(${DEMO_MAX_AGE}::interval, ${DEMO_IDLE}::interval, ${keep}) AS deleted
    `.execute(this.db);
    return rows[0].deleted;
  }
}
