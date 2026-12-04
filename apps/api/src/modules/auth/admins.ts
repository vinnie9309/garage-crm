import type { Config } from '../../config';

/** True for the operator's logins (ADMIN_EMAILS): they approve new shops, and their own sign-ups need no approval. */
export const isAdminEmail = (config: Config, email: string) => config.ADMIN_EMAILS.includes(email.toLowerCase());
