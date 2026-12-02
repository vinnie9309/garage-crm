import { Card, SegmentedControl, Table, Text } from '@mantine/core';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Invoice, InvoiceStatus } from '../api/types';
import { LoadMore, PageHeader, QueryState, StatusBadge } from '../components/common';
import { formatDate, formatMoney, INVOICE_STATUS, invoiceNumber } from '../lib/format';
import { useList } from '../lib/useList';

export function InvoicesPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<'all' | InvoiceStatus>('all');
  const list = useList<Invoice>('/invoices', { status: status === 'all' ? undefined : status });

  return (
    <>
      <PageHeader title="Invoices" />
      <SegmentedControl
        mb="md"
        value={status}
        onChange={(v) => setStatus(v as typeof status)}
        data={[
          { value: 'all', label: 'All' },
          { value: 'issued', label: 'Unpaid' },
          { value: 'paid', label: 'Paid' },
          { value: 'void', label: 'Void' },
        ]}
      />
      <QueryState isLoading={list.isLoading} error={list.error}>
        <Card withBorder p={0}>
          <Table highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Number</Table.Th>
                <Table.Th>Issued</Table.Th>
                <Table.Th ta="right">Total</Table.Th>
                <Table.Th ta="right">Owed</Table.Th>
                <Table.Th>Status</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {list.items.map((i) => (
                <Table.Tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/invoices/${i.id}`)}>
                  <Table.Td ff="monospace">{invoiceNumber(i.number)}</Table.Td>
                  <Table.Td>{formatDate(i.issuedAt)}</Table.Td>
                  <Table.Td ta="right">{formatMoney(i.totalCents)}</Table.Td>
                  <Table.Td ta="right" c={i.balanceCents > 0 ? 'orange' : 'dimmed'}>
                    {formatMoney(i.balanceCents)}
                  </Table.Td>
                  <Table.Td>
                    <StatusBadge status={i.status} map={INVOICE_STATUS} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {list.items.length === 0 && (
            <Text c="dimmed" ta="center" py="lg">
              No invoices
            </Text>
          )}
        </Card>
        <LoadMore {...list} />
      </QueryState>
    </>
  );
}
