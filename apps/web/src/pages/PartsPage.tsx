import { Badge, Button, Group, Menu, Modal, NumberInput, Stack, Switch, Table, Text, TextInput } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { Part } from '../api/types';
import { AddButton, Form, LoadMore, MoreButton, PageHeader, QueryState, SearchInput } from '../components/common';
import { SortTh, TableCard, TextCell } from '../components/tables';
import { showError, showSuccess } from '../lib/errors';
import { formatMoney, toCents } from '../lib/format';
import { sortParams, useSort } from '../lib/sort';
import { useList } from '../lib/useList';
import { useSearch } from '../lib/useSearch';
import { useCan } from '../stores/auth';

type StockAction = { part: Part; kind: 'receive' | 'adjust' };

/** How each column sorts; the API does the sorting, so every page follows it. */
const SORTS = { price: 'number', cost: 'number' } as const;

export function PartsPage() {
  const { t } = useTranslation();
  const can = useCan();
  const canEdit = can('owner', 'advisor');
  const { search, setSearch, q } = useSearch();
  const [lowStock, setLowStock] = useState(false);
  const sorting = useSort(SORTS);
  const list = useList<Part>('/parts', { q, lowStock: lowStock || undefined, ...sortParams(sorting.sort) });
  const [newOpen, newModal] = useDisclosure();
  const [stockAction, setStockAction] = useState<StockAction | null>(null);

  return (
    <>
      <PageHeader title={t('part.title')}>
        {canEdit && <AddButton onClick={newModal.open}>{t('part.new')}</AddButton>}
      </PageHeader>
      <Group mb="md">
        <SearchInput placeholder={t('part.search')} mb={0} style={{ flex: 1 }} value={search} onChange={setSearch} />
        <Switch label={t('part.lowStock')} checked={lowStock} onChange={(e) => setLowStock(e.currentTarget.checked)} />
      </Group>
      <QueryState isLoading={list.isLoading} error={list.error}>
        <TableCard minWidth={560} empty={list.items.length === 0 && t('part.none')}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('part.sku')}</Table.Th>
              <Table.Th>{t('part.name')}</Table.Th>
              <SortTh column="price" ta="right" {...sorting}>{t('part.price')}</SortTh>
              <SortTh column="cost" ta="right" {...sorting}>{t('part.cost')}</SortTh>
              <Table.Th ta="right">{t('part.inStock')}</Table.Th>
              {canEdit && <Table.Th />}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.items.map((p) => (
              <Table.Tr key={p.id}>
                <Table.Td ff="monospace">{p.sku}</Table.Td>
                <TextCell>{p.name}</TextCell>
                <Table.Td ta="right">{formatMoney(p.priceCents)}</Table.Td>
                <Table.Td ta="right" c="dimmed">{formatMoney(p.costCents)}</Table.Td>
                <Table.Td ta="right"><StockLevel part={p} /></Table.Td>
                {canEdit && (
                  <Table.Td w={40}>
                    <StockMenu onPick={(kind) => setStockAction({ part: p, kind })} />
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </TableCard>
        <LoadMore {...list} />
      </QueryState>
      <NewPartModal key={String(newOpen)} opened={newOpen} onClose={newModal.close} />
      {stockAction && <StockModal key={stockAction.part.id + stockAction.kind} action={stockAction} onClose={() => setStockAction(null)} />}
    </>
  );
}

/** The quantity in stock, flagged red once it is at or below the reorder level. */
function StockLevel({ part }: { part: Part }) {
  const { t } = useTranslation();
  if (part.qtyOnHand > part.reorderLevel) return part.qtyOnHand;
  return <Badge color="red" variant="light">{t('part.reorderAt', { qty: part.qtyOnHand, level: part.reorderLevel })}</Badge>;
}

function StockMenu({ onPick }: { onPick: (kind: StockAction['kind']) => void }) {
  const { t } = useTranslation();
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <MoreButton aria-label={t('part.actions')} />
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={() => onPick('receive')}>{t('part.receive')}</Menu.Item>
        <Menu.Item onClick={() => onPick('adjust')}>{t('part.adjust')}</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

function NewPartModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [cost, setCost] = useState<number | string>('');
  const [price, setPrice] = useState<number | string>('');
  const [reorderLevel, setReorderLevel] = useState<number | string>(0);

  const create = useMutation({
    mutationFn: () =>
      api.post('/parts', { sku, name, costCents: toCents(Number(cost)), priceCents: toCents(Number(price)), reorderLevel: Number(reorderLevel) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/parts'] });
      showSuccess(t('part.created'));
      onClose();
    },
    onError: showError,
  });

  return (
    <Modal opened={opened} onClose={onClose} title={t('part.new')}>
      <Form onSubmit={() => create.mutate()}>
        <Stack>
          <TextInput label={t('part.sku')} required value={sku} onChange={(e) => setSku(e.currentTarget.value)} />
          <TextInput label={t('part.name')} required value={name} onChange={(e) => setName(e.currentTarget.value)} />
          <Group grow>
            <NumberInput label={t('part.costEur')} required min={0} decimalScale={2} value={cost} onChange={setCost} />
            <NumberInput label={t('part.priceEur')} required min={0} decimalScale={2} value={price} onChange={setPrice} />
          </Group>
          <NumberInput label={t('part.reorderLevel')} description={t('part.reorderHint')} min={0} value={reorderLevel} onChange={setReorderLevel} />
          <Button type="submit" loading={create.isPending}>
            {t('common.create')}
          </Button>
        </Stack>
      </Form>
    </Modal>
  );
}

/** Receiving adds stock (and can update the unit cost); adjusting corrects it after a count, up or down. */
function StockModal({ action: { part, kind }, onClose }: { action: StockAction; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [qty, setQty] = useState<number | string>(kind === 'receive' ? 1 : '');
  const [cost, setCost] = useState<number | string>(part.costCents / 100);

  const save = useMutation({
    mutationFn: () =>
      kind === 'receive'
        ? api.post(`/parts/${part.id}/receive`, { qty: Number(qty), costCents: toCents(Number(cost)) })
        : api.post(`/parts/${part.id}/adjust`, { qtyDelta: Number(qty) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/parts'] });
      showSuccess(t('part.stockUpdated'));
      onClose();
    },
    onError: showError,
  });

  return (
    <Modal opened onClose={onClose} title={t('part.stockTitle', { action: t(`part.${kind}`), sku: part.sku })}>
      <Form onSubmit={() => save.mutate()}>
        <Stack>
          <Text size="sm">
            <Trans i18nKey="part.inStockNow" values={{ name: part.name, qty: part.qtyOnHand }} components={{ b: <b /> }} />
          </Text>
          {kind === 'receive' ? (
            <>
              <NumberInput label={t('part.qtyReceived')} required min={1} value={qty} onChange={setQty} />
              <NumberInput label={t('part.unitCostEur')} min={0} decimalScale={2} value={cost} onChange={setCost} />
            </>
          ) : (
            <NumberInput label={t('part.change')} description={t('part.changeHint')} required value={qty} onChange={setQty} />
          )}
          <Button type="submit" loading={save.isPending} disabled={qty === '' || Number(qty) === 0}>
            {t('common.save')}
          </Button>
        </Stack>
      </Form>
    </Modal>
  );
}
