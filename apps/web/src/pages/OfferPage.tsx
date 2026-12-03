import { Button, Card, Divider, Group, Stack, Table, Text, Title } from '@mantine/core';
import { IconArrowLeft, IconPrinter } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { api } from '../api/client';
import type { WorkOrderDetail } from '../api/types';
import { PageHeader, QueryState } from '../components/common';
import { carName, formatDate, formatMoney, laborNetCents, lineVatCents, orderTotals } from '../lib/format';

/** What the work will cost, printed (or saved as PDF) for the customer to approve. */
export function OfferPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const { data: wo, isLoading, error } = useQuery({
    queryKey: ['work-order', id],
    queryFn: () => api.get<WorkOrderDetail>(`/work-orders/${id}`),
  });

  return (
    <QueryState isLoading={isLoading} error={error}>
      {wo && (
        <>
          <div className="no-print">
            <PageHeader title={t('offer.title')}>
              <Button variant="default" leftSection={<IconArrowLeft size={16} />} component={Link} to={`/work-orders/${wo.id}`}>
                {t('offer.back')}
              </Button>
              <Button leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>
                {t('invoice.print')}
              </Button>
            </PageHeader>
          </div>
          <OfferDocument wo={wo} />
        </>
      )}
    </QueryState>
  );
}

function OfferDocument({ wo }: { wo: WorkOrderDetail }) {
  const { t } = useTranslation();
  const lines = [
    ...wo.laborLines.map((l) => {
      const net = laborNetCents(l.hours, l.rateCents);
      return { key: l.id, description: l.description, qty: `${l.hours}${t('invoice.hoursUnit')}`, unit: l.rateCents, net, vatBp: l.vatBp };
    }),
    ...wo.partLines.map((l) => {
      const net = l.qty * l.unitPriceCents;
      return { key: l.id, description: l.name, qty: String(l.qty), unit: l.unitPriceCents, net, vatBp: l.vatBp };
    }),
  ];
  const { netCents, vatCents, totalCents } = orderTotals(wo);
  const [today] = useState(() => new Date().toISOString());

  return (
    <Card withBorder p="xl" maw={900}>
      <Group justify="space-between" align="start">
        <div>
          <Title order={2}>{t('offer.title')}</Title>
          <Text c="dimmed">{t('offer.forOrder', { number: wo.number })}</Text>
        </div>
        <Text size="sm">{t('offer.date')}: <b>{formatDate(today)}</b></Text>
      </Group>
      <Divider my="md" />
      <Group grow align="start">
        <div>
          <Text size="xs" c="dimmed">{t('offer.from')}</Text>
          <Text fw={600}>{wo.shop.name}</Text>
          {wo.shop.vatNumber && <Text size="sm">{t('invoice.vatNo', { number: wo.shop.vatNumber })}</Text>}
        </div>
        <div>
          <Text size="xs" c="dimmed">{t('offer.customer')}</Text>
          <Text fw={600}>{wo.customer.name}</Text>
          {wo.customer.phone && <Text size="sm">{wo.customer.phone}</Text>}
        </div>
        <div>
          <Text size="xs" c="dimmed">{t('offer.vehicle')}</Text>
          {wo.vehicle.plate && <Text fw={600}>{wo.vehicle.plate}</Text>}
          <Text size="sm">{carName(wo.vehicle)}</Text>
        </div>
      </Group>
      {(wo.complaint || wo.diagnosis) && (
        <Stack gap="xs" mt="lg">
          {wo.complaint && <Text size="sm"><b>{t('workOrder.complaint')}:</b> {wo.complaint}</Text>}
          {wo.diagnosis && <Text size="sm"><b>{t('workOrder.diagnosis')}:</b> {wo.diagnosis}</Text>}
        </Stack>
      )}
      <Table.ScrollContainer minWidth={480} mt="lg">
        <Table>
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
                <Table.Td>{l.description}</Table.Td>
                <Table.Td ta="right">{l.qty}</Table.Td>
                <Table.Td ta="right">{formatMoney(l.unit)}</Table.Td>
                <Table.Td ta="right">{formatMoney(l.net)}</Table.Td>
                <Table.Td ta="right">{formatMoney(lineVatCents(l.net, l.vatBp))} <Text span size="xs" c="dimmed">({l.vatBp / 100}%)</Text></Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Stack gap={4} mt="lg" align="end">
        <Text>{t('common.netAmount', { amount: formatMoney(netCents) })}</Text>
        <Text>{t('common.vatAmount', { amount: formatMoney(vatCents) })}</Text>
        <Text size="xl" fw={700}>{t('common.totalAmount', { amount: formatMoney(totalCents) })}</Text>
      </Stack>
    </Card>
  );
}
