import { Anchor, Button, Card, Divider, Grid, Group, NumberInput, Select, Stack, Table, Text, Title } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { InvoiceDetail, PaymentMethod } from '../api/types';
import { PageHeader, QueryState, StatusBadge } from '../components/common';
import { showError, showSuccess } from '../lib/errors';
import { carName, formatDate, formatDateTime, formatMoney, invoiceNumber, toCents } from '../lib/format';

const METHODS: PaymentMethod[] = ['cash', 'card', 'transfer'];

/** The invoice as the customer sees it. Print (or "Save as PDF") hides everything else on the page. */
export function InvoicePage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const { data: inv, isLoading, error } = useQuery({
    queryKey: ['invoice', id],
    queryFn: () => api.get<InvoiceDetail>(`/invoices/${id}`),
  });

  const onChanged = (updated: InvoiceDetail) => {
    queryClient.setQueryData(['invoice', id], updated);
    queryClient.invalidateQueries({ queryKey: ['/invoices'] });
    queryClient.invalidateQueries({ queryKey: ['invoices'] });
    queryClient.invalidateQueries({ queryKey: ['work-order', updated.workOrderId] });
    queryClient.invalidateQueries({ queryKey: ['work-orders'] });
  };

  const voidInvoice = useMutation({
    mutationFn: () => api.post<InvoiceDetail>(`/invoices/${id}/void`),
    onSuccess: (updated) => {
      onChanged(updated);
      showSuccess(t('invoice.voided'));
    },
    onError: showError,
  });

  return (
    <QueryState isLoading={isLoading} error={error}>
      {inv && (
        <>
          <div className="no-print">
            <PageHeader
              title={
                <Group gap="sm">
                  {t('invoice.heading', { number: invoiceNumber(inv.number) })} <StatusBadge kind="invoice" status={inv.status} />
                </Group>
              }
            >
              <Button variant="default" leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>
                {t('invoice.print')}
              </Button>
              {inv.status === 'issued' && inv.paidCents === 0 && (
                <Button
                  color="red"
                  variant="light"
                  loading={voidInvoice.isPending}
                  onClick={() => window.confirm(t('invoice.confirmVoid')) && voidInvoice.mutate()}
                >
                  {t('invoice.void')}
                </Button>
              )}
            </PageHeader>
          </div>

          <Grid>
            <Grid.Col span={{ base: 12, lg: 8 }}>
              <InvoiceDocument inv={inv} />
            </Grid.Col>
            <Grid.Col span={{ base: 12, lg: 4 }} className="no-print">
              <Payments inv={inv} onChanged={onChanged} />
            </Grid.Col>
          </Grid>
        </>
      )}
    </QueryState>
  );
}

