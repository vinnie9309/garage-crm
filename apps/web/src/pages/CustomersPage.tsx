import { Table } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { Customer } from '../api/types';
import { AddButton, LoadMore, PageHeader, QueryState, SearchInput } from '../components/common';
import { CustomerFormModal } from '../components/forms';
import { LinkRow, SortTh, TableCard } from '../components/tables';
import { sortParams, useSort } from '../lib/sort';
import { useList } from '../lib/useList';
import { useSearch } from '../lib/useSearch';
import { useCan } from '../stores/auth';

/** How each column sorts; the API does the sorting, so every page follows it. */
const SORTS = { name: 'text' } as const;

export function CustomersPage() {
  const { t } = useTranslation();
  const can = useCan();
  const navigate = useNavigate();
  const { search, setSearch, q } = useSearch();
  const sorting = useSort(SORTS);
  const list = useList<Customer>('/customers', { q, ...sortParams(sorting.sort) });
  const [newOpen, newModal] = useDisclosure();

  return (
    <>
      <PageHeader title={t('customer.title')}>
        {can('owner', 'advisor') && <AddButton onClick={newModal.open}>{t('customer.new')}</AddButton>}
      </PageHeader>
      <SearchInput placeholder={t('customer.search')} value={search} onChange={setSearch} />
      <QueryState isLoading={list.isLoading} error={list.error}>
        <TableCard minWidth={560} highlightOnHover empty={list.items.length === 0 && t('customer.none')}>
          <Table.Thead>
            <Table.Tr>
              <SortTh column="name" {...sorting}>{t('fields.name')}</SortTh>
              <Table.Th>{t('fields.phone')}</Table.Th>
              <Table.Th>{t('fields.email')}</Table.Th>
              <Table.Th>{t('fields.type')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.items.map((c) => (
              <LinkRow key={c.id} to={`/customers/${c.id}`}>
                <Table.Td fw={500}>{c.name}</Table.Td>
                <Table.Td>{c.phone ?? '—'}</Table.Td>
                <Table.Td>{c.email ?? '—'}</Table.Td>
                <Table.Td>{t(`customer.${c.type}`)}</Table.Td>
              </LinkRow>
            ))}
          </Table.Tbody>
        </TableCard>
        <LoadMore {...list} />
      </QueryState>
      <CustomerFormModal key={String(newOpen)} opened={newOpen} onClose={newModal.close} onSaved={(c) => navigate(`/customers/${c.id}`)} />
    </>
  );
}
