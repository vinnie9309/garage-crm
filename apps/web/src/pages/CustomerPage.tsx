import { Button, Card, Grid, Group, Stack, Table, Text, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { CustomerDetail } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { PageHeader, QueryState } from '../components/common';
import { CustomerFormModal, VehicleFormModal } from '../components/forms';
import { showError, showSuccess } from '../lib/errors';
import { carName } from '../lib/format';

export function CustomerPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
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
      showSuccess(t('customer.deleted'));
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
                  {t('common.edit')}
                </Button>
                <Button
                  variant="light"
                  color="red"
                  leftSection={<IconTrash size={16} />}
                  loading={remove.isPending}
                  onClick={() => window.confirm(t('customer.confirmDelete', { name: customer.name })) && remove.mutate()}
                >
                  {t('common.delete')}
                </Button>
              </>
            )}
          </PageHeader>
          <Grid>
            <Grid.Col span={{ base: 12, md: 4 }}>
              <Card withBorder>
                <Stack gap="xs">
                  <Info label={t('fields.type')} value={t(`customer.${customer.type}`)} />
                  <Info label={t('fields.phone')} value={customer.phone} />
                  <Info label={t('fields.email')} value={customer.email} />
                  {customer.type === 'company' && <Info label={t('fields.vatNumber')} value={customer.vatNumber} />}
                  <Info label={t('fields.notes')} value={customer.notes} />
                </Stack>
              </Card>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 8 }}>
              <Card withBorder>
                <Group justify="space-between" mb="sm">
                  <Title order={5}>{t('customer.vehicles')}</Title>
                  {can('owner', 'advisor') && (
                    <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={vehicleModal.open}>
                      {t('vehicle.add')}
                    </Button>
                  )}
                </Group>
                <Table.ScrollContainer minWidth={480}>
                  <Table highlightOnHover>
                    <Table.Tbody>
                      {customer.vehicles.map((v) => (
                        <Table.Tr key={v.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/vehicles/${v.id}`)}>
                          <Table.Td fw={600}>{v.plate ?? '—'}</Table.Td>
                          <Table.Td>{carName(v)}</Table.Td>
                          <Table.Td>{v.year ?? ''}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
                {customer.vehicles.length === 0 && <Text c="dimmed">{t('customer.noVehicles')}</Text>}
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
