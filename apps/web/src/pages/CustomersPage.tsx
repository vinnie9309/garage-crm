import { Button, Card, Table, Text, TextInput } from '@mantine/core';
import { useDebouncedValue, useDisclosure } from '@mantine/hooks';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Customer } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { LoadMore, PageHeader, QueryState } from '../components/common';
import { CustomerFormModal } from '../components/forms';
import { useList } from '../lib/useList';

export function CustomersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 250);
  const list = useList<Customer>('/customers', { q });
  const [newOpen, newModal] = useDisclosure();

  return (
    <>
      <PageHeader title="Customers">
        {can('owner', 'advisor') && (
          <Button leftSection={<IconPlus size={16} />} onClick={newModal.open}>
            New customer
          </Button>
        )}
      </PageHeader>
      <TextInput
        leftSection={<IconSearch size={16} />}
        placeholder="Search by name, phone, email or VAT number"
        mb="md"
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
      />
      <QueryState isLoading={list.isLoading} error={list.error}>
        <Card withBorder p={0}>
          <Table highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Name</Table.Th>
                <Table.Th>Phone</Table.Th>
                <Table.Th>Email</Table.Th>
                <Table.Th>Type</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {list.items.map((c) => (
                <Table.Tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/customers/${c.id}`)}>
                  <Table.Td fw={500}>{c.name}</Table.Td>
                  <Table.Td>{c.phone ?? '—'}</Table.Td>
                  <Table.Td>{c.email ?? '—'}</Table.Td>
                  <Table.Td>{c.type === 'company' ? 'Company' : 'Person'}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {list.items.length === 0 && (
            <Text c="dimmed" ta="center" py="lg">
              No customers found
            </Text>
          )}
        </Card>
        <LoadMore {...list} />
      </QueryState>
      <CustomerFormModal key={String(newOpen)} opened={newOpen} onClose={newModal.close} onSaved={(c) => navigate(`/customers/${c.id}`)} />
    </>
  );
}
