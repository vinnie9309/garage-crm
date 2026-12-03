import { Anchor, Badge, Button, Group, Modal, SegmentedControl, Stack, Table, Tabs, Text } from '@mantine/core';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api, query } from '../api/client';
import type { PartOrder, WorkOrderStatus } from '../api/types';
import { AddButton, Form, PageHeader, QueryState, RemoveButton } from '../components/common';
import { NumberInput, Select, TextInput } from '../components/inputs';
import { ExpectedDateInput, OrderButton, OrderDetails, OrderFormRow, PartName, ReceivedButton, SupplierInput } from '../components/partOrders';
import { SortTh, TableCard, TextCell } from '../components/tables';
import { confirmDanger } from '../lib/confirm';
import { showError } from '../lib/errors';
import { carLabel, STATUS_COLORS, toCents } from '../lib/format';
import { type SortColumn, time, useSortedRows } from '../lib/sort';
import { useFields } from '../lib/useFields';
import { useWorkOrdersByStatus } from '../lib/useWorkOrders';

type Tab = 'needed' | 'ordered';
const TABS: Tab[] = ['needed', 'ordered'];

const SORTS = {
  expected: { type: 'date', value: (l) => time(l.expectedOn) },
} satisfies Record<string, SortColumn<PartOrder>>;

