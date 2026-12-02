import { Badge, Button, Card, Group, Menu, Modal, NumberInput, Stack, Switch, Table, Text, TextInput } from '@mantine/core';
import { useDebouncedValue, useDisclosure } from '@mantine/hooks';
import { IconDots, IconPlus, IconSearch } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/client';
import type { Part } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { LoadMore, PageHeader, QueryState } from '../components/common';
import { showError, showSuccess } from '../lib/errors';
import { formatMoney, toCents } from '../lib/format';
import { useList } from '../lib/useList';

type StockAction = { part: Part; kind: 'receive' | 'adjust' };

export function PartsPage() {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 250);
  const [lowStock, setLowStock] = useState(false);
  const list = useList<Part>('/parts', { q, lowStock: lowStock || undefined });
  const [newOpen, newModal] = useDisclosure();
  const [stockAction, setStockAction] = useState<StockAction | null>(null);

  return (
    <>
      <PageHeader title="Parts">
        {can('owner', 'advisor') && (
          <Button leftSection={<IconPlus size={16} />} onClick={newModal.open}>
            New part
          </Button>
        )}
      </PageHeader>
      <Group mb="md">
        <TextInput
          leftSection={<IconSearch size={16} />}
          placeholder="Search by SKU or name"
          style={{ flex: 1 }}
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
        />
        <Switch label="Only low stock" checked={lowStock} onChange={(e) => setLowStock(e.currentTarget.checked)} />
      </Group>
      <QueryState isLoading={list.isLoading} error={list.error}>
        <Card withBorder p={0}>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>SKU</Table.Th>
                <Table.Th>Name</Table.Th>
                <Table.Th ta="right">Price</Table.Th>
                <Table.Th ta="right">Cost</Table.Th>
                <Table.Th ta="right">In stock</Table.Th>
                {can('owner', 'advisor') && <Table.Th />}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {list.items.map((p) => (
                <Table.Tr key={p.id}>
                  <Table.Td ff="monospace">{p.sku}</Table.Td>
                  <Table.Td>{p.name}</Table.Td>
                  <Table.Td ta="right">{formatMoney(p.priceCents)}</Table.Td>
                  <Table.Td ta="right" c="dimmed">{formatMoney(p.costCents)}</Table.Td>
                  <Table.Td ta="right">
                    {p.qtyOnHand <= p.reorderLevel ? (
                      <Badge color="red" variant="light">{p.qtyOnHand} (reorder at {p.reorderLevel})</Badge>
                    ) : (
                      p.qtyOnHand
                    )}
                  </Table.Td>
                  {can('owner', 'advisor') && (
                    <Table.Td w={40}>
                      <Menu position="bottom-end">
                        <Menu.Target>
                          <Button variant="subtle" size="compact-sm" aria-label="Stock actions">
                            <IconDots size={16} />
                          </Button>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item onClick={() => setStockAction({ part: p, kind: 'receive' })}>Receive delivery</Menu.Item>
                          <Menu.Item onClick={() => setStockAction({ part: p, kind: 'adjust' })}>Adjust stock</Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  )}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {list.items.length === 0 && (
            <Text c="dimmed" ta="center" py="lg">
              No parts found
            </Text>
          )}
        </Card>
        <LoadMore {...list} />
      </QueryState>
      <NewPartModal key={String(newOpen)} opened={newOpen} onClose={newModal.close} />
      {stockAction && <StockModal key={stockAction.part.id + stockAction.kind} action={stockAction} onClose={() => setStockAction(null)} />}
    </>
  );
}

function NewPartModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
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
      showSuccess('Part created. Receive a delivery to add stock.');
      onClose();
    },
    onError: showError,
  });

  return (
    <Modal opened={opened} onClose={onClose} title="New part">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Stack>
          <TextInput label="SKU" required value={sku} onChange={(e) => setSku(e.currentTarget.value)} />
          <TextInput label="Name" required value={name} onChange={(e) => setName(e.currentTarget.value)} />
          <Group grow>
            <NumberInput label="Cost (€)" required min={0} decimalScale={2} value={cost} onChange={setCost} />
            <NumberInput label="Price (€)" required min={0} decimalScale={2} value={price} onChange={setPrice} />
          </Group>
          <NumberInput label="Reorder level" description="Flag as low stock at or below this" min={0} value={reorderLevel} onChange={setReorderLevel} />
          <Button type="submit" loading={create.isPending}>
            Create
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}

/** Receiving adds stock (and can update the unit cost); adjusting corrects it after a count, up or down. */
function StockModal({ action: { part, kind }, onClose }: { action: StockAction; onClose: () => void }) {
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
      showSuccess('Stock updated');
      onClose();
    },
    onError: showError,
  });

  return (
    <Modal opened onClose={onClose} title={`${kind === 'receive' ? 'Receive delivery' : 'Adjust stock'}: ${part.sku}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Stack>
          <Text size="sm">
            {part.name}: <b>{part.qtyOnHand}</b> in stock
          </Text>
          {kind === 'receive' ? (
            <>
              <NumberInput label="Quantity received" required min={1} value={qty} onChange={setQty} />
              <NumberInput label="Unit cost (€)" min={0} decimalScale={2} value={cost} onChange={setCost} />
            </>
          ) : (
            <NumberInput label="Change" description="Negative to remove (damaged, lost), positive to add" required value={qty} onChange={setQty} />
          )}
          <Button type="submit" loading={save.isPending} disabled={qty === '' || Number(qty) === 0}>
            Save
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
