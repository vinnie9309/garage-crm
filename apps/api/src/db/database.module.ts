import { Global, Inject, Module, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Kysely } from 'kysely';
import { CONFIG, type Config } from '../config';
import { assertRowLevelSecurityApplies, createDb, KYSELY } from './database';
import { TenantDb } from './tenant-db';
import type { DB } from './types';

@Global()
@Module({
  providers: [
    { provide: KYSELY, inject: [CONFIG], useFactory: (config: Config) => createDb(config.DATABASE_URL) },
    TenantDb,
  ],
  exports: [KYSELY, TenantDb],
})
export class DatabaseModule implements OnModuleInit, OnApplicationShutdown {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  async onModuleInit() {
    try {
      await assertRowLevelSecurityApplies(this.db);
    } catch (err) {
      await this.db.destroy();
      throw err;
    }
  }

  async onApplicationShutdown() {
    await this.db.destroy();
  }
}