function InvoiceDocument({ inv }: { inv: InvoiceDetail }) {
  const { t } = useTranslation();
  return (
    <Card withBorder p="xl">
      <Group justify="space-between" align="start">
        <div>
          <Title order={2}>{t('invoice.document')}</Title>
          <Text ff="monospace" size="lg">№ {invoiceNumber(inv.number)}</Text>
          {inv.status === 'void' && <Text c="red" fw={700}>{t('invoice.voidStamp')}</Text>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <Text size="sm">{t('invoice.issueDate')}: <b>{formatDate(inv.issuedAt)}</b></Text>
          <Text size="sm">{t('invoice.workOrder')}: <Anchor component={Link} to={`/work-orders/${inv.workOrderId}`}>#{inv.workOrderNumber}</Anchor></Text>
        </div>
      </Group>
      <Divider my="md" />
      <Group grow align="start">
        <div>
          <Text size="xs" c="dimmed">{t('invoice.seller')}</Text>
          <Text fw={600}>{inv.seller.name}</Text>
          {inv.seller.vatNumber && <Text size="sm">{t('invoice.vatNo', { number: inv.seller.vatNumber })}</Text>}
        </div>
        <div>
          <Text size="xs" c="dimmed">{t('invoice.buyer')}</Text>
          <Text fw={600}>{inv.buyer.name}</Text>
          {inv.buyer.vatNumber && <Text size="sm">{t('invoice.vatNo', { number: inv.buyer.vatNumber })}</Text>}
        </div>
        <div>
          <Text size="xs" c="dimmed">{t('invoice.vehicle')}</Text>
          {inv.vehicle.plate && <Text fw={600}>{inv.vehicle.plate}</Text>}
          <Text size="sm">{carName(inv.vehicle)}</Text>
          {inv.vehicle.vin && <Text size="xs" ff="monospace">{inv.vehicle.vin}</Text>}
        </div>
      </Group>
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
            {inv.lines.map((l, i) => (
              <Table.Tr key={i}>
                <Table.Td>{l.description}</Table.Td>
                <Table.Td ta="right">{l.qty}{l.kind === 'labor' ? t('invoice.hoursUnit') : ''}</Table.Td>
                <Table.Td ta="right">{formatMoney(l.unitPriceCents)}</Table.Td>
                <Table.Td ta="right">{formatMoney(l.netCents)}</Table.Td>
                <Table.Td ta="right">{formatMoney(l.vatCents)} <Text span size="xs" c="dimmed">({l.vatBp / 100}%)</Text></Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Stack gap={4} mt="lg" align="end">
        <Text>{t('common.netAmount', { amount: formatMoney(inv.subtotalCents) })}</Text>
        <Text>{t('common.vatAmount', { amount: formatMoney(inv.vatCents) })}</Text>
        <Text size="xl" fw={700}>{t('common.totalAmount', { amount: formatMoney(inv.totalCents) })}</Text>
        {inv.paidCents > 0 && <Text c="dimmed">{t('invoice.paidOwed', { paid: formatMoney(inv.paidCents), owed: formatMoney(inv.balanceCents) })}</Text>}
      </Stack>
    </Card>
  );
}

function Payments({ inv, onChanged }: { inv: InvoiceDetail; onChanged: (i: InvoiceDetail) => void }) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState<number | string>(inv.balanceCents / 100);
  const [method, setMethod] = useState<PaymentMethod>('card');

  const pay = useMutation({
    mutationFn: () => api.post<InvoiceDetail>(`/invoices/${inv.id}/payments`, { amountCents: toCents(Number(amount)), method }),
    onSuccess: (updated) => {
      onChanged(updated);
      setAmount(updated.balanceCents / 100);
      showSuccess(updated.status === 'paid' ? t('invoice.paidInFull') : t('invoice.paymentRecorded'));
    },
    onError: showError, // e.g. 409 OVERPAYMENT
  });

  return (
    <Card withBorder>
      <Title order={5} mb="sm">{t('invoice.payments')}</Title>
      <Stack gap="xs">
        {inv.payments.map((p) => (
          <Group key={p.id} justify="space-between">
            <Text size="sm">{formatDateTime(p.paidAt)} · {t(`invoice.methods.${p.method}`)}</Text>
            <Text size="sm" fw={600}>{formatMoney(p.amountCents)}</Text>
          </Group>
        ))}
        {inv.payments.length === 0 && <Text size="sm" c="dimmed">{t('invoice.noPayments')}</Text>}
        <Divider />
        <Group justify="space-between">
          <Text fw={600}>{t('invoice.owed')}</Text>
          <Text fw={700} c={inv.balanceCents > 0 ? 'orange' : 'green'}>{formatMoney(inv.balanceCents)}</Text>
        </Group>
      </Stack>
      {inv.status === 'issued' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            pay.mutate();
          }}
        >
          <Stack mt="md">
            <NumberInput label={t('invoice.amountEur')} min={0.01} max={inv.balanceCents / 100} decimalScale={2} value={amount} onChange={setAmount} />
            <Select
              label={t('invoice.method')}
              data={METHODS.map((value) => ({ value, label: t(`invoice.methods.${value}`) }))}
              value={method}
              onChange={(v) => v && setMethod(v as PaymentMethod)}
              allowDeselect={false}
            />
            <Button type="submit" loading={pay.isPending} disabled={!Number(amount)}>
              {t('invoice.record')}
            </Button>
          </Stack>
        </form>
      )}
    </Card>
  );
}
