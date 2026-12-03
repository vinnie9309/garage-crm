import { Anchor, Button, Card, Divider, Grid, Group, Stack, Text, Title } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import type { InvoiceDetail, PaymentMethod } from '../api/types';
import { Field, Form, PageHeader, QueryState, StatusBadge } from '../components/common';
import { DocumentLinesTable, DocumentTotals, Party } from '../components/documents';
import { NumberInput, Select } from '../components/inputs';
import { invoiceLines } from '../lib/documents';
import { confirmDanger } from '../lib/confirm';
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
                  onClick={() => confirmDanger({ message: t('invoice.confirmVoid'), confirmLabel: t('invoice.void'), onConfirm: () => voidInvoice.mutate() })}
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
        <Party label={t('invoice.seller')} name={inv.seller.name}>
          {inv.seller.vatNumber && <Text size="sm">{t('invoice.vatNo', { number: inv.seller.vatNumber })}</Text>}
        </Party>
        <Party label={t('invoice.buyer')} name={inv.buyer.name}>
          {inv.buyer.vatNumber && <Text size="sm">{t('invoice.vatNo', { number: inv.buyer.vatNumber })}</Text>}
        </Party>
        <Field label={t('invoice.vehicle')}>
          {inv.vehicle.plate && <Text fw={600}>{inv.vehicle.plate}</Text>}
          <Text size="sm">{carName(inv.vehicle)}</Text>
          {inv.vehicle.vin && <Text size="xs" ff="monospace">{inv.vehicle.vin}</Text>}
        </Field>
      </Group>
      <DocumentLinesTable lines={invoiceLines(inv)} />
      <DocumentTotals netCents={inv.subtotalCents} vatCents={inv.vatCents} totalCents={inv.totalCents}>
        {inv.paidCents > 0 && <Text c="dimmed">{t('invoice.paidOwed', { paid: formatMoney(inv.paidCents), owed: formatMoney(inv.balanceCents) })}</Text>}
      </DocumentTotals>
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
        <Form onSubmit={() => pay.mutate()}>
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
        </Form>
      )}
    </Card>
  );
}
