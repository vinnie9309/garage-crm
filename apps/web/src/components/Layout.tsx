import { AppShell, Burger, Button, Group, NavLink, Text, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconCalendar,
  IconCar,
  IconChartBar,
  IconFileInvoice,
  IconLayoutKanban,
  IconLogout,
  IconPackage,
  IconUsers,
} from '@tabler/icons-react';
import { NavLink as RouterLink, Outlet, useLocation } from 'react-router';
import type { Role } from '../api/types';
import { useAuth, useUser } from '../auth/AuthContext';

const NAV: { to: string; label: string; icon: typeof IconCar; roles?: Role[] }[] = [
  { to: '/', label: 'Job board', icon: IconLayoutKanban },
  { to: '/appointments', label: 'Appointments', icon: IconCalendar },
  { to: '/vehicles', label: 'Vehicles', icon: IconCar },
  { to: '/customers', label: 'Customers', icon: IconUsers },
  { to: '/parts', label: 'Parts', icon: IconPackage },
  { to: '/invoices', label: 'Invoices', icon: IconFileInvoice, roles: ['owner', 'advisor'] },
  { to: '/reports', label: 'Reports', icon: IconChartBar, roles: ['owner', 'advisor'] },
];

const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', advisor: 'Service advisor', mechanic: 'Mechanic' };

/** The frame around every logged-in page: header, side navigation, and the page itself. */
export function Layout() {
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
            <Title order={4}>Garage CRM</Title>
          </Group>
          <Group gap="sm">
            <Text size="sm" visibleFrom="xs">
              {user.fullName} · <Text span c="dimmed">{ROLE_LABEL[user.role]}</Text>
            </Text>
            <Button variant="subtle" size="xs" leftSection={<IconLogout size={16} />} onClick={logout}>
              Log out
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
            label={item.label}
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
