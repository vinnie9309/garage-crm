import { Badge, Card, Stack, Table, Tabs, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconCar } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { WorkOrderListItem, WorkOrderStatus } from '../api/types';
import { AddButton, PageHeader, Plate, QueryState, SearchInput, StatusBadge } from '../components/common';
import { NewWorkOrderModal } from '../components/forms';
import { LinkRow, SortTh, TableCard } from '../components/tables';
import { boardRows, countLabel, noJobs, totalLabel } from '../lib/board';
import { carName, formatDate, STATUS_COLORS } from '../lib/format';
import { type SortColumn, time, useSortedRows } from '../lib/sort';
import { badgeStatus } from '../lib/workOrderFlow';
import { useWorkOrdersByStatus } from '../lib/useWorkOrders';
import { useCan } from '../stores/auth';

/** The open stages of a job, in order. Invoiced and cancelled jobs leave this page. */
const OPEN: WorkOrderStatus[] = ['draft', 'in_progress', 'done'];

const SORTS = {
  opened: { type: 'date', value: (wo) => time(wo.openedAt) },
} satisfies Record<string, SortColumn<WorkOrderListItem>>;

/**
 * Current jobs: every open work order in one table, with a tab per status, so
 * every tab can show its count. Mechanics see only the jobs they have labour
 * lines on (the API filters that).
 */
export function BoardPage() {
  const { t } = useTranslation();
  const can = useCan();
  const [newOpen, newModal] = useDisclosure();
  const [tab, setTab] = useState<'all' | WorkOrderStatus>('all');
  const [search, setSearch] = useState('');
  const { pages, isLoading, error } = useWorkOrdersByStatus(OPEN);
  const { rows, ...sorting } = useSortedRows(boardRows(pages, tab === 'all' ? OPEN : [tab], search), SORTS);

  return (
    <>
      <PageHeader title={t('board.title')}>
        {can('owner', 'advisor') && <AddButton onClick={newModal.open}>{t('board.newWorkOrder')}</AddButton>}
      </PageHeader>
      <Tabs value={tab} onChange={(v) => setTab((v ?? 'all') as typeof tab)} mb="md">
        <Tabs.List>
          <Tabs.Tab value="all" rightSection={<Badge variant="light" color="gray">{totalLabel(pages, OPEN)}</Badge>}>
            {t('board.all')}
          </Tabs.Tab>
          {OPEN.map((status) => (
            <Tabs.Tab key={status} value={status} rightSection={<Badge variant="light" color={STATUS_COLORS.workOrder[status]}>{countLabel(pages[status])}</Badge>}>
              {t(`status.workOrder.${status}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      <SearchInput placeholder={t('board.search')} value={search} onChange={setSearch} />
      <QueryState isLoading={isLoading} error={error}>
        {noJobs(pages, OPEN) && can('owner', 'advisor') ? (
          <CheckIn onAdd={newModal.open} />
        ) : (
          <TableCard minWidth={720} highlightOnHover empty={rows.length === 0 && t('board.empty')}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>№</Table.Th>
                <Table.Th>{t('fields.plate')}</Table.Th>
                <Table.Th>{t('fields.vehicle')}</Table.Th>
                <Table.Th>{t('board.complaintCol')}</Table.Th>
                <Table.Th>{t('fields.status')}</Table.Th>
                <SortTh column="opened" {...sorting}>{t('board.opened')}</SortTh>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((wo) => (
                <LinkRow key={wo.id} to={`/work-orders/${wo.id}`}>
                  <Table.Td fw={600} style={{ boxShadow: `inset 3px 0 var(--mantine-color-${STATUS_COLORS.workOrder[badgeStatus(wo)]}-filled)` }}>
                    {wo.number}
                  </Table.Td>
                  <Table.Td><Plate plate={wo.vehicle.plate} /></Table.Td>
                  <Table.Td>{carName(wo.vehicle)}</Table.Td>
                  <Table.Td w="100%" maw={0}>{/* takes the leftover width; long complaints end in … */}
                    <Text size="sm" truncate>{wo.complaint}</Text>
                    {wo.waitingReason && <Text size="xs" c="dimmed" truncate>{t('workOrder.waitingNote', { reason: wo.waitingReason })}</Text>}
                  </Table.Td>
                  <Table.Td>
                    <StatusBadge kind="workOrder" status={badgeStatus(wo)} />
                  </Table.Td>
                  <Table.Td c="dimmed">{formatDate(wo.openedAt)}</Table.Td>
                </LinkRow>
              ))}
            </Table.Tbody>
          </TableCard>
        )}
      </QueryState>
      <NewWorkOrderModal key={String(newOpen)} opened={newOpen} onClose={newModal.close} />
    </>
  );
}

/** What the front desk sees when no car is in the shop: one step to check one in. */
function CheckIn({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  return (
    <Card withBorder py="xl">
      <Stack align="center" gap="xs">
        <IconCar size={28} stroke={1.5} color="var(--mantine-color-dimmed)" aria-hidden />
        <Text fw={600}>{t('board.checkInTitle')}</Text>
        <Text size="sm" c="dimmed" ta="center" maw={420} mb="sm">
          {t('board.checkInText')}
        </Text>
        <AddButton onClick={onAdd}>{t('board.newWorkOrder')}</AddButton>
      </Stack>
    </Card>
  );
}
