import { Table } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { Vehicle } from '../api/types';
import { AddButton, LoadMore, PageHeader, Plate, QueryState, SearchInput } from '../components/common';
import { VehicleFormModal } from '../components/forms';
import { LinkRow, TableCard } from '../components/tables';
import { carName, formatKm } from '../lib/format';
import { useList } from '../lib/useList';
import { useSearch } from '../lib/useSearch';
import { useCan } from '../stores/auth';

/** Vehicle lookup: the front desk's usual starting point is the plate. */
export function VehiclesPage() {
  const { t } = useTranslation();
  const can = useCan();
  const navigate = useNavigate();
  const { search, setSearch, q } = useSearch();
  const list = useList<Vehicle>('/vehicles', { q });
  const [newOpen, newModal] = useDisclosure();

  return (
    <>
      <PageHeader title={t('vehicle.title')}>
        {can('owner', 'advisor') && <AddButton onClick={newModal.open}>{t('vehicle.add')}</AddButton>}
      </PageHeader>
      <SearchInput placeholder={t('vehicle.search')} size="md" autoFocus value={search} onChange={setSearch} />
      <QueryState isLoading={list.isLoading} error={list.error}>
        <TableCard minWidth={560} highlightOnHover empty={list.items.length === 0 && t('vehicle.none')}>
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
              <LinkRow key={v.id} to={`/vehicles/${v.id}`}>
                <Table.Td><Plate plate={v.plate} /></Table.Td>
                <Table.Td>{carName(v)}</Table.Td>
                <Table.Td>{v.year ?? '—'}</Table.Td>
                <Table.Td ff="monospace" fz="xs">{v.vin ?? '—'}</Table.Td>
                <Table.Td ta="right">{formatKm(v.mileageKm)}</Table.Td>
              </LinkRow>
            ))}
          </Table.Tbody>
        </TableCard>
        <LoadMore {...list} />
      </QueryState>
      <VehicleFormModal key={String(newOpen)} opened={newOpen} onClose={newModal.close} onSaved={(v) => navigate(`/vehicles/${v.id}`)} />
    </>
  );
}
