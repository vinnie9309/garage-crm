import { Anchor, Badge, Button, Card, Modal, Stack, Table, Tabs, Text, Textarea, TextInput, NumberInput } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { api, query } from '../api/client';
import type { Page, Vehicle, WorkOrder, WorkOrderListItem, WorkOrderStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, QueryState, StatusBadge } from '../components/common';
import { VehicleFormModal } from '../components/forms';
import { VehiclePicker } from '../components/pickers';
import { showError } from '../lib/errors';
import { carName, formatDate, STATUS_COLORS } from '../lib/format';

/** The open stages of a job, in order. Invoiced and cancelled jobs leave this page. */
const OPEN: WorkOrderStatus[] = ['draft', 'approved', 'in_progress', 'waiting', 'done'];
const NOWRAP = { whiteSpace: 'nowrap' } as const;

/**
 * Current jobs: every open work order in one table, with a tab per status.
 * Each status is fetched separately (up to 100 each, far more than a shop has
 * open at once), so every tab can show its count. Mechanics see only the jobs
 * they have labour lines on (the API filters that).
 */
export function BoardPage() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [newOpen, newModal] = useDisclosure();
  const [tab, setTab] = useState<'all' | WorkOrderStatus>('all');
  const [search, setSearch] = useState('');

  const results = useQueries({
    queries: OPEN.map((status) => ({
      queryKey: ['work-orders', { status }],
      queryFn: () => api.get<Page<WorkOrderListItem>>(`/work-orders${query({ status, limit: 100 })}`),
    })),
  });
  const pages = Object.fromEntries(OPEN.map((status, i) => [status, results[i].data])) as Record<WorkOrderStatus, Page<WorkOrderListItem> | undefined>;
  const count = (status: WorkOrderStatus) => (pages[status] ? pages[status].items.length + (pages[status].nextCursor ? '+' : '') : '…');
  const total = results.every((r) => r.data) ? results.reduce((sum, r) => sum + r.data!.items.length, 0) : '…';

  const needle = search.trim().toLowerCase();
  const rows = (tab === 'all' ? OPEN : [tab])
    .flatMap((status) => pages[status]?.items ?? [])
    .filter((wo) =>
      !needle ||
      [String(wo.number), wo.vehicle.plate, wo.vehicle.make, wo.vehicle.model, wo.complaint].some((s) => s?.toLowerCase().includes(needle)),
    )
    .sort((a, b) => b.number - a.number); // newest first

  return (
    <>
      <PageHeader title={t('board.title')}>
        {can('owner', 'advisor') && (
          <Button leftSection={<IconPlus size={16} />} onClick={newModal.open}>
            {t('board.newWorkOrder')}
          </Button>
        )}
      </PageHeader>
      <Tabs value={tab} onChange={(v) => setTab((v ?? 'all') as typeof tab)} mb="md">
        <Tabs.List>
          <Tabs.Tab value="all" rightSection={<Badge variant="light" color="gray">{total}</Badge>}>
            {t('board.all')}
          </Tabs.Tab>
          {OPEN.map((status) => (
            <Tabs.Tab key={status} value={status} rightSection={<Badge variant="light" color={STATUS_COLORS.workOrder[status]}>{count(status)}</Badge>}>
              {t(`status.workOrder.${status}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      <TextInput
        leftSection={<IconSearch size={16} />}
        placeholder={t('board.search')}
        mb="md"
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
      />
      <QueryState isLoading={results.some((r) => r.isLoading)} error={results.find((r) => r.error)?.error}>
        <Card withBorder p={0}>
          <Table.ScrollContainer minWidth={720}>
            <Table highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>№</Table.Th>
                  <Table.Th style={NOWRAP}>{t('fields.plate')}</Table.Th>
                  <Table.Th>{t('fields.vehicle')}</Table.Th>
                  <Table.Th>{t('board.complaintCol')}</Table.Th>
                  <Table.Th>{t('fields.status')}</Table.Th>
                  <Table.Th>{t('board.opened')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((wo) => (
                  <Table.Tr key={wo.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/work-orders/${wo.id}`)}>
                    <Table.Td fw={600}>{wo.number}</Table.Td>
                    <Table.Td fw={500} style={NOWRAP}>{wo.vehicle.plate ?? '—'}</Table.Td>
                    <Table.Td>{carName(wo.vehicle)}</Table.Td>
                    <Table.Td w="100%" maw={0}>{/* takes the leftover width; long complaints end in … */}
                      <Text size="sm" truncate>{wo.complaint}</Text>
                      {wo.waitingReason && <Text size="xs" c="yellow.8" truncate>{t('workOrder.waitingNote', { reason: wo.waitingReason })}</Text>}
                    </Table.Td>
                    <Table.Td style={NOWRAP}>
                      <StatusBadge kind="workOrder" status={wo.status} />
                    </Table.Td>
                    <Table.Td c="dimmed" style={NOWRAP}>{formatDate(wo.openedAt)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {rows.length === 0 && (
            <Text c="dimmed" ta="center" py="lg">
              {t('board.empty')}
            </Text>
          )}
        </Card>
      </QueryState>
      <NewWorkOrderModal opened={newOpen} onClose={newModal.close} />
    </>
  );
}

/** Opens a draft work order for a vehicle, then goes to it. */
export function NewWorkOrderModal({ opened, onClose, vehicleId: presetVehicleId }: {
  opened: boolean;
  onClose: () => void;
  vehicleId?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [vehicleId, setVehicleId] = useState<string | null>(presetVehicleId ?? null);
  const [addedVehicle, setAddedVehicle] = useState<Vehicle>();
  const [vehicleFormOpen, vehicleForm] = useDisclosure();
  const [complaint, setComplaint] = useState('');
  const [mileage, setMileage] = useState<number | string>('');

  const create = useMutation({
    mutationFn: () =>
      api.post<WorkOrder>('/work-orders', {
        vehicleId,
        complaint,
        mileageInKm: mileage === '' ? null : Number(mileage),
      }),
    onSuccess: (wo) => {
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      onClose();
      navigate(`/work-orders/${wo.id}`);
    },
    onError: showError,
  });

  return (
    <Modal opened={opened} onClose={onClose} title={t('board.newWorkOrder')}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Stack>
          {!presetVehicleId && (
            <>
              <VehiclePicker value={vehicleId} onChange={setVehicleId} selected={addedVehicle} required />
              <Anchor component="button" type="button" size="sm" ta="left" mt={-8} onClick={vehicleForm.open}>
                {t('board.newVehicle')}
              </Anchor>
            </>
          )}
          <Textarea label={t('board.complaint')} placeholder={t('board.complaintPlaceholder')} autosize minRows={3} value={complaint} onChange={(e) => setComplaint(e.currentTarget.value)} />
          <NumberInput label={t('fields.mileageKm')} min={0} thousandSeparator=" " value={mileage} onChange={setMileage} />
          <Button type="submit" loading={create.isPending} disabled={!vehicleId}>
            {t('board.open')}
          </Button>
        </Stack>
      </form>
      <VehicleFormModal
        key={String(vehicleFormOpen)}
        opened={vehicleFormOpen}
        onClose={vehicleForm.close}
        onSaved={(v) => {
          setAddedVehicle(v);
          setVehicleId(v.id);
        }}
      />
    </Modal>
  );
}