/** What still has to be ordered, and what is on its way: for the cars in repair, and for the shop itself. */
export function PartOrdersPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('needed');
  const [ordering, setOrdering] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const results = useQueries({
    queries: TABS.map((status) => ({
      queryKey: ['part-orders', status],
      queryFn: () => api.get<PartOrder[]>(`/part-orders${query({ status })}`),
    })),
  });
  const lists = { needed: results[0].data, ordered: results[1].data };
  const current = results[TABS.indexOf(tab)];
  const { rows, ...sorting } = useSortedRows(lists[tab], SORTS);
  const columns = tab === 'needed' ? 5 : 6;

  return (
    <>
      <PageHeader title={t('partOrder.title')}>
        <AddButton onClick={() => setAdding(true)}>{t('partOrder.new')}</AddButton>
      </PageHeader>
      <Tabs value={tab} onChange={(v) => setTab((v ?? 'needed') as Tab)} mb="md">
        <Tabs.List>
          {TABS.map((status) => (
            <Tabs.Tab key={status} value={status} rightSection={<Badge variant="light" color={STATUS_COLORS.partOrder[status]}>{lists[status]?.length ?? '…'}</Badge>}>
              {t(`partOrder.${status}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      <QueryState isLoading={current.isLoading} error={current.error}>
        <TableCard minWidth={640} empty={rows.length === 0 && (tab === 'needed' ? t('partOrder.noneNeeded') : t('partOrder.noneOrdered'))}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('workOrder.part')}</Table.Th>
              <Table.Th ta="right">{t('workOrder.qty')}</Table.Th>
              <Table.Th>{t('partOrder.vehicle')}</Table.Th>
              <Table.Th>{t('partOrder.workOrder')}</Table.Th>
              {tab === 'ordered' && (
                <SortTh column="expected" {...sorting}>
                  {t('partOrder.supplier')} · {t('partOrder.expected')}
                </SortTh>
              )}
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((l) => (
              <Fragment key={l.id}>
                <Table.Tr>
                  <TextCell><PartName name={l.name} sku={l.sku} /></TextCell>
                  <Table.Td ta="right">{l.qty}</Table.Td>
                  <Table.Td c={l.vehicle ? undefined : 'dimmed'}>{l.vehicle ? carLabel(l.vehicle) : t('partOrder.shopRow')}</Table.Td>
                  <Table.Td>
                    {l.workOrder ? <Anchor component={Link} to={`/work-orders/${l.workOrder.id}`}>№{l.workOrder.number}</Anchor> : '—'}
                  </Table.Td>
                  {tab === 'ordered' && (
                    <Table.Td>
                      <OrderDetails line={l} />
                    </Table.Td>
                  )}
                  <Table.Td ta="right">
                    <RowActions order={l} tab={tab} ordering={ordering === l.id} onOrder={() => setOrdering(l.id)} />
                  </Table.Td>
                </Table.Tr>
                {ordering === l.id && tab === 'needed' && l.workOrder && (
                  <OrderFormRow workOrderId={l.workOrder.id} line={l} columns={columns} onDone={() => setOrdering(null)} />
                )}
              </Fragment>
            ))}
          </Table.Tbody>
        </TableCard>
        {tab === 'ordered' && rows.length > 0 && (
          <Text size="xs" c="dimmed" mt="xs">
            {t('partOrder.lateHint')}
          </Text>
        )}
      </QueryState>
      {adding && (
        <NewOrderModal
          onClose={() => setAdding(false)}
          onOrdered={() => {
            setAdding(false);
            setTab('ordered');
          }}
        />
      )}
    </>
  );
}

/** A shop's own order can be received or cancelled; a car's part is ordered, then received. */
function RowActions({ order, tab, ordering, onOrder }: { order: PartOrder; tab: Tab; ordering: boolean; onOrder: () => void }) {
  if (!order.workOrder) return <ShopOrderActions order={order} />;
  if (tab === 'ordered') return <ReceivedButton workOrderId={order.workOrder.id} lineId={order.id} />;
  return ordering ? null : <OrderButton onClick={onOrder} />;
}

/** A shop order on its way: it arrived, or it was a mistake. */
function ShopOrderActions({ order }: { order: PartOrder }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ['part-orders'] });
  const receive = useMutation({ mutationFn: () => api.patch(`/part-orders/${order.id}`, { status: 'received' }), onSuccess, onError: showError });
  const cancel = useMutation({ mutationFn: () => api.delete(`/part-orders/${order.id}`), onSuccess, onError: showError });
  return (
    <Group gap="xs" justify="flex-end" wrap="nowrap">
      <Button size="xs" variant="default" loading={receive.isPending} onClick={() => receive.mutate()}>
        {t('partOrder.markReceived')}
      </Button>
      <RemoveButton
        label={t('partOrder.cancel')}
        loading={cancel.isPending}
        onClick={() =>
          confirmDanger({
            message: t('partOrder.confirmCancel', { name: order.name }),
            confirmLabel: t('partOrder.cancel'),
            onConfirm: () => cancel.mutate(),
          })
        }
      />
    </Group>
  );
}

const IN_REPAIR: WorkOrderStatus[] = ['in_progress'];

/**
 * Records a part that has been ordered: for a car in repair (it goes onto that
 * work order and the customer's bill), or for the shop itself.
 */
function NewOrderModal({ onClose, onOrdered }: { onClose: () => void; onOrdered: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<'car' | 'shop'>('car');
  const [workOrderId, setWorkOrderId] = useState<string | null>(null);
  const { values: form, setValues: setForm, bind } = useFields({ name: '', sku: '', supplier: '' });
  const [qty, setQty] = useState<number | string>(1);
  const [price, setPrice] = useState<number | string>('');
  const [expectedOn, setExpectedOn] = useState<string | null>(null);

  const { pages } = useWorkOrdersByStatus(IN_REPAIR);
  const cars = IN_REPAIR.flatMap((status) => pages[status]?.items ?? [])
    .sort((a, b) => b.number - a.number)
    .map((wo) => ({ value: wo.id, label: `№${wo.number} · ${carLabel(wo.vehicle)}` }));

  const order = useMutation({
    mutationFn: () => {
      const part = { name: form.name.trim(), sku: form.sku.trim() || null, qty: Number(qty), supplierName: form.supplier.trim() || null, expectedOn };
      return target === 'car'
        ? api.post(`/work-orders/${workOrderId}/part-lines`, { ...part, unitPriceCents: toCents(Number(price)), orderStatus: 'ordered' })
        : api.post('/part-orders', part);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['part-orders'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      if (workOrderId) queryClient.invalidateQueries({ queryKey: ['work-order', workOrderId] });
      onOrdered();
    },
    onError: showError,
  });
  const ready = !!form.name.trim() && (target === 'shop' || (!!workOrderId && price !== ''));

  return (
    <Modal opened onClose={onClose} title={t('partOrder.new')}>
      <Form onSubmit={() => order.mutate()}>
        <Stack>
          <SegmentedControl
            value={target}
            onChange={(v) => setTarget(v as typeof target)}
            data={[
              { value: 'car', label: t('partOrder.forCar') },
              { value: 'shop', label: t('partOrder.forShop') },
            ]}
          />
          {target === 'car' && (
            <Select
              label={t('partOrder.workOrderPick')}
              placeholder={t('partOrder.workOrderPlaceholder')}
              data={cars}
              value={workOrderId}
              onChange={setWorkOrderId}
              searchable
              required
            />
          )}
          <TextInput
            label={t('workOrder.part')}
            placeholder={t('workOrder.partNamePlaceholder')}
            required
            maxLength={200}
            data-autofocus
            {...bind('name')}
          />
          <Group grow align="start">
            <TextInput label={t('workOrder.skuOptional')} maxLength={60} {...bind('sku')} />
            <NumberInput label={t('workOrder.qty')} min={1} value={qty} onChange={setQty} />
          </Group>
          {target === 'car' && (
            <NumberInput label={t('workOrder.priceEur')} description={t('partOrder.priceHint')} required min={0} decimalScale={2} value={price} onChange={setPrice} />
          )}
          <SupplierInput value={form.supplier} onChange={(supplier) => setForm({ ...form, supplier })} />
          <ExpectedDateInput value={expectedOn} onChange={setExpectedOn} />
          <Button type="submit" loading={order.isPending} disabled={!ready}>
            {t('partOrder.order')}
          </Button>
        </Stack>
      </Form>
    </Modal>
  );
}
