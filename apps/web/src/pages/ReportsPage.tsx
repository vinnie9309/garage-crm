import { BarChart } from '@mantine/charts';
import { Card, Grid, Group, Table, Text, Title } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { api, query } from '../api/client';
import { PageHeader, QueryState } from '../components/common';
import { formatMoney } from '../lib/format';

interface MonthRow { month: string; invoices: number; netCents: number; vatCents: number; totalCents: number; runningTotalCents: number }
interface MechanicRow { mechanicId: string; name: string; hours: number; laborNetCents: number; rank: number; sharePct: number }
interface UtilisationRow { mechanicId: string; name: string; bookedHours: number; billedHours: number; utilisationPct: number | null }
interface PartRow { partId: string; sku: string; name: string; qty: number; revenueCents: number; sharePct: number }

function useReport<T>(path: string, params: string, enabled: boolean) {
  return useQuery({
    queryKey: ['reports', path, params],
    queryFn: () => api.get<{ items: T[] }>(`${path}${params}`),
    enabled,
  });
}

/** All reports for one date range (inclusive, shop time). */
export function ReportsPage() {
  const [from, setFrom] = useState<string | null>(dayjs().startOf('year').format('YYYY-MM-DD'));
  const [to, setTo] = useState<string | null>(dayjs().format('YYYY-MM-DD'));
  const range = query({ from, to });
  const ready = !!from && !!to && from <= to;

  const monthly = useReport<MonthRow>('/reports/revenue', range, ready);
  const mechanics = useReport<MechanicRow>('/reports/revenue', range + '&groupBy=mechanic', ready);
  const utilisation = useReport<UtilisationRow>('/reports/mechanic-utilisation', range, ready);
  const parts = useReport<PartRow>('/reports/top-parts', range, ready);

  return (
    <>
      <PageHeader title="Reports">
        <DateInput label="From" value={from} onChange={setFrom} valueFormat="DD MMM YYYY" w={150} />
        <DateInput label="To" value={to} onChange={setTo} valueFormat="DD MMM YYYY" w={150} />
      </PageHeader>
      <Grid>
        <Grid.Col span={12}>
          <Card withBorder>
            <Group justify="space-between" mb="md">
              <Title order={5}>Revenue by month</Title>
              {monthly.data && monthly.data.items.length > 0 && (
                <Text>
                  Total: <b>{formatMoney(monthly.data.items.at(-1)!.runningTotalCents)}</b>
                </Text>
              )}
            </Group>
            <QueryState isLoading={monthly.isLoading} error={monthly.error}>
              <BarChart
                h={260}
                data={(monthly.data?.items ?? []).map((m) => ({ month: m.month, Net: m.netCents / 100, VAT: m.vatCents / 100 }))}
                dataKey="month"
                type="stacked"
                series={[
                  { name: 'Net', color: 'indigo.6' },
                  { name: 'VAT', color: 'indigo.2' },
                ]}
                valueFormatter={(v) => formatMoney(Math.round(v * 100))}
              />
            </QueryState>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder h="100%">
            <Title order={5} mb="sm">Labour revenue by mechanic</Title>
            <QueryState isLoading={mechanics.isLoading} error={mechanics.error}>
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>#</Table.Th>
                    <Table.Th>Mechanic</Table.Th>
                    <Table.Th ta="right">Hours</Table.Th>
                    <Table.Th ta="right">Net</Table.Th>
                    <Table.Th ta="right">Share</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {mechanics.data?.items.map((m) => (
                    <Table.Tr key={m.mechanicId}>
                      <Table.Td>{m.rank}</Table.Td>
                      <Table.Td>{m.name}</Table.Td>
                      <Table.Td ta="right">{m.hours}</Table.Td>
                      <Table.Td ta="right">{formatMoney(m.laborNetCents)}</Table.Td>
                      <Table.Td ta="right">{m.sharePct}%</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </QueryState>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder h="100%">
            <Title order={5}>Mechanic utilisation</Title>
            <Text size="xs" c="dimmed" mb="sm">Hours billed on finished jobs ÷ hours booked in the calendar</Text>
            <QueryState isLoading={utilisation.isLoading} error={utilisation.error}>
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Mechanic</Table.Th>
                    <Table.Th ta="right">Booked h</Table.Th>
                    <Table.Th ta="right">Billed h</Table.Th>
                    <Table.Th ta="right">Utilisation</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {utilisation.data?.items.map((u) => (
                    <Table.Tr key={u.mechanicId}>
                      <Table.Td>{u.name}</Table.Td>
                      <Table.Td ta="right">{u.bookedHours}</Table.Td>
                      <Table.Td ta="right">{u.billedHours}</Table.Td>
                      <Table.Td ta="right">{u.utilisationPct === null ? '—' : `${u.utilisationPct}%`}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </QueryState>
          </Card>
        </Grid.Col>

        <Grid.Col span={12}>
          <Card withBorder>
            <Title order={5} mb="sm">Top parts</Title>
            <QueryState isLoading={parts.isLoading} error={parts.error}>
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>SKU</Table.Th>
                    <Table.Th>Part</Table.Th>
                    <Table.Th ta="right">Sold</Table.Th>
                    <Table.Th ta="right">Revenue</Table.Th>
                    <Table.Th ta="right">Share of parts revenue</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {parts.data?.items.map((p) => (
                    <Table.Tr key={p.partId}>
                      <Table.Td ff="monospace">{p.sku}</Table.Td>
                      <Table.Td>{p.name}</Table.Td>
                      <Table.Td ta="right">{p.qty}</Table.Td>
                      <Table.Td ta="right">{formatMoney(p.revenueCents)}</Table.Td>
                      <Table.Td ta="right">{p.sharePct}%</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </QueryState>
          </Card>
        </Grid.Col>
      </Grid>
    </>
  );
}
