import { AppShell, Burger, Button, Group, NavLink, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconCalendar,
  IconCar,
  IconChartBar,
  IconFileInvoice,
  IconLayoutKanban,
  IconLogout,
  IconPackage,
  IconTruckDelivery,
  IconUserCog,
  IconUsers,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterLink, Outlet, useLocation } from 'react-router';
import type { Role } from '../api/types';
import { useAuth, useUser } from '../auth/AuthContext';
import { LanguageSwitch, Wordmark } from './common';

const NAV: { to: string; label: 'board' | 'appointments' | 'vehicles' | 'customers' | 'partOrders' | 'parts' | 'invoices' | 'reports' | 'staff'; icon: typeof IconCar; roles?: Role[] }[] = [
  { to: '/', label: 'board', icon: IconLayoutKanban },
  { to: '/appointments', label: 'appointments', icon: IconCalendar },
  { to: '/vehicles', label: 'vehicles', icon: IconCar },
  { to: '/customers', label: 'customers', icon: IconUsers },
  { to: '/part-orders', label: 'partOrders', icon: IconTruckDelivery, roles: ['owner', 'advisor'] },
  { to: '/parts', label: 'parts', icon: IconPackage },
  { to: '/invoices', label: 'invoices', icon: IconFileInvoice, roles: ['owner', 'advisor'] },
  { to: '/reports', label: 'reports', icon: IconChartBar, roles: ['owner', 'advisor'] },
  { to: '/staff', label: 'staff', icon: IconUserCog, roles: ['owner'] },
];

/** The frame around every logged-in page: header, side navigation, and the page itself. */
export function Layout() {
  const { t } = useTranslation();
  const [opened, { toggle, close }] = useDisclosure();
  const { logout, can } = useAuth();
  const user = useUser();
  const { pathname } = useLocation();

  return (
    <AppShell header={{ height: 56 }} navbar={{ width: 220, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding="md">
      <AppShell.Header className="no-print">
        <Group h="100%" px="md" justify="space-between">
          <Group gap="sm">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" />
            <Wordmark order={4} />
          </Group>
          <Group gap="sm">
            <LanguageSwitch />
            <Text size="sm" visibleFrom="xs">
              {user.fullName} · <Text span c="dimmed">{t(`roles.${user.role}`)}</Text>
            </Text>
            <Button variant="subtle" size="xs" leftSection={<IconLogout size={16} />} onClick={logout}>
              {t('nav.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs" className="no-print">
        {NAV.filter((item) => !item.roles || can(...item.roles)).map((item) => (
          <NavLink
            key={item.to}
            component={RouterLink}
            to={item.to}
            label={t(`nav.${item.label}`)}
            leftSection={<item.icon size={18} />}
            active={item.to === '/' ? pathname === '/' || pathname.startsWith('/work-orders') : pathname.startsWith(item.to)}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>

      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
    </AppShell>
  );
}
