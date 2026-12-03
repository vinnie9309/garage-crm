import { ActionIcon, Badge, Button, Group, Menu, Modal, Stack, Switch, Table, Text } from '@mantine/core';
import { IconPencil } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { Part } from '../api/types';
import { AddButton, Form, LoadMore, MoreButton, PageHeader, QueryState, SearchInput } from '../components/common';
import { NumberInput, TextInput } from '../components/inputs';
import { SortTh, TableCard, TextCell } from '../components/tables';
import { showError, showSuccess } from '../lib/errors';
import { formatMoney, toCents } from '../lib/format';
import { sortParams, useSort } from '../lib/sort';
import { useList } from '../lib/useList';
import { useSearch } from '../lib/useSearch';
import { useKeepsStock, useSetKeepsStock } from '../lib/useShop';
import { useCan } from '../stores/auth';

type StockAction = { part: Part; kind: 'receive' | 'adjust' };

/** How each column sorts; the API does the sorting, so every page follows it. */
const SORTS = { price: 'number', cost: 'number' } as const;

/**
 * The parts catalogue. Where the shop keeps stock it shows cost and stock levels with
 * the stock operations; otherwise it is a price list, offered when parts are added.
 */
export function PartsPage() {
  const { t } = useTranslation();
  const can = useCan();
  const canEdit = can('owner', 'advisor');
  const keepsStock = useKeepsStock();
  const setKeepsStock = useSetKeepsStock();
  const { search, setSearch, q } = useSearch();
  const [lowStock, setLowStock] = useState(false);
  const sorting = useSort(SORTS);
  const list = useList<Part>('/parts', { q, lowStock: (keepsStock && lowStock) || undefined, ...sortParams(sorting.sort) });
  // null: closed; 'new': adding a part; a part: editing it.
  const [editing, setEditing] = useState<Part | 'new' | null>(null);
  const [stockAction, setStockAction] = useState<StockAction | null>(null);

  return (
    <>
      <PageHeader title={t('part.title')}>
        {can('owner') && (
          <Switch
            label={t('part.keepsStock')}
            checked={keepsStock}
            disabled={setKeepsStock.isPending}
            onChange={(e) => setKeepsStock.mutate(e.currentTarget.checked)}
          />
        )}
        {/* Without stock, parts are typed on the work order; the catalogue only grows where stock is kept. */}
        {canEdit && keepsStock && <AddButton onClick={() => setEditing('new')}>{t('part.new')}</AddButton>}
      </PageHeader>
      <Group mb="md">
        <SearchInput placeholder={t('part.search')} mb={0} style={{ flex: 1 }} value={search} onChange={setSearch} />
        {keepsStock && <Switch label={t('part.lowStock')} checked={lowStock} onChange={(e) => setLowStock(e.currentTarget.checked)} />}
      </Group>
      <QueryState isLoading={list.isLoading} error={list.error}>
        <TableCard minWidth={560} empty={list.items.length === 0 && t('part.none')}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('part.sku')}</Table.Th>
              <Table.Th>{t('part.name')}</Table.Th>
              <SortTh column="price" ta="right" {...sorting}>{t('part.price')}</SortTh>
              {keepsStock && <SortTh column="cost" ta="right" {...sorting}>{t('part.cost')}</SortTh>}
              {keepsStock && <Table.Th ta="right">{t('part.inStock')}</Table.Th>}
              {canEdit && <Table.Th />}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.items.map((p) => (
              <Table.Tr key={p.id}>
                <Table.Td ff="monospace">{p.sku}</Table.Td>
                <TextCell>{p.name}</TextCell>
                <Table.Td ta="right">{formatMoney(p.priceCents)}</Table.Td>
                {keepsStock && <Table.Td ta="right" c="dimmed">{formatMoney(p.costCents)}</Table.Td>}
                {keepsStock && <Table.Td ta="right"><StockLevel part={p} /></Table.Td>}
                {canEdit && (
                  <Table.Td w={80}>
                    <Group gap={4} wrap="nowrap" justify="flex-end">
                      <ActionIcon variant="subtle" onClick={() => setEditing(p)} aria-label={t('common.edit')}>
                        <IconPencil size={16} />
                      </ActionIcon>
                      {keepsStock && <StockMenu onPick={(kind) => setStockAction({ part: p, kind })} />}
                    </Group>
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </TableCard>
        <LoadMore {...list} />
      </QueryState>
      {editing && <PartModal part={editing === 'new' ? null : editing} keepsStock={keepsStock} onClose={() => setEditing(null)} />}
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

/** Adds a part to the catalogue, or edits one. Cost and the reorder level only matter where the shop keeps stock. */
function PartModal({ part, keepsStock, onClose }: { part: Part | null; keepsStock: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [sku, setSku] = useState(part?.sku ?? '');
  const [name, setName] = useState(part?.name ?? '');
  const [cost, setCost] = useState<number | string>(part ? part.costCents / 100 : '');
  const [price, setPrice] = useState<number | string>(part ? part.priceCents / 100 : '');
  const [reorderLevel, setReorderLevel] = useState<number | string>(part?.reorderLevel ?? 0);

  const save = useMutation({
    mutationFn: () => {
      const fields = { sku, name, priceCents: toCents(Number(price)) };
      const stockFields = { costCents: toCents(Number(cost)), reorderLevel: Number(reorderLevel) };
      if (part) return api.patch(`/parts/${part.id}`, { ...fields, ...(keepsStock && stockFields) });
      return api.post('/parts', { ...fields, ...(keepsStock ? stockFields : { costCents: 0 }) });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/parts'] });
      showSuccess(part ? t('part.saved') : keepsStock ? t('part.created') : t('part.createdNoStock'));
      onClose();
    },
    onError: showError,
  });

  return (
    <Modal opened onClose={onClose} title={part ? t('part.edit') : t('part.new')}>
      <Form onSubmit={() => save.mutate()}>
        <Stack>
          <TextInput label={t('part.sku')} required value={sku} onChange={(e) => setSku(e.currentTarget.value)} />
          <TextInput label={t('part.name')} required value={name} onChange={(e) => setName(e.currentTarget.value)} />
          <Group grow>
            {keepsStock && <NumberInput label={t('part.costEur')} required min={0} decimalScale={2} value={cost} onChange={setCost} />}
            <NumberInput label={t('part.priceEur')} required min={0} decimalScale={2} value={price} onChange={setPrice} />
          </Group>
          {keepsStock && (
            <NumberInput label={t('part.reorderLevel')} description={t('part.reorderHint')} min={0} value={reorderLevel} onChange={setReorderLevel} />
          )}
          <Button type="submit" loading={save.isPending}>
            {part ? t('common.save') : t('common.create')}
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
