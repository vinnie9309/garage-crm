import '@mantine/core/styles.css';
import '@mantine/dates/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/charts/styles.css';
// Self-hosted fonts: Onest for the UI, Unbounded for the CaRM wordmark only.
import '@fontsource/onest/400.css';
import '@fontsource/onest/500.css';
import '@fontsource/onest/600.css';
import '@fontsource/onest/700.css';
import '@fontsource/unbounded/600.css';
import './print.css';
import './inputs.css';
import './i18n';

import { Center, createTheme, Loader, MantineProvider, Modal, Table } from '@mantine/core';
import { DatesProvider } from '@mantine/dates';
import { Notifications } from '@mantine/notifications';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, Navigate, Outlet, Route } from 'react-router';
import { CrashBoundary } from './components/CrashBoundary';
import { Layout } from './components/Layout';
import { queryClient } from './lib/queryClient';
import { initSentry, SentryRoutes } from './lib/sentry';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { BoardPage } from './pages/BoardPage';
import { CustomerPage } from './pages/CustomerPage';
import { CustomersPage } from './pages/CustomersPage';
import { InvoicePage } from './pages/InvoicePage';
import { InvoicesPage } from './pages/InvoicesPage';
import { LoginPage } from './pages/LoginPage';
import { OfferPage } from './pages/OfferPage';
import { PartOrdersPage } from './pages/PartOrdersPage';
import { PartsPage } from './pages/PartsPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReportsPage } from './pages/ReportsPage';
import { StaffPage } from './pages/StaffPage';
import { VehiclePage } from './pages/VehiclePage';
import { VehiclesPage } from './pages/VehiclesPage';
import { WorkOrderPage } from './pages/workOrder/WorkOrderPage';
import { initAuth, useAuthStore } from './stores/auth';

// Subtle corners everywhere: 2–5px. Badges and pills use 'xl', so they stay at 5px too.
const theme = createTheme({
  primaryColor: 'indigo',
  defaultRadius: 'sm',
  radius: { xs: '2px', sm: '3px', md: '4px', lg: '5px', xl: '5px' },
  fontFamily: 'Onest, system-ui, sans-serif',
  headings: { fontFamily: 'Onest, system-ui, sans-serif' },
  components: {
    Modal: Modal.extend({ defaultProps: { centered: true } }), // in the middle of the screen, not near the top
    // Table cells stay on one line, and a table too wide for the screen scrolls sideways.
    // Free text (a job, a part, a complaint) goes in a TextCell, which wraps between words.
    Table: Table.extend({ styles: { th: { whiteSpace: 'nowrap' }, td: { whiteSpace: 'nowrap' } } }),
  },
});

/** Shows the page only to logged-in users; sends everyone else to /login. */
function RequireAuth() {
  const user = useAuthStore((s) => s.user);
  if (user === undefined) {
    return (
      <Center mih="100vh">
        <Loader />
      </Center>
    );
  }
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}

/**
 * Re-renders every page when the language changes (keyed by language), so
 * money and dates that are formatted outside `t()` switch too. Cached data stays.
 */
function App() {
  const { i18n } = useTranslation();
  return (
    <DatesProvider settings={{ locale: i18n.language, firstDayOfWeek: 1 }}>
      <BrowserRouter>
        <SentryRoutes key={i18n.language}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<Layout />}>
              <Route index element={<BoardPage />} />
              <Route path="work-orders/:id" element={<WorkOrderPage />} />
              <Route path="work-orders/:id/offer" element={<OfferPage />} />
              <Route path="appointments" element={<AppointmentsPage />} />
              <Route path="vehicles" element={<VehiclesPage />} />
              <Route path="vehicles/:id" element={<VehiclePage />} />
              <Route path="customers" element={<CustomersPage />} />
              <Route path="customers/:id" element={<CustomerPage />} />
              <Route path="part-orders" element={<PartOrdersPage />} />
              <Route path="parts" element={<PartsPage />} />
              <Route path="invoices" element={<InvoicesPage />} />
              <Route path="invoices/:id" element={<InvoicePage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="staff" element={<StaffPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </SentryRoutes>
      </BrowserRouter>
    </DatesProvider>
  );
}

initSentry(); // first, so it sees everything that follows
void initAuth();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme}>
      <Notifications position="top-right" />
      <QueryClientProvider client={queryClient}>
        <CrashBoundary>
          <App />
        </CrashBoundary>
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
