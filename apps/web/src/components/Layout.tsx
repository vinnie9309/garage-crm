import { AppShell, Badge, Burger, Button, Group, Modal, NavLink, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconBuildingStore,
  IconCalendar,
  IconCar,
  IconChartBar,
  IconDownload,
  IconFileInvoice,
  IconLayoutKanban,
  IconLogout,
  IconPackage,
  IconTruckDelivery,
  IconUserCheck,
  IconUserCog,
  IconUsers,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterLink, Outlet, useLocation } from 'react-router';
import type { Role } from '../api/types';
import { usePendingSignups } from '../lib/useSignups';
import { logout, useCan, useUser } from '../stores/auth';
import { promptInstall, useInstallStore } from '../stores/install';
import { ColorSchemeToggle, LanguageSwitch, Wordmark } from './common';
import { CrashBoundary } from './CrashBoundary';

const NAV: { to: string; label: 'board' | 'appointments' | 'vehicles' | 'customers' | 'partOrders' | 'parts' | 'invoices' | 'reports' | 'staff' | 'signups' | 'shops'; icon: typeof IconCar; roles?: Role[]; adminOnly?: boolean }[] = [
  { to: '/', label: 'board', icon: IconLayoutKanban },
  { to: '/appointments', label: 'appointments', icon: IconCalendar },
  { to: '/vehicles', label: 'vehicles', icon: IconCar },
  { to: '/customers', label: 'customers', icon: IconUsers },
  { to: '/part-orders', label: 'partOrders', icon: IconTruckDelivery, roles: ['owner', 'advisor'] },
  { to: '/parts', label: 'parts', icon: IconPackage },
  { to: '/invoices', label: 'invoices', icon: IconFileInvoice, roles: ['owner', 'advisor'] },
  { to: '/reports', label: 'reports', icon: IconChartBar, roles: ['owner', 'advisor'] },
  { to: '/staff', label: 'staff', icon: IconUserCog, roles: ['owner'] },
  { to: '/signups', label: 'signups', icon: IconUserCheck, adminOnly: true },
  { to: '/shops', label: 'shops', icon: IconBuildingStore, adminOnly: true },
];

/** The frame around every logged-in page: header, side navigation, and the page itself. */
export function Layout() {
  const { t } = useTranslation();
  const [opened, { toggle, close }] = useDisclosure();
  const can = useCan();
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
            <ColorSchemeToggle />
            <Text size="sm" visibleFrom="xs">
              {user.fullName} · <Text span c="dimmed">{t(`roles.${user.role}`)}</Text>
            </Text>
            <Button variant="subtle" size="xs" leftSection={<IconLogout size={16} />} onClick={() => void logout()}>
              {t('nav.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs" className="no-print">
        {NAV.filter((item) => (!item.roles || can(...item.roles)) && (!item.adminOnly || user.isAdmin)).map((item) => (
          <NavLink
            key={item.to}
            component={RouterLink}
            to={item.to}
            label={t(`nav.${item.label}`)}
            leftSection={<item.icon size={18} />}
            rightSection={item.to === '/signups' && <SignupCount />}
            active={item.to === '/' ? pathname === '/' || pathname.startsWith('/work-orders') : pathname.startsWith(item.to)}
            onClick={close}
          />
        ))}
        <InstallLink onClick={close} />
      </AppShell.Navbar>

      <AppShell.Main bg="var(--carm-page)">
        {/* A crashed page keeps the menu; moving to another page clears it. */}
        <CrashBoundary key={pathname}>
          <Outlet />
        </CrashBoundary>
      </AppShell.Main>
    </AppShell>
  );
}

/** How many sign-ups wait for approval, beside the operator's menu item; nothing when none. */
function SignupCount() {
  const { data } = usePendingSignups();
  if (!data?.length) return null;
  return <Badge size="sm" circle>{data.length}</Badge>;
}

/** "Install the app" at the bottom of the menu, shown only where the browser can install it. */
function InstallLink({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  const installWay = useInstallStore((s) => s.way);
  const [iosHelp, { open, close }] = useDisclosure();
  if (!installWay) return null;

  return (
    <>
      <NavLink
        mt="auto"
        label={t('install.button')}
        leftSection={<IconDownload size={18} />}
        onClick={() => {
          onClick();
          if (installWay === 'prompt') void promptInstall();
          else open();
        }}
      />
      <Modal opened={iosHelp} onClose={close} title={t('install.iosTitle')}>
        <Text size="sm">{t('install.iosSteps')}</Text>
      </Modal>
    </>
  );
}
