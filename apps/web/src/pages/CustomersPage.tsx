import { Button, Card, Table, Text, TextInput } from '@mantine/core';
import { useDebouncedValue, useDisclosure } from '@mantine/hooks';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { Customer } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { LoadMore, PageHeader, QueryState } from '../components/common';
import { CustomerFormModal } from '../components/forms';
import { useList } from '../lib/useList';

export function CustomersPage() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 250);
  const list = useList<Customer>('/customers', { q });
  const [newOpen, newModal] = useDisclosure();

  return (
    <>
      <PageHeader title={t('customer.title')}>
        {can('owner', 'advisor') && (
          <Button leftSection={<IconPlus size={16} />} onClick={newModal.open}>
            {t('customer.new')}
          </Button>
        )}
      </PageHeader>
      <TextInput
        leftSection={<IconSearch size={16} />}
        placeholder={t('customer.search')}
        mb="md"
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
      />
      <QueryState isLoading={list.isLoading} error={list.error}>
        <Card withBorder p={0}>
          <Table.ScrollContainer minWidth={560}>
            <Table highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('fields.name')}</Table.Th>
                  <Table.Th>{t('fields.phone')}</Table.Th>
                  <Table.Th>{t('fields.email')}</Table.Th>
                  <Table.Th>{t('fields.type')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {list.items.map((c) => (
                  <Table.Tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/customers/${c.id}`)}>
                    <Table.Td fw={500}>{c.name}</Table.Td>
                    <Table.Td>{c.phone ?? '—'}</Table.Td>
                    <Table.Td>{c.email ?? '—'}</Table.Td>
                    <Table.Td>{t(`customer.${c.type}`)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {list.items.length === 0 && (
            <Text c="dimmed" ta="center" py="lg">
              {t('customer.none')}
            </Text>
          )}
        </Card>
        <LoadMore {...list} />
      </QueryState>
      <CustomerFormModal key={String(newOpen)} opened={newOpen} onClose={newModal.close} onSaved={(c) => navigate(`/customers/${c.id}`)} />
    </>
  );
}
