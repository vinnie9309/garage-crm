import { type AutocompleteProps, Button, Group, Stack, Table, Text } from '@mantine/core';
import type { DateInputProps } from '@mantine/dates';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { PartLine, PartOrderStatus } from '../api/types';
import { Autocomplete, DateInput } from './inputs';
import { showError } from '../lib/errors';
import { formatDate, isPast } from '../lib/format';
import { Form, StatusBadge } from './common';

/** What the order controls need to know about a part. */
export type OrderLine = Pick<PartLine, 'id' | 'orderStatus' | 'supplierName' | 'expectedOn'>;

type OrderChange = { orderStatus: PartOrderStatus; supplierName?: string | null; expectedOn?: string | null };

/** Moves a part line along to ordered or arrived, then refreshes everything that shows it. */
export function useOrderChange(workOrderId: string, lineId: string, onDone?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: OrderChange) => api.patch(`/work-orders/${workOrderId}/part-lines/${lineId}`, change),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['work-order', workOrderId] });
      queryClient.invalidateQueries({ queryKey: ['part-orders'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      onDone?.();
    },
    onError: showError,
  });
}

/** The status, and for an ordered part where it comes from and when (red once it is late). */
export function OrderStatus({ line }: { line: OrderLine }) {
  return (
    <Stack gap={2} align="flex-start">
      <StatusBadge kind="partOrder" status={line.orderStatus} />
      {line.orderStatus === 'ordered' && <OrderDetails line={line} />}
    </Stack>
  );
}

export function OrderDetails({ line }: { line: OrderLine }) {
  const late = line.orderStatus === 'ordered' && line.expectedOn !== null && isPast(line.expectedOn);
  const parts = [line.supplierName, line.expectedOn && formatDate(line.expectedOn)].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <Text size="xs" c={late ? 'red' : 'dimmed'} style={{ whiteSpace: 'nowrap' }}>
      {parts.join(' · ')}
    </Text>
  );
}

/** Supplier and expected date for a part being ordered, or "we have it" when no order is needed. */
export function OrderForm({ workOrderId, line, onDone }: { workOrderId: string; line: OrderLine; onDone: () => void }) {
  const { t } = useTranslation();
  const [supplier, setSupplier] = useState(line.supplierName ?? '');
  const [expectedOn, setExpectedOn] = useState<string | null>(line.expectedOn);
  const change = useOrderChange(workOrderId, line.id, onDone);

  return (
    <Form onSubmit={() => change.mutate({ orderStatus: 'ordered', supplierName: supplier.trim() || null, expectedOn })}>
      <Group align="end" gap="sm" wrap="wrap">
        <SupplierInput value={supplier} onChange={setSupplier} w={220} />
        <ExpectedDateInput value={expectedOn} onChange={setExpectedOn} w={170} />
        <Button type="submit" size="sm" loading={change.isPending && change.variables.orderStatus === 'ordered'}>
          {t('partOrder.markOrdered')}
        </Button>
        <Button
          variant="subtle"
          size="sm"
          loading={change.isPending && change.variables.orderStatus === 'received'}
          onClick={() => change.mutate({ orderStatus: 'received' })}
        >
          {t('partOrder.haveIt')}
        </Button>
      </Group>
    </Form>
  );
}

/** One click for an ordered part that has arrived. */
export function ReceivedButton({ workOrderId, lineId }: { workOrderId: string; lineId: string }) {
  const { t } = useTranslation();
  const change = useOrderChange(workOrderId, lineId);
  return (
    <Button size="xs" variant="default" loading={change.isPending} onClick={() => change.mutate({ orderStatus: 'received' })}>
      {t('partOrder.markReceived')}
    </Button>
  );
}

/** The shop's supplier names, for suggestions. */
export function useSupplierNames() {
  const { data } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api.get<{ id: string; name: string }[]>('/suppliers'),
  });
  return data?.map((s) => s.name) ?? [];
}

/** Supplier name, suggesting the shop's earlier suppliers. A new name adds a supplier. */
export function SupplierInput(props: Omit<AutocompleteProps, 'data'>) {
  const { t } = useTranslation();
  const suppliers = useSupplierNames();
  return <Autocomplete label={t('partOrder.supplier')} placeholder={t('partOrder.supplierPlaceholder')} data={suppliers} maxLength={200} {...props} />;
}

/** When an ordered part should arrive; optional. */
export function ExpectedDateInput(props: DateInputProps) {
  const { t } = useTranslation();
  return <DateInput label={t('partOrder.expectedOptional')} valueFormat="DD MMM YYYY" clearable {...props} />;
}

/** A part's name with its catalogue number, if it has one, in grey. */
export function PartName({ name, sku }: { name: string; sku: string | null }) {
  return (
    <>
      {name} {sku && <Text span size="xs" c="dimmed">{sku}</Text>}
    </>
  );
}

/** The order form, opened as a grey row under the part it is for. */
export function OrderFormRow({ workOrderId, line, columns, onDone }: { workOrderId: string; line: OrderLine; columns: number; onDone: () => void }) {
  return (
    <Table.Tr bg="var(--mantine-color-default-hover)">
      <Table.Td colSpan={columns}>
        <OrderForm workOrderId={workOrderId} line={line} onDone={onDone} />
      </Table.Td>
    </Table.Tr>
  );
}

/** "Order" next to a part that still needs ordering; opens the order form. */
export function OrderButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <Button size="xs" variant="default" onClick={onClick}>
      {t('partOrder.order')}
    </Button>
  );
}
