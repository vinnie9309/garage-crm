import { hash, verify } from '@node-rs/argon2';

/** Argon2id with the library defaults (19 MiB memory, 2 iterations). */
export const hashPassword = (password: string) => hash(password);

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;
/**
 * A hash to verify against when the email doesn't exist, so a login for an
 * unknown email takes as long as one with a wrong password (no user enumeration).
 */
export const getDummyHash = () => (dummyHash ??= hash('dummy password for timing'));
