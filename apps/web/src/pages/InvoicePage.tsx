import { Anchor, Button, Card, Divider, Grid, Group, NumberInput, Select, Stack, Table, Text, Title } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api/client';
import type { InvoiceDetail, PaymentMethod } from '../api/types';
import { PageHeader, QueryState, StatusBadge } from '../components/common';
import { showError, showSuccess } from '../lib/errors';
import { formatDate, formatDateTime, formatMoney, INVOICE_STATUS, invoiceNumber, toCents } from '../lib/format';

const METHODS: Record<PaymentMethod, string> = { cash: 'Cash', card: 'Card', transfer: 'Bank transfer' };

/** The invoice as the customer sees it. Print (or "Save as PDF") hides everything else on the page. */
export function InvoicePage() {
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
      showSuccess('Invoice voided. The work order is back to Done and can be invoiced again.');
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
                  Invoice {invoiceNumber(inv.number)} <StatusBadge status={inv.status} map={INVOICE_STATUS} />
                </Group>
              }
            >
              <Button variant="default" leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>
                Print / PDF
              </Button>
              {inv.status === 'issued' && inv.paidCents === 0 && (
                <Button
                  color="red"
                  variant="light"
                  loading={voidInvoice.isPending}
                  onClick={() => window.confirm('Void this invoice? Its number stays used.') && voidInvoice.mutate()}
                >
                  Void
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
  return (
    <Card withBorder p="xl">
      <Group justify="space-between" align="start">
        <div>
          <Title order={2}>INVOICE</Title>
          <Text ff="monospace" size="lg">№ {invoiceNumber(inv.number)}</Text>
          {inv.status === 'void' && <Text c="red" fw={700}>VOID</Text>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <Text size="sm">Date of issue: <b>{formatDate(inv.issuedAt)}</b></Text>
          <Text size="sm">Work order: <Anchor component={Link} to={`/work-orders/${inv.workOrderId}`}>#{inv.workOrderNumber}</Anchor></Text>
        </div>
      </Group>
      <Divider my="md" />
      <Group grow align="start">
        <div>
          <Text size="xs" c="dimmed">Seller</Text>
          <Text fw={600}>{inv.seller.name}</Text>
          {inv.seller.vatNumber && <Text size="sm">VAT: {inv.seller.vatNumber}</Text>}
        </div>
        <div>
          <Text size="xs" c="dimmed">Buyer</Text>
          <Text fw={600}>{inv.buyer.name}</Text>
          {inv.buyer.vatNumber && <Text size="sm">VAT: {inv.buyer.vatNumber}</Text>}
        </div>
        <div>
          <Text size="xs" c="dimmed">Vehicle</Text>
          <Text fw={600}>{inv.vehicle.plate}</Text>
          <Text size="sm">{inv.vehicle.make} {inv.vehicle.model}</Text>
          {inv.vehicle.vin && <Text size="xs" ff="monospace">{inv.vehicle.vin}</Text>}
        </div>
      </Group>
      <Table mt="lg">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Description</Table.Th>
            <Table.Th ta="right">Qty</Table.Th>
            <Table.Th ta="right">Unit price</Table.Th>
            <Table.Th ta="right">Net</Table.Th>
            <Table.Th ta="right">VAT</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {inv.lines.map((l, i) => (
            <Table.Tr key={i}>
              <Table.Td>{l.description}</Table.Td>
              <Table.Td ta="right">{l.qty}{l.kind === 'labor' ? ' h' : ''}</Table.Td>
              <Table.Td ta="right">{formatMoney(l.unitPriceCents)}</Table.Td>
              <Table.Td ta="right">{formatMoney(l.netCents)}</Table.Td>
              <Table.Td ta="right">{formatMoney(l.vatCents)} <Text span size="xs" c="dimmed">({l.vatBp / 100}%)</Text></Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Stack gap={4} mt="lg" align="end">
        <Text>Net: {formatMoney(inv.subtotalCents)}</Text>
        <Text>VAT: {formatMoney(inv.vatCents)}</Text>
        <Text size="xl" fw={700}>Total: {formatMoney(inv.totalCents)}</Text>
        {inv.paidCents > 0 && <Text c="dimmed">Paid: {formatMoney(inv.paidCents)} · Owed: {formatMoney(inv.balanceCents)}</Text>}
      </Stack>
    </Card>
  );
}

function Payments({ inv, onChanged }: { inv: InvoiceDetail; onChanged: (i: InvoiceDetail) => void }) {
  const [amount, setAmount] = useState<number | string>(inv.balanceCents / 100);
  const [method, setMethod] = useState<PaymentMethod>('card');

  const pay = useMutation({
    mutationFn: () => api.post<InvoiceDetail>(`/invoices/${inv.id}/payments`, { amountCents: toCents(Number(amount)), method }),
    onSuccess: (updated) => {
      onChanged(updated);
      setAmount(updated.balanceCents / 100);
      showSuccess(updated.status === 'paid' ? 'Paid in full' : 'Payment recorded');
    },
    onError: showError, // e.g. 409 OVERPAYMENT
  });

  return (
    <Card withBorder>
      <Title order={5} mb="sm">Payments</Title>
      <Stack gap="xs">
        {inv.payments.map((p) => (
          <Group key={p.id} justify="space-between">
            <Text size="sm">{formatDateTime(p.paidAt)} · {METHODS[p.method]}</Text>
            <Text size="sm" fw={600}>{formatMoney(p.amountCents)}</Text>
          </Group>
        ))}
        {inv.payments.length === 0 && <Text size="sm" c="dimmed">No payments yet</Text>}
        <Divider />
        <Group justify="space-between">
          <Text fw={600}>Owed</Text>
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
            <NumberInput label="Amount (€)" min={0.01} max={inv.balanceCents / 100} decimalScale={2} value={amount} onChange={setAmount} />
            <Select
              label="Method"
              data={Object.entries(METHODS).map(([value, label]) => ({ value, label }))}
              value={method}
              onChange={(v) => v && setMethod(v as PaymentMethod)}
              allowDeselect={false}
            />
            <Button type="submit" loading={pay.isPending} disabled={!Number(amount)}>
              Record payment
            </Button>
          </Stack>
        </form>
      )}
    </Card>
  );
}
