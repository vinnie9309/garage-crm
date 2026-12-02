import { Button, Card, Grid, Group, Stack, Table, Text, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { api } from '../api/client';
import type { CustomerDetail } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, QueryState } from '../components/common';
import { CustomerFormModal, VehicleFormModal } from '../components/forms';
import { showError, showSuccess } from '../lib/errors';

export function CustomerPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editOpen, editModal] = useDisclosure();
  const [vehicleOpen, vehicleModal] = useDisclosure();

  const { data: customer, isLoading, error } = useQuery({
    queryKey: ['customer', id],
    queryFn: () => api.get<CustomerDetail>(`/customers/${id}`),
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/customers/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/customers'] });
      showSuccess('Customer deleted');
      navigate('/customers');
    },
    onError: showError, // 409 IN_USE while they still own vehicles
  });

  return (
    <QueryState isLoading={isLoading} error={error}>
      {customer && (
        <>
          <PageHeader title={customer.name}>
            {can('owner', 'advisor') && (
              <>
                <Button variant="default" leftSection={<IconPencil size={16} />} onClick={editModal.open}>
                  Edit
                </Button>
                <Button
                  variant="light"
                  color="red"
                  leftSection={<IconTrash size={16} />}
                  loading={remove.isPending}
                  onClick={() => window.confirm(`Delete ${customer.name}?`) && remove.mutate()}
                >
                  Delete
                </Button>
              </>
            )}
          </PageHeader>
          <Grid>
            <Grid.Col span={{ base: 12, md: 4 }}>
              <Card withBorder>
                <Stack gap="xs">
                  <Info label="Type" value={customer.type === 'company' ? 'Company' : 'Person'} />
                  <Info label="Phone" value={customer.phone} />
                  <Info label="Email" value={customer.email} />
                  {customer.type === 'company' && <Info label="VAT number" value={customer.vatNumber} />}
                  <Info label="Notes" value={customer.notes} />
                </Stack>
              </Card>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 8 }}>
              <Card withBorder>
                <Group justify="space-between" mb="sm">
                  <Title order={5}>Vehicles</Title>
                  {can('owner', 'advisor') && (
                    <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={vehicleModal.open}>
                      Add vehicle
                    </Button>
                  )}
                </Group>
                <Table highlightOnHover>
                  <Table.Tbody>
                    {customer.vehicles.map((v) => (
                      <Table.Tr key={v.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/vehicles/${v.id}`)}>
                        <Table.Td fw={600}>{v.plate}</Table.Td>
                        <Table.Td>{v.make} {v.model}</Table.Td>
                        <Table.Td>{v.year ?? ''}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
                {customer.vehicles.length === 0 && <Text c="dimmed">No vehicles yet</Text>}
              </Card>
            </Grid.Col>
          </Grid>
          <CustomerFormModal key={`edit-${customer.updatedAt}-${editOpen}`} opened={editOpen} onClose={editModal.close} customer={customer} />
          <VehicleFormModal key={`vehicle-${vehicleOpen}`} opened={vehicleOpen} onClose={vehicleModal.close} customerId={customer.id} />
        </>
      )}
    </QueryState>
  );
}

const Info = ({ label, value }: { label: string; value: string | null }) => (
  <div>
    <Text size="xs" c="dimmed">{label}</Text>
    <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{value || '—'}</Text>
  </div>
);
