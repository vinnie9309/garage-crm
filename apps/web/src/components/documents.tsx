import { Stack, Table, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DocumentLine } from '../lib/documents';
import { formatMoney } from '../lib/format';
import { Field } from './common';
import { ScrollTable, TextCell } from './tables';

/** Who a printed document is from or for: a label, the name in bold, then any details. */
export function Party({ label, name, children }: { label: string; name: string; children?: ReactNode }) {
  return (
    <Field label={label}>
      <Text fw={600}>{name}</Text>
      {children}
    </Field>
  );
}

/** The priced lines of an offer or invoice. */
export function DocumentLinesTable({ lines }: { lines: DocumentLine[] }) {
  const { t } = useTranslation();
  return (
    <ScrollTable minWidth={480} mt="lg">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>{t('invoice.description')}</Table.Th>
          <Table.Th ta="right">{t('invoice.qty')}</Table.Th>
          <Table.Th ta="right">{t('invoice.unitPrice')}</Table.Th>
          <Table.Th ta="right">{t('common.net')}</Table.Th>
          <Table.Th ta="right">{t('common.vat')}</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {lines.map((l) => (
          <Table.Tr key={l.key}>
            <TextCell>{l.description}</TextCell>
            <Table.Td ta="right">{l.qty}{l.hours ? t('invoice.hoursUnit') : ''}</Table.Td>
            <Table.Td ta="right">{formatMoney(l.unitCents)}</Table.Td>
            <Table.Td ta="right">{formatMoney(l.netCents)}</Table.Td>
            <Table.Td ta="right">{formatMoney(l.vatCents)} <Text span size="xs" c="dimmed">({l.vatBp / 100}%)</Text></Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </ScrollTable>
  );
}

/** Net, VAT and the amount to pay, right-aligned under the lines. */
export function DocumentTotals({ netCents, vatCents, totalCents, children }: { netCents: number; vatCents: number; totalCents: number; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Stack gap={4} mt="lg" align="end">
      <Text>{t('common.netAmount', { amount: formatMoney(netCents) })}</Text>
      <Text>{t('common.vatAmount', { amount: formatMoney(vatCents) })}</Text>
      <Text size="xl" fw={700}>{t('common.totalAmount', { amount: formatMoney(totalCents) })}</Text>
      {children}
    </Stack>
  );
}
