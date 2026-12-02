import { Controller, Get, Inject } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { KYSELY } from './db/database.module';
import type { DB } from './db/types';

@Controller('health')
export class HealthController {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  @Get()
  async check() {
    await sql`SELECT 1`.execute(this.db);
    return { status: 'ok' };
  }
}
