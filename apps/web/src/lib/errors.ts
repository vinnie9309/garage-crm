import { notifications } from '@mantine/notifications';
import { ApiError } from '../api/client';

/** Shows an API error as a red toast, including which fields failed validation. */
export function showError(error: unknown) {
  let message = 'Something went wrong';
  if (error instanceof ApiError) {
    message = error.message;
    if (error.code === 'VALIDATION_FAILED' && Array.isArray(error.details)) {
      message = error.details.map((d: { path: string; message: string }) => `${d.path || 'request'}: ${d.message}`).join('\n');
    }
    if (error.code === 'INSUFFICIENT_STOCK' && Array.isArray(error.details)) {
      message += ':\n' + error.details.map((d: { sku: string; needed: number; available: number }) => `${d.sku}: need ${d.needed}, have ${d.available}`).join('\n');
    }
  }
  notifications.show({ color: 'red', title: 'Error', message, style: { whiteSpace: 'pre-line' } });
}

export const showSuccess = (message: string) => notifications.show({ color: 'green', message });
