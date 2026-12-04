import { z } from 'zod';

/** The version of the terms (/terms, /dpa) a new shop accepts; change it whenever they change. */
export const TERMS_VERSION = '2026-12-04';

export const email = z.string().trim().toLowerCase().pipe(z.email());
/** Upper bound keeps argon2 from being fed megabyte-sized inputs. */
export const newPassword = z.string().min(10, 'must be at least 10 characters').max(200);

export const RegisterShopSchema = z.object({
  shopName: z.string().trim().min(1).max(200),
  vatNumber: z.string().trim().max(20).optional(),
  laborRateCents: z.number().int().min(0).max(1_000_000).default(6000),
  fullName: z.string().trim().min(1).max(200),
  email,
  password: newPassword,
  /** The owner ticked "I accept" for the terms and the data processing agreement. */
  acceptTerms: z.literal(true, 'the terms must be accepted'),
  /** Hidden in the form, so only bots fill it in; such sign-ups are quietly dropped. */
  website: z.string().max(500).optional(),
});
export type RegisterShopInput = z.output<typeof RegisterShopSchema>;

export const LoginSchema = z.object({
  email,
  password: z.string().min(1).max(200),
});

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(1).max(200),
});
