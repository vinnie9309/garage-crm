import { Anchor, Button, Card, Grid, Stack, Table, Text, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconPencil, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api/client';
import type { VehicleDetail, VehicleHistoryItem } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, QueryState, StatusBadge } from '../components/common';
import { VehicleFormModal } from '../components/forms';
import { formatDate, formatKm, WORK_ORDER_STATUS } from '../lib/format';
import { NewWorkOrderModal } from './BoardPage';

export function VehiclePage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [editOpen, editModal] = useDisclosure();
  const [orderOpen, orderModal] = useDisclosure();

  const vehicle = useQuery({ queryKey: ['vehicle', id], queryFn: () => api.get<VehicleDetail>(`/vehicles/${id}`) });
  const history = useQuery({
    queryKey: ['vehicle', id, 'history'],
    queryFn: () => api.get<VehicleHistoryItem[]>(`/vehicles/${id}/history`),
  });
  const v = vehicle.data;

  return (
    <QueryState isLoading={vehicle.isLoading} error={vehicle.error}>
      {v && (
        <>
          <PageHeader title={`${v.plate} · ${v.make} ${v.model}`}>
            {can('owner', 'advisor') && (
              <>
                <Button variant="default" leftSection={<IconPencil size={16} />} onClick={editModal.open}>
                  Edit
                </Button>
                <Button leftSection={<IconPlus size={16} />} onClick={orderModal.open}>
                  New work order
                </Button>
              </>
            )}
          </PageHeader>
          <Grid>
            <Grid.Col span={{ base: 12, md: 4 }}>
              <Card withBorder>
                <Stack gap="xs">
                  <div>
                    <Text size="xs" c="dimmed">Owner</Text>
                    <Anchor component={Link} to={`/customers/${v.customer.id}`} fw={600}>{v.customer.name}</Anchor>
                    <Text size="sm">{[v.customer.phone, v.customer.email].filter(Boolean).join(' · ')}</Text>
                  </div>
                  <Info label="Year" value={v.year?.toString()} />
                  <Info label="Engine" value={v.engine} />
                  <Info label="VIN" value={v.vin} />
                  <Info label="Mileage" value={formatKm(v.mileageKm)} />
                </Stack>
              </Card>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 8 }}>
              <Card withBorder>
                <Title order={5} mb="sm">Service history</Title>
                <QueryState isLoading={history.isLoading} error={history.error}>
                  <Table highlightOnHover>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>#</Table.Th>
                        <Table.Th>Opened</Table.Th>
                        <Table.Th>Complaint</Table.Th>
                        <Table.Th ta="right">Mileage</Table.Th>
                        <Table.Th>Status</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {history.data?.map((wo) => (
                        <Table.Tr key={wo.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/work-orders/${wo.id}`)}>
                          <Table.Td>{wo.number}</Table.Td>
                          <Table.Td>{formatDate(wo.openedAt)}</Table.Td>
                          <Table.Td>
                            <Text size="sm" lineClamp={1}>{wo.complaint}</Text>
                          </Table.Td>
                          <Table.Td ta="right">{formatKm(wo.mileageInKm)}</Table.Td>
                          <Table.Td>
                            <StatusBadge status={wo.status} map={WORK_ORDER_STATUS} />
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                  {history.data?.length === 0 && <Text c="dimmed">No work orders yet</Text>}
                </QueryState>
              </Card>
            </Grid.Col>
          </Grid>
          <VehicleFormModal key={`edit-${v.updatedAt}-${editOpen}`} opened={editOpen} onClose={editModal.close} customerId={v.customerId} vehicle={v} />
          <NewWorkOrderModal key={`wo-${orderOpen}`} opened={orderOpen} onClose={orderModal.close} vehicleId={v.id} />
        </>
      )}
    </QueryState>
  );
}

const Info = ({ label, value }: { label: string; value: string | null | undefined }) => (
  <div>
    <Text size="xs" c="dimmed">{label}</Text>
    <Text size="sm">{value || '—'}</Text>
  </div>
);
