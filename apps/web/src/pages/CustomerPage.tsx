import { Button, Card, Grid, Group, Stack, Table, Text, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { CustomerDetail } from '../api/types';
import { EditButton, InfoField, PageHeader, Plate, QueryState } from '../components/common';
import { CustomerFormModal, VehicleFormModal } from '../components/forms';
import { LinkRow, ScrollTable } from '../components/tables';
import { confirmDanger } from '../lib/confirm';
import { showError, showSuccess } from '../lib/errors';
import { carName } from '../lib/format';
import { useCan } from '../stores/auth';

export function CustomerPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const can = useCan();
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
                <EditButton onClick={editModal.open} />
                <Button
                  variant="light"
                  color="red"
                  leftSection={<IconTrash size={16} />}
                  loading={remove.isPending}
                  onClick={() =>
                    confirmDanger({
                      message: t('customer.confirmDelete', { name: customer.name }),
                      confirmLabel: t('common.delete'),
                      onConfirm: () => remove.mutate(),
                    })
                  }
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
                  <InfoField label={t('fields.type')} value={t(`customer.${customer.type}`)} />
                  <InfoField label={t('fields.phone')} value={customer.phone} />
                  <InfoField label={t('fields.email')} value={customer.email} />
                  {customer.type === 'company' && <InfoField label={t('fields.vatNumber')} value={customer.vatNumber} />}
                  <InfoField label={t('fields.notes')} value={customer.notes} />
                </Stack>
              </Card>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 8 }}>
              <OwnedVehicles vehicles={customer.vehicles} onAdd={vehicleModal.open} />
            </Grid.Col>
          </Grid>
          <CustomerFormModal key={`edit-${customer.updatedAt}-${editOpen}`} opened={editOpen} onClose={editModal.close} customer={customer} />
          <VehicleFormModal key={`vehicle-${vehicleOpen}`} opened={vehicleOpen} onClose={vehicleModal.close} customerId={customer.id} />
        </>
      )}
    </QueryState>
  );
}

/** The customer's cars; staff can add one from here. */
function OwnedVehicles({ vehicles, onAdd }: { vehicles: CustomerDetail['vehicles']; onAdd: () => void }) {
  const { t } = useTranslation();
  const can = useCan();
  return (
    <Card withBorder>
      <Group justify="space-between" mb="sm">
        <Title order={5}>{t('customer.vehicles')}</Title>
        {can('owner', 'advisor') && (
          <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={onAdd}>
            {t('vehicle.add')}
          </Button>
        )}
      </Group>
      <ScrollTable minWidth={480} highlightOnHover>
        <Table.Tbody>
          {vehicles.map((v) => (
            <LinkRow key={v.id} to={`/vehicles/${v.id}`}>
              <Table.Td><Plate plate={v.plate} /></Table.Td>
              <Table.Td>{carName(v)}</Table.Td>
              <Table.Td>{v.year ?? ''}</Table.Td>
            </LinkRow>
          ))}
        </Table.Tbody>
      </ScrollTable>
      {vehicles.length === 0 && <Text c="dimmed">{t('customer.noVehicles')}</Text>}
    </Card>
  );
}
