import { Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import i18n from '../i18n';

/**
 * Asks before a delete, cancel or void. The red button names the action;
 * "Back" (or Esc, or a click outside) closes the dialog and does nothing.
 */
export function confirmDanger({ message, confirmLabel, onConfirm }: { message: string; confirmLabel: string; onConfirm: () => void }) {
  modals.openConfirmModal({
    children: <Text size="sm">{message}</Text>,
    labels: { confirm: confirmLabel, cancel: i18n.t('common.goBack') },
    confirmProps: { color: 'red' },
    onConfirm,
  });
}
