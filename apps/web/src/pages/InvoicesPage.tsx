import { SegmentedControl, Table } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Invoice, InvoiceStatus } from '../api/types';
import { LoadMore, PageHeader, QueryState, StatusBadge } from '../components/common';
import { LinkRow, TableCard } from '../components/tables';
import { formatDate, formatMoney, invoiceNumber } from '../lib/format';
import { useList } from '../lib/useList';

export function InvoicesPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'all' | InvoiceStatus>('all');
  const list = useList<Invoice>('/invoices', { status: status === 'all' ? undefined : status });

  return (
    <>
      <PageHeader title={t('invoice.title')} />
      <SegmentedControl
        mb="md"
        value={status}
        onChange={(v) => setStatus(v as typeof status)}
        data={[
          { value: 'all', label: t('invoice.all') },
          { value: 'issued', label: t('status.invoice.issued') },
          { value: 'paid', label: t('status.invoice.paid') },
          { value: 'void', label: t('status.invoice.void') },
        ]}
      />
      <QueryState isLoading={list.isLoading} error={list.error}>
        <TableCard minWidth={520} highlightOnHover empty={list.items.length === 0 && t('invoice.none')}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('invoice.number')}</Table.Th>
              <Table.Th>{t('invoice.issued')}</Table.Th>
              <Table.Th ta="right">{t('common.total')}</Table.Th>
              <Table.Th ta="right">{t('invoice.owed')}</Table.Th>
              <Table.Th>{t('fields.status')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.items.map((i) => (
              <LinkRow key={i.id} to={`/invoices/${i.id}`}>
                <Table.Td ff="monospace">{invoiceNumber(i.number)}</Table.Td>
                <Table.Td>{formatDate(i.issuedAt)}</Table.Td>
                <Table.Td ta="right">{formatMoney(i.totalCents)}</Table.Td>
                <Table.Td ta="right" c={i.balanceCents > 0 ? 'orange' : 'dimmed'}>
                  {formatMoney(i.balanceCents)}
                </Table.Td>
                <Table.Td>
                  <StatusBadge kind="invoice" status={i.status} />
                </Table.Td>
              </LinkRow>
            ))}
          </Table.Tbody>
        </TableCard>
        <LoadMore {...list} />
      </QueryState>
    </>
  );
}
