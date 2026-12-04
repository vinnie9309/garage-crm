import { Badge, Button, Group, Table, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';
import type { AdminShop } from '../api/types';
import { PageHeader, QueryState, SearchInput } from '../components/common';
import { SortTh, TableCard } from '../components/tables';
import { activeThisWeek, daysSince, matchesShop, STALE_DAYS } from '../lib/adminShops';
import { confirmDanger } from '../lib/confirm';
import { showSuccess } from '../lib/errors';
import { formatDate } from '../lib/format';
import { type SortColumn, time, useSortedRows } from '../lib/sort';
import { useAdminShops, useShopAccess } from '../lib/useAdminShops';
import { useUser } from '../stores/auth';

const SORTS = {
  shop: { type: 'text', value: (s) => s.shopName },
  created: { type: 'date', value: (s) => time(s.createdAt) },
  lastActive: { type: 'date', value: (s) => time(s.lastActive) },
  people: { type: 'number', value: (s) => s.people },
  workOrders: { type: 'number', value: (s) => s.workOrders30d },
} satisfies Record<string, SortColumn<AdminShop>>;

/**
 * For the operator only: who uses CaRM. Usage counts only; the shops' own data
 * (customers, cars, invoices) is theirs and never shown here.
 */
export function ShopsPage() {
  const { t } = useTranslation();
  const user = useUser();
  const [search, setSearch] = useState('');
  const { data, isLoading, error } = useAdminShops();
  const { rows, ...sorting } = useSortedRows(data?.filter((s) => matchesShop(s, search)), SORTS);
  const access = useShopAccess((action, shop) =>
    showSuccess(t(action === 'suspend' ? 'shops.suspended' : 'shops.restored', { shop: shop.shopName })),
  );

  if (!user.isAdmin) return <Navigate to="/" replace />;

  const suspend = (shop: AdminShop) =>
    confirmDanger({
      message: t('shops.suspendConfirm', { shop: shop.shopName }),
      confirmLabel: t('shops.suspend'),
      onConfirm: () => access.mutate({ action: 'suspend', shop }),
    });

  return (
    <>
      <PageHeader title={t('shops.title')}>
        {data && (
          <Text size="sm" c="dimmed">
            {t('shops.summary', { count: data.length, active: activeThisWeek(data) })}
          </Text>
        )}
      </PageHeader>
      <SearchInput placeholder={t('shops.search')} value={search} onChange={setSearch} />
      <QueryState isLoading={isLoading} error={error}>
        <TableCard minWidth={820} empty={rows.length === 0 && t('shops.empty')}>
          <Table.Thead>
            <Table.Tr>
              <SortTh column="shop" {...sorting}>{t('signups.shop')}</SortTh>
              <Table.Th>{t('signups.owner')}</Table.Th>
              <SortTh column="created" {...sorting}>{t('shops.created')}</SortTh>
              <SortTh column="lastActive" {...sorting}>{t('shops.lastActive')}</SortTh>
              <SortTh column="people" ta="right" {...sorting}>{t('shops.people')}</SortTh>
              <SortTh column="workOrders" ta="right" {...sorting}>{t('shops.workOrders30d')}</SortTh>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((s) => (
              <Table.Tr key={s.shopId} c={s.suspended ? 'dimmed' : undefined}>
                <Table.Td>
                  <Text size="sm" fw={600} inherit>{s.shopName}</Text>
                  <Text size="xs" c="dimmed">{s.vatNumber ?? '—'}</Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm" inherit>{s.ownerName ?? '—'}</Text>
                  <Text size="xs" c="dimmed">{s.ownerEmail}</Text>
                </Table.Td>
                <Table.Td c="dimmed">{formatDate(s.createdAt)}</Table.Td>
                <Table.Td>
                  <LastActive iso={s.lastActive} />
                </Table.Td>
                <Table.Td ta="right">{s.people}</Table.Td>
                <Table.Td ta="right">{s.workOrders30d}</Table.Td>
                <Table.Td>
                  <Group gap="xs" justify="flex-end" wrap="nowrap">
                    {s.own ? (
                      <Text size="xs" c="dimmed">{t('shops.own')}</Text>
                    ) : s.suspended ? (
                      <>
                        <Badge variant="light" color="gray">{t('shops.suspendedBadge')}</Badge>
                        <Button size="xs" variant="default" onClick={() => access.mutate({ action: 'restore', shop: s })}>
                          {t('shops.restore')}
                        </Button>
                      </>
                    ) : (
                      <Button size="xs" variant="default" onClick={() => suspend(s)}>
                        {t('shops.suspend')}
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </TableCard>
      </QueryState>
    </>
  );
}

/** "today", "3 days ago", or "never"; amber once a shop has been quiet for STALE_DAYS. */
function LastActive({ iso }: { iso: string | null }) {
  const { t } = useTranslation();
  const days = daysSince(iso);
  if (days === null) return <Text size="sm" c="dimmed">{t('shops.never')}</Text>;
  const label = days === 0 ? t('shops.today') : days === 1 ? t('shops.yesterday') : t('shops.daysAgo', { count: days });
  return (
    <Text size="sm" c={days >= STALE_DAYS ? 'var(--mantine-color-yellow-text)' : undefined}>
      {label}
    </Text>
  );
}
