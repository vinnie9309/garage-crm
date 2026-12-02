import { Badge, Button, Card, Group, Modal, ScrollArea, SimpleGrid, Stack, Text, Textarea, NumberInput, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, query } from '../api/client';
import type { Page, WorkOrder, WorkOrderListItem, WorkOrderStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, QueryState } from '../components/common';
import { VehiclePicker } from '../components/pickers';
import { showError } from '../lib/errors';
import { formatDate, WORK_ORDER_STATUS } from '../lib/format';

/** The open stages of a job, left to right. Invoiced and cancelled jobs leave the board. */
const COLUMNS: WorkOrderStatus[] = ['draft', 'approved', 'in_progress', 'done'];

/**
 * The job board: every open work order, one column per status. Mechanics see
 * only the jobs they have labour lines on (the API filters that).
 */
export function BoardPage() {
  const { can } = useAuth();
  const [newOpen, newModal] = useDisclosure();

  return (
    <>
      <PageHeader title="Job board">
        {can('owner', 'advisor') && (
          <Button leftSection={<IconPlus size={16} />} onClick={newModal.open}>
            New work order
          </Button>
        )}
      </PageHeader>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
        {COLUMNS.map((status) => (
          <Column key={status} status={status} />
        ))}
      </SimpleGrid>
      <NewWorkOrderModal opened={newOpen} onClose={newModal.close} />
    </>
  );
}

function Column({ status }: { status: WorkOrderStatus }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['work-orders', { status }],
    queryFn: () => api.get<Page<WorkOrderListItem>>(`/work-orders${query({ status, limit: 100 })}`),
  });
  const { label, color } = WORK_ORDER_STATUS[status];

  return (
    <Card withBorder bg="gray.0" p="sm">
      <Group justify="space-between" mb="sm">
        <Title order={5}>{label}</Title>
        <Badge color={color} variant="light">
          {data ? data.items.length + (data.nextCursor ? '+' : '') : '…'}
        </Badge>
      </Group>
      <QueryState isLoading={isLoading} error={error}>
        <ScrollArea.Autosize mah="calc(100vh - 200px)">
          <Stack gap="xs">
            {data?.items.map((wo) => (
              <Card key={wo.id} component={Link} to={`/work-orders/${wo.id}`} withBorder p="sm" shadow="xs">
                <Group justify="space-between" gap="xs">
                  <Text fw={600}>#{wo.number}</Text>
                  <Text size="xs" c="dimmed">
                    {formatDate(wo.openedAt)}
                  </Text>
                </Group>
                <Text size="sm" fw={500}>
                  {wo.vehicle.plate} · {wo.vehicle.make} {wo.vehicle.model}
                </Text>
                <Text size="sm" c="dimmed" lineClamp={2}>
                  {wo.complaint}
                </Text>
              </Card>
            ))}
            {data?.items.length === 0 && (
              <Text size="sm" c="dimmed" ta="center" py="md">
                Nothing here
              </Text>
            )}
          </Stack>
        </ScrollArea.Autosize>
      </QueryState>
    </Card>
  );
}

/** Opens a draft work order for a vehicle, then goes to it. */
export function NewWorkOrderModal({ opened, onClose, vehicleId: presetVehicleId }: {
  opened: boolean;
  onClose: () => void;
  vehicleId?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [vehicleId, setVehicleId] = useState<string | null>(presetVehicleId ?? null);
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
    <Modal opened={opened} onClose={onClose} title="New work order">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Stack>
          {!presetVehicleId && <VehiclePicker value={vehicleId} onChange={setVehicleId} required />}
          <Textarea label="Customer's complaint" placeholder="e.g. Squeaking from the front when braking" required autosize minRows={3} value={complaint} onChange={(e) => setComplaint(e.currentTarget.value)} />
          <NumberInput label="Mileage (km)" min={0} thousandSeparator=" " value={mileage} onChange={setMileage} />
          <Button type="submit" loading={create.isPending} disabled={!vehicleId || !complaint.trim()}>
            Open work order
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
