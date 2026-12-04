import {
  ActionIcon,
  type ActionIconProps,
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  SegmentedControl,
  Text,
  type TextInputProps,
  Title,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { IconDots, IconMoon, IconPencil, IconPlus, IconSearch, IconSun, IconTrash } from '@tabler/icons-react';
import { type ComponentPropsWithRef, type CSSProperties, type FormEvent, type ReactNode, type SyntheticEvent, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import type { AppointmentStatus, InvoiceStatus, PartOrderStatus, WorkOrderStatus } from '../api/types';
import { LANGUAGES } from '../i18n';
import { fieldProblem } from '../lib/fieldErrors';
import { carName, STATUS_COLORS } from '../lib/format';
import { plateText } from '../lib/plate';
import { hasFieldError, setFieldError } from '../stores/formErrors';
import { TextInput } from './inputs';

/** The CaRM wordmark, always set in Unbounded. */
export function Wordmark({ order }: { order: 2 | 4 }) {
  const { t } = useTranslation();
  return (
    <Title order={order} ff="Unbounded, sans-serif" fw={600}>
      {t('app.name')}
    </Title>
  );
}

/** A registration number drawn like a Bulgarian plate (see plate.css); "—" when the car has none. */
export function Plate({ plate, size = 'sm' }: { plate: string | null; size?: 'sm' | 'lg' }) {
  if (!plate) return <>—</>;
  return (
    <span className="carm-plate" data-size={size}>
      <span className="carm-plate-country" aria-hidden>BG</span>
      <span className="carm-plate-number">{plateText(plate)}</span>
    </span>
  );
}

/**
 * The plate chip, then make and model. Laid out inline (not flex), so a link's
 * underline skips the chip and the name wraps under it when space is short.
 */
export function CarLabel({ car, size }: { car: { plate: string | null; make: string; model: string | null }; size?: 'sm' | 'lg' }) {
  return (
    <span>
      {car.plate && <Plate plate={car.plate} size={size} />}
      <span style={{ marginLeft: car.plate ? '0.5em' : undefined, whiteSpace: 'nowrap' }}>{carName(car)}</span>
    </span>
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
  | { kind: 'workOrder'; status: WorkOrderStatus | 'waiting' }
  | { kind: 'invoice'; status: InvoiceStatus }
  | { kind: 'appointment'; status: AppointmentStatus }
  | { kind: 'partOrder'; status: PartOrderStatus };

export function StatusBadge({ kind, status }: StatusBadgeProps) {
  const { t } = useTranslation();
  const colors: Record<string, string> = STATUS_COLORS[kind];
  return (
    <Badge color={colors[status] ?? 'gray'} variant="light" miw="max-content">
      {t(`status.${kind}.${status}` as `status.workOrder.${WorkOrderStatus | 'waiting'}`)}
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

/** Switches between light and dark. Until it is clicked, the app follows the device. */
export function ColorSchemeToggle() {
  const { t } = useTranslation();
  const { setColorScheme } = useMantineColorScheme();
  const dark = useComputedColorScheme('light') === 'dark';
  return (
    <ActionIcon variant="default" size="lg" onClick={() => setColorScheme(dark ? 'light' : 'dark')} aria-label={t(dark ? 'common.lightMode' : 'common.darkMode')}>
      {dark ? <IconSun size={18} /> : <IconMoon size={18} />}
    </ActionIcon>
  );
}

/** Grey fill and a border, so the button is easy to spot; hover stays the subtle one. */
const MORE_STYLE = { '--ai-bg': 'var(--mantine-color-gray-light)', '--ai-bd': '1px solid var(--mantine-color-default-border)' } as CSSProperties;

/** The "⋯" button that opens a row's or card's menu. Pass it as the child of Menu.Target. */
export function MoreButton(props: ActionIconProps & ComponentPropsWithRef<'button'>) {
  return (
    <ActionIcon variant="subtle" color="gray" style={MORE_STYLE} {...props}>
      <IconDots size={16} />
    </ActionIcon>
  );
}

type Field = HTMLInputElement | HTMLTextAreaElement;
const isField = (el: unknown): el is Field => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.id !== '';
const fieldsOf = (form: HTMLFormElement) => Array.from(form.elements).filter(isField);

/**
 * A form that runs `onSubmit` without reloading the page. It checks its fields'
 * rules (required, email, minimum length) itself: a field that fails says why in
 * red under it, instead of in the browser's bubble, until it is fixed.
 */
export function Form({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLFormElement>(null);

  const show = (field: Field) => {
    const problem = fieldProblem(field);
    setFieldError(field.id, problem && t(problem.key, 'values' in problem ? problem.values : {}));
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fields = fieldsOf(e.currentTarget);
    fields.forEach(show);
    const wrong = fields.find((f) => !f.validity.valid);
    if (wrong) wrong.focus();
    else onSubmit();
  };
  // A field showing a message is checked again as it is edited, so the message goes once it is fixed.
  const recheck = (e: SyntheticEvent) => {
    if (isField(e.target) && hasFieldError(e.target.id)) show(e.target);
  };
  // The messages go with the form.
  useEffect(() => {
    const form = ref.current!;
    return () => fieldsOf(form).forEach((f) => setFieldError(f.id, undefined));
  }, []);

  return (
    <form ref={ref} noValidate onSubmit={submit} onInput={recheck} onBlur={recheck}>
      {children}
    </form>
  );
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
