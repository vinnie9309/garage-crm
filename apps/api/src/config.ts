import { Global, Module } from '@nestjs/common';
import { z } from 'zod';

export const CONFIG = Symbol('CONFIG');

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  PORT: z.coerce.number().int().positive().default(3000),
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
  /** Shop sign-ups allowed per client IP per hour. */
  SIGNUP_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(3),
  /** Sign-ups waiting for approval at once; past this, new ones are turned away until the operator catches up. */
  MAX_PENDING_SIGNUPS: z.coerce.number().int().positive().default(20),
  /** The operator's logins, comma-separated: they approve new shops, and their own sign-ups need no approval. */
  ADMIN_EMAILS: z
    .string()
    .default('')
    .transform((s) => s.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)),
  /** Web app addresses that may call the API from a browser, comma-separated (https://app.example.com). */
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean))
    .pipe(z.array(z.url().refine((u) => new URL(u).origin === u, 'must be an origin like https://app.example.com, with no path or trailing slash'))),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

@Global()
@Module({
  providers: [{ provide: CONFIG, useFactory: () => loadConfig() }],
  exports: [CONFIG],
})
export class ConfigModule {}
