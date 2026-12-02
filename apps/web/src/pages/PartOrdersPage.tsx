import { ActionIcon, Anchor, Autocomplete, Badge, Button, Card, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Table, Tabs, Text, TextInput } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api, query } from '../api/client';
import type { Page, PartOrder, WorkOrderListItem, WorkOrderStatus } from '../api/types';
import { PageHeader, QueryState } from '../components/common';
import { OrderDetails, OrderForm, ReceivedButton, useSupplierNames } from '../components/partOrders';
import { showError } from '../lib/errors';
import { carLabel, STATUS_COLORS, toCents } from '../lib/format';

type Tab = 'needed' | 'ordered';
const TABS: Tab[] = ['needed', 'ordered'];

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
  const rows = lists[tab] ?? [];
  const columns = tab === 'needed' ? 5 : 6;

  return (
    <>
      <PageHeader title={t('partOrder.title')}>
        <Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>
          {t('partOrder.new')}
        </Button>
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
        <Card withBorder p={0}>
          <Table.ScrollContainer minWidth={640}>
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('workOrder.part')}</Table.Th>
                  <Table.Th ta="right">{t('workOrder.qty')}</Table.Th>
                  <Table.Th>{t('partOrder.vehicle')}</Table.Th>
                  <Table.Th>{t('partOrder.workOrder')}</Table.Th>
                  {tab === 'ordered' && <Table.Th>{t('partOrder.supplier')} · {t('partOrder.expected')}</Table.Th>}
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((l) => (
                  <Fragment key={l.id}>
                    <Table.Tr>
                      <Table.Td>
                        {l.name} {l.sku && <Text span size="xs" c="dimmed">{l.sku}</Text>}
                      </Table.Td>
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
                        {!l.workOrder ? (
                          <ShopOrderActions order={l} />
                        ) : tab === 'ordered' ? (
                          <ReceivedButton workOrderId={l.workOrder.id} lineId={l.id} />
                        ) : (
                          ordering !== l.id && (
                            <Button size="xs" variant="default" onClick={() => setOrdering(l.id)}>
                              {t('partOrder.order')}
                            </Button>
                          )
                        )}
                      </Table.Td>
                    </Table.Tr>
                    {ordering === l.id && tab === 'needed' && l.workOrder && (
                      <Table.Tr bg="var(--mantine-color-gray-0)">
                        <Table.Td colSpan={columns}>
                          <OrderForm workOrderId={l.workOrder.id} line={l} onDone={() => setOrdering(null)} />
                        </Table.Td>
                      </Table.Tr>
                    )}
                  </Fragment>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {rows.length === 0 && (
            <Text c="dimmed" ta="center" py="lg">
              {tab === 'needed' ? t('partOrder.noneNeeded') : t('partOrder.noneOrdered')}
            </Text>
          )}
        </Card>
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
      <ActionIcon
        variant="subtle"
        color="red"
        aria-label={t('partOrder.cancel')}
        loading={cancel.isPending}
        onClick={() => window.confirm(t('partOrder.confirmCancel', { name: order.name })) && cancel.mutate()}
      >
        <IconTrash size={16} />
      </ActionIcon>
    </Group>
  );
}

const IN_REPAIR: WorkOrderStatus[] = ['approved', 'in_progress', 'waiting'];

/**
 * Records a part that has been ordered: for a car in repair (it goes onto that
 * work order and the customer's bill), or for the shop itself.
 */
function NewOrderModal({ onClose, onOrdered }: { onClose: () => void; onOrdered: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const suppliers = useSupplierNames();
  const [target, setTarget] = useState<'car' | 'shop'>('car');
  const [workOrderId, setWorkOrderId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', sku: '', supplier: '' });
  const [qty, setQty] = useState<number | string>(1);
  const [price, setPrice] = useState<number | string>('');
  const [expectedOn, setExpectedOn] = useState<string | null>(null);

  // The same lists the board shows, so they're usually cached already.
  const repairs = useQueries({
    queries: IN_REPAIR.map((status) => ({
      queryKey: ['work-orders', { status }],
      queryFn: () => api.get<Page<WorkOrderListItem>>(`/work-orders${query({ status, limit: 100 })}`),
    })),
  });
  const cars = repairs
    .flatMap((r) => r.data?.items ?? [])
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
      <form
        onSubmit={(e) => {
          e.preventDefault();
          order.mutate();
        }}
      >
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
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.currentTarget.value })}
          />
          <Group grow align="start">
            <TextInput label={t('workOrder.skuOptional')} maxLength={60} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.currentTarget.value })} />
            <NumberInput label={t('workOrder.qty')} min={1} value={qty} onChange={setQty} />
          </Group>
          {target === 'car' && (
            <NumberInput label={t('workOrder.priceEur')} description={t('partOrder.priceHint')} required min={0} decimalScale={2} value={price} onChange={setPrice} />
          )}
          <Autocomplete
            label={t('partOrder.supplier')}
            placeholder={t('partOrder.supplierPlaceholder')}
            data={suppliers}
            maxLength={200}
            value={form.supplier}
            onChange={(supplier) => setForm({ ...form, supplier })}
          />
          <DateInput label={t('partOrder.expectedOptional')} value={expectedOn} onChange={setExpectedOn} valueFormat="DD MMM YYYY" clearable />
          <Button type="submit" loading={order.isPending} disabled={!ready}>
            {t('partOrder.order')}
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
