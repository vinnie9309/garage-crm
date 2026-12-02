import { Card, Table, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Vehicle } from '../api/types';
import { LoadMore, PageHeader, QueryState } from '../components/common';
import { formatKm } from '../lib/format';
import { useList } from '../lib/useList';

/** Vehicle lookup: the front desk's usual starting point is the plate. New vehicles are added from a customer. */
export function VehiclesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 250);
  const list = useList<Vehicle>('/vehicles', { q });

  return (
    <>
      <PageHeader title={t('vehicle.title')} />
      <TextInput
        leftSection={<IconSearch size={16} />}
        placeholder={t('vehicle.search')}
        mb="md"
        size="md"
        autoFocus
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
      />
      <QueryState isLoading={list.isLoading} error={list.error}>
        <Card withBorder p={0}>
          <Table highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('fields.plate')}</Table.Th>
                <Table.Th>{t('fields.vehicle')}</Table.Th>
                <Table.Th>{t('fields.year')}</Table.Th>
                <Table.Th>{t('fields.vin')}</Table.Th>
                <Table.Th ta="right">{t('fields.mileage')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {list.items.map((v) => (
                <Table.Tr key={v.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/vehicles/${v.id}`)}>
                  <Table.Td fw={600}>{v.plate}</Table.Td>
                  <Table.Td>{v.make} {v.model}</Table.Td>
                  <Table.Td>{v.year ?? '—'}</Table.Td>
                  <Table.Td ff="monospace" fz="xs">{v.vin ?? '—'}</Table.Td>
                  <Table.Td ta="right">{formatKm(v.mileageKm)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {list.items.length === 0 && (
            <Text c="dimmed" ta="center" py="lg">
              {t('vehicle.none')}
            </Text>
          )}
        </Card>
        <LoadMore {...list} />
      </QueryState>
    </>
  );
}
