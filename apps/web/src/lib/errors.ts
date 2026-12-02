import { notifications } from '@mantine/notifications';
import { ApiError } from '../api/client';
import i18n from '../i18n';
import type { bg } from '../i18n/bg';

type ErrorCode = Exclude<keyof typeof bg.errors, 'generic' | 'network' | 'stockLine' | 'unique'>;
type UniqueConstraint = keyof typeof bg.errors.unique;

/**
 * The API's message is in English, so the toast is built from its `code` (and
 * details) in the user's language. Unknown codes fall back to the API's message.
 */
export function errorMessage(error: unknown): string {
  const t = i18n.t;
  if (error instanceof TypeError) return t('errors.network'); // fetch failed: offline or server down
  if (!(error instanceof ApiError)) return t('errors.generic');

  const details = error.details as Record<string, unknown> | unknown[] | undefined;
  if (error.code === 'ALREADY_EXISTS' && details && !Array.isArray(details) && i18n.exists(`errors.unique.${details.constraint}`)) {
    return t(`errors.unique.${details.constraint as UniqueConstraint}`);
  }
  let message = i18n.exists(`errors.${error.code}`) ? t(`errors.${error.code as ErrorCode}`) : error.message;
  if (error.code === 'VALIDATION_FAILED' && Array.isArray(details)) {
    message += ':\n' + (details as { path: string; message: string }[]).map((d) => `${d.path || '—'}: ${d.message}`).join('\n');
  }
  if (error.code === 'INSUFFICIENT_STOCK' && Array.isArray(details)) {
    message += ':\n' + (details as { sku: string; needed: number; available: number }[]).map((d) => t('errors.stockLine', d)).join('\n');
  }
  return message;
}

/** Shows an API error as a red toast, including which fields failed validation. */
export function showError(error: unknown) {
  notifications.show({ color: 'red', title: i18n.t('common.error'), message: errorMessage(error), style: { whiteSpace: 'pre-line' } });
}

export const showSuccess = (message: string) => notifications.show({ color: 'green', message });
