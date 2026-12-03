import { BarChart } from '@mantine/charts';
import { Card, Grid, Group, ScrollArea, Table, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { api, query } from '../api/client';
import { PageHeader, QueryState } from '../components/common';
import { DateInput } from '../components/inputs';
import { ScrollTable, SortTh, TextCell } from '../components/tables';
import { formatMoney } from '../lib/format';
import { monthsInRange } from '../lib/reports';
import { type SortColumn, useSortedRows } from '../lib/sort';

interface MonthRow { month: string; invoices: number; netCents: number; vatCents: number; totalCents: number; runningTotalCents: number }
interface MechanicRow { mechanicId: string; name: string; hours: number; laborNetCents: number; rank: number; sharePct: number }
interface UtilisationRow { mechanicId: string; name: string; bookedHours: number; billedHours: number; utilisationPct: number | null }
/** partId is null for parts typed onto work orders, which are grouped by name and number. */
interface PartRow { partId: string | null; sku: string | null; name: string; qty: number; revenueCents: number; sharePct: number }

const MECHANIC_SORTS = {
  net: { type: 'number', value: (m) => m.laborNetCents },
} satisfies Record<string, SortColumn<MechanicRow>>;

const PART_SORTS = {
  revenue: { type: 'number', value: (p) => p.revenueCents },
} satisfies Record<string, SortColumn<PartRow>>;

const MONTH_WIDTH = 64;
const Y_AXIS_WIDTH = 90;

function useReport<T>(path: string, params: string, enabled: boolean) {
  return useQuery({
    queryKey: ['reports', path, params],
    queryFn: () => api.get<{ items: T[] }>(`${path}${params}`),
    enabled,
  });
}

/** All reports for one date range (inclusive, shop time). */
export function ReportsPage() {
  const { t } = useTranslation();
  const [from, setFrom] = useState<string | null>(dayjs().startOf('year').format('YYYY-MM-DD'));
  const [to, setTo] = useState<string | null>(dayjs().format('YYYY-MM-DD'));
  const range = query({ from, to });
  const ready = !!from && !!to && from <= to;

  const monthly = useReport<MonthRow>('/reports/revenue', range, ready);
  const mechanics = useReport<MechanicRow>('/reports/revenue', range + '&groupBy=mechanic', ready);
  const utilisation = useReport<UtilisationRow>('/reports/mechanic-utilisation', range, ready);
  const parts = useReport<PartRow>('/reports/top-parts', range, ready);
  const { rows: mechanicRows, ...mechanicSort } = useSortedRows(mechanics.data?.items, MECHANIC_SORTS);
  const { rows: partRows, ...partSort } = useSortedRows(parts.data?.items, PART_SORTS);
  const months = monthly.data && from && to ? monthsInRange(monthly.data.items, from, to) : [];

  // A long range opens on its latest months; earlier ones are a scroll to the left.
  const chartViewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chartViewport.current?.scrollTo({ left: chartViewport.current.scrollWidth });
  }, [months.length]);

  return (
    <>
      <PageHeader title={t('report.title')}>
        <DateInput label={t('report.from')} value={from} onChange={setFrom} valueFormat="DD MMM YYYY" w={150} />
        <DateInput label={t('report.to')} value={to} onChange={setTo} valueFormat="DD MMM YYYY" w={150} />
      </PageHeader>
      <Grid>
        <Grid.Col span={12}>
          <Card withBorder>
            <Group justify="space-between" mb="md">
              <Title order={5}>{t('report.revenueByMonth')}</Title>
              {monthly.data && monthly.data.items.length > 0 && (
                <Text>
                  <Trans i18nKey="report.totalAmount" values={{ amount: formatMoney(monthly.data.items.at(-1)!.runningTotalCents) }} components={{ b: <b /> }} />
                </Text>
              )}
            </Group>
            <QueryState isLoading={monthly.isLoading} error={monthly.error}>
              {/* Each month gets room for its label; on a phone a long range scrolls sideways. */}
              <ScrollArea scrollbars="x" type="auto" offsetScrollbars="x" viewportRef={chartViewport}>
                <BarChart
                  h={260}
                  miw={MONTH_WIDTH * months.length + Y_AXIS_WIDTH}
                  data={months.map((m) => ({ month: m.month, net: m.netCents / 100, vat: m.vatCents / 100 }))}
                  dataKey="month"
                  xAxisProps={{ interval: 0 }} // every month's label, none skipped
                  type="stacked"
                  series={[
                    { name: 'net', label: t('common.net'), color: 'var(--carm-chart-net)' },
                    { name: 'vat', label: t('common.vat'), color: 'var(--carm-chart-vat)' },
                  ]}
                  valueFormatter={(v) => formatMoney(Math.round(v * 100))}
                  yAxisProps={{ width: Y_AXIS_WIDTH }} // room for "16 000,00 €"
                />
              </ScrollArea>
            </QueryState>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder h="100%">
            <Title order={5} mb="sm">{t('report.byMechanic')}</Title>
            <QueryState isLoading={mechanics.isLoading} error={mechanics.error}>
              <ScrollTable minWidth={440}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>#</Table.Th>
                    <Table.Th>{t('fields.mechanic')}</Table.Th>
                    <Table.Th ta="right">{t('report.hours')}</Table.Th>
                    <SortTh column="net" ta="right" {...mechanicSort}>{t('common.net')}</SortTh>
                    <Table.Th ta="right">{t('report.share')}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {mechanicRows.map((m) => (
                    <Table.Tr key={m.mechanicId}>
                      <Table.Td>{m.rank}</Table.Td>
                      <Table.Td>{m.name}</Table.Td>
                      <Table.Td ta="right">{m.hours}</Table.Td>
                      <Table.Td ta="right">{formatMoney(m.laborNetCents)}</Table.Td>
                      <Table.Td ta="right">{m.sharePct}%</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </ScrollTable>
            </QueryState>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder h="100%">
            <Title order={5}>{t('report.utilisation')}</Title>
            <Text size="xs" c="dimmed" mb="sm">{t('report.utilisationHint')}</Text>
            <QueryState isLoading={utilisation.isLoading} error={utilisation.error}>
              <ScrollTable minWidth={440}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t('fields.mechanic')}</Table.Th>
                    <Table.Th ta="right">{t('report.bookedH')}</Table.Th>
                    <Table.Th ta="right">{t('report.billedH')}</Table.Th>
                    <Table.Th ta="right">{t('report.utilisationCol')}</Table.Th>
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
              </ScrollTable>
            </QueryState>
          </Card>
        </Grid.Col>

        <Grid.Col span={12}>
          <Card withBorder>
            <Title order={5} mb="sm">{t('report.topParts')}</Title>
            <QueryState isLoading={parts.isLoading} error={parts.error}>
              <ScrollTable minWidth={480}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t('part.sku')}</Table.Th>
                    <Table.Th>{t('workOrder.part')}</Table.Th>
                    <Table.Th ta="right">{t('report.sold')}</Table.Th>
                    <SortTh column="revenue" ta="right" {...partSort}>{t('report.revenue')}</SortTh>
                    <Table.Th ta="right">{t('report.partsShare')}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {partRows.map((p) => (
                    <Table.Tr key={p.partId ?? `${p.name}|${p.sku}`}>
                      <Table.Td ff="monospace">{p.sku ?? '—'}</Table.Td>
                      <TextCell>{p.name}</TextCell>
                      <Table.Td ta="right">{p.qty}</Table.Td>
                      <Table.Td ta="right">{formatMoney(p.revenueCents)}</Table.Td>
                      <Table.Td ta="right">{p.sharePct}%</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </ScrollTable>
            </QueryState>
          </Card>
        </Grid.Col>
      </Grid>
    </>
  );
}
