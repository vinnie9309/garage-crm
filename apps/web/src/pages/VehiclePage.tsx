import { Anchor, Card, Grid, Stack, Table, Text, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { VehicleDetail, VehicleHistoryItem } from '../api/types';
import { AddButton, CarLabel, EditButton, Field, InfoField, PageHeader, QueryState, StatusBadge } from '../components/common';
import { NewWorkOrderModal, VehicleFormModal } from '../components/forms';
import { LinkRow, ScrollTable, SortTh, TextCell } from '../components/tables';
import { formatDate, formatKm } from '../lib/format';
import { type SortColumn, time, useSortedRows } from '../lib/sort';
import { useCan } from '../stores/auth';

export function VehiclePage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const can = useCan();
  const [editOpen, editModal] = useDisclosure();
  const [orderOpen, orderModal] = useDisclosure();

  const vehicle = useQuery({ queryKey: ['vehicle', id], queryFn: () => api.get<VehicleDetail>(`/vehicles/${id}`) });
  const v = vehicle.data;

  return (
    <QueryState isLoading={vehicle.isLoading} error={vehicle.error}>
      {v && (
        <>
          <PageHeader title={<CarLabel car={v} size="lg" />}>
            {can('owner', 'advisor') && (
              <>
                <EditButton onClick={editModal.open} />
                <AddButton onClick={orderModal.open}>{t('board.newWorkOrder')}</AddButton>
              </>
            )}
          </PageHeader>
          <Grid>
            <Grid.Col span={{ base: 12, md: 4 }}>
              <Card withBorder>
                <Stack gap="xs">
                  <Field label={t('vehicle.owner')}>
                    <Anchor component={Link} to={`/customers/${v.customer.id}`} fw={600}>{v.customer.name}</Anchor>
                    <Text size="sm">{[v.customer.phone, v.customer.email].filter(Boolean).join(' · ')}</Text>
                  </Field>
                  <InfoField label={t('fields.year')} value={v.year?.toString()} />
                  <InfoField label={t('fields.engine')} value={v.engine} />
                  <InfoField label={t('fields.vin')} value={v.vin} />
                  <InfoField label={t('fields.mileage')} value={formatKm(v.mileageKm)} />
                </Stack>
              </Card>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 8 }}>
              <History vehicleId={v.id} />
            </Grid.Col>
          </Grid>
          <VehicleFormModal key={`edit-${v.updatedAt}-${editOpen}`} opened={editOpen} onClose={editModal.close} customerId={v.customerId} vehicle={v} />
          <NewWorkOrderModal key={`wo-${v.updatedAt}-${orderOpen}`} opened={orderOpen} onClose={orderModal.close} vehicle={v} />
        </>
      )}
    </QueryState>
  );
}

const HISTORY_SORTS = {
  opened: { type: 'date', value: (wo) => time(wo.openedAt) },
} satisfies Record<string, SortColumn<VehicleHistoryItem>>;

/** The car's past and present work orders, newest first. */
function History({ vehicleId }: { vehicleId: string }) {
  const { t } = useTranslation();
  const history = useQuery({
    queryKey: ['vehicle', vehicleId, 'history'],
    queryFn: () => api.get<VehicleHistoryItem[]>(`/vehicles/${vehicleId}/history`),
  });
  const { rows, ...sorting } = useSortedRows(history.data, HISTORY_SORTS);
  return (
    <Card withBorder>
      <Title order={5} mb="sm">{t('vehicle.history')}</Title>
      <QueryState isLoading={history.isLoading} error={history.error}>
        <ScrollTable minWidth={480} highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>#</Table.Th>
              <SortTh column="opened" {...sorting}>{t('vehicle.opened')}</SortTh>
              <Table.Th>{t('vehicle.complaint')}</Table.Th>
              <Table.Th ta="right">{t('fields.mileage')}</Table.Th>
              <Table.Th>{t('fields.status')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((wo) => (
              <LinkRow key={wo.id} to={`/work-orders/${wo.id}`}>
                <Table.Td>{wo.number}</Table.Td>
                <Table.Td>{formatDate(wo.openedAt)}</Table.Td>
                <TextCell>
                  <Text size="sm" lineClamp={2}>{wo.complaint}</Text>
                </TextCell>
                <Table.Td ta="right">{formatKm(wo.mileageInKm)}</Table.Td>
                <Table.Td>
                  <StatusBadge kind="workOrder" status={wo.status} />
                </Table.Td>
              </LinkRow>
            ))}
          </Table.Tbody>
        </ScrollTable>
        {history.data?.length === 0 && <Text c="dimmed">{t('vehicle.noHistory')}</Text>}
      </QueryState>
    </Card>
  );
}
