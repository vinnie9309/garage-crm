import { ActionIcon, Alert, Badge, Button, Center, Group, Loader, SegmentedControl, Text, TextInput, type TextInputProps, Title } from '@mantine/core';
import { IconPencil, IconPlus, IconSearch, IconTrash } from '@tabler/icons-react';
import type { FormEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import type { AppointmentStatus, InvoiceStatus, PartOrderStatus, WorkOrderStatus } from '../api/types';
import { LANGUAGES } from '../i18n';
import { STATUS_COLORS } from '../lib/format';

/** The CaRM wordmark, always set in Unbounded. */
export function Wordmark({ order }: { order: 2 | 4 }) {
  const { t } = useTranslation();
  return (
    <Title order={order} ff="Unbounded, sans-serif" fw={600}>
      {t('app.name')}
    </Title>
  );
}

/** Page title with optional buttons on the right. */
export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <Group justify="space-between" mb="md" wrap="wrap">
      <Title order={2}>{title}</Title>
      {children && <Group gap="xs">{children}</Group>}
    </Group>
  );
}

/** Loading spinner, error message, or the content, for one query. */
export function QueryState({ isLoading, error, children }: { isLoading: boolean; error: unknown; children: ReactNode }) {
  const { t } = useTranslation();
  if (isLoading) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }
  if (error) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <Alert color="red" title={notFound ? t('common.notFound') : t('common.couldNotLoad')}>
        {notFound ? t('common.notFoundText') : (error as Error).message}
      </Alert>
    );
  }
  return <>{children}</>;
}

type StatusBadgeProps =
  | { kind: 'workOrder'; status: WorkOrderStatus }
  | { kind: 'invoice'; status: InvoiceStatus }
  | { kind: 'appointment'; status: AppointmentStatus }
  | { kind: 'partOrder'; status: PartOrderStatus };

export function StatusBadge({ kind, status }: StatusBadgeProps) {
  const { t } = useTranslation();
  const colors: Record<string, string> = STATUS_COLORS[kind];
  return (
    <Badge color={colors[status] ?? 'gray'} variant="light" miw="max-content">
      {t(`status.${kind}.${status}` as `status.workOrder.${WorkOrderStatus}`)}
    </Badge>
  );
}

/** "Load more" for keyset-paginated lists (useInfiniteQuery). */
export function LoadMore({ hasNextPage, isFetchingNextPage, fetchNextPage }: {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
}) {
  const { t } = useTranslation();
  if (!hasNextPage) return null;
  return (
    <Center mt="md">
      <Button variant="default" loading={isFetchingNextPage} onClick={() => fetchNextPage()}>
        {t('common.loadMore')}
      </Button>
    </Center>
  );
}

/** BG / EN toggle. The choice is remembered in this browser. */
export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  return (
    <SegmentedControl
      size="xs"
      aria-label={t('common.language')}
      data={[...LANGUAGES]}
      value={i18n.language}
      onChange={(lng) => i18n.changeLanguage(lng)}
    />
  );
}

/** A form that runs `onSubmit` without reloading the page. */
export function Form({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return <form onSubmit={submit}>{children}</form>;
}

/** Search box with a magnifier icon. */
export function SearchInput({ value, onChange, ...props }: Omit<TextInputProps, 'value' | 'onChange'> & { value: string; onChange: (value: string) => void }) {
  return <TextInput leftSection={<IconSearch size={16} />} mb="md" value={value} onChange={(e) => onChange(e.currentTarget.value)} {...props} />;
}

/** The "+ New …" button in a page header. */
export function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button leftSection={<IconPlus size={16} />} onClick={onClick}>
      {children}
    </Button>
  );
}

/** Red bin icon that removes a line or cancels something. */
export function RemoveButton({ onClick, label, loading }: { onClick: () => void; label?: string; loading?: boolean }) {
  const { t } = useTranslation();
  return (
    <ActionIcon variant="subtle" color="red" loading={loading} onClick={onClick} aria-label={label ?? t('common.removeLine')}>
      <IconTrash size={16} />
    </ActionIcon>
  );
}

/** A small grey label above its value. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Text size="xs" c="dimmed">{label}</Text>
      {children}
    </div>
  );
}

/** A label with a plain-text value; empty values show as "—". */
export function InfoField({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <Field label={label}>
      <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{value || '—'}</Text>
    </Field>
  );
}

/** The "Edit" button in a record's page header. */
export function EditButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button variant="default" leftSection={<IconPencil size={16} />} onClick={onClick}>
      {t('common.edit')}
    </Button>
  );
}
