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
import './clickable.css';
import './plate.css';
import './i18n';

import { Center, Loader, MantineProvider } from '@mantine/core';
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
import { LegalPage } from './pages/LegalPage';
import { LoginPage } from './pages/LoginPage';
import { OfferPage } from './pages/OfferPage';
import { PartOrdersPage } from './pages/PartOrdersPage';
import { PartsPage } from './pages/PartsPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReportsPage } from './pages/ReportsPage';
import { StaffPage } from './pages/StaffPage';
import { ShopsPage } from './pages/ShopsPage';
import { SignupsPage } from './pages/SignupsPage';
import { VehiclePage } from './pages/VehiclePage';
import { VehiclesPage } from './pages/VehiclesPage';
import { WorkOrderPage } from './pages/workOrder/WorkOrderPage';
import { initAuth, useAuthStore } from './stores/auth';
import { cssVariablesResolver, printInLight, theme } from './theme';
import { ModalsProvider } from '@mantine/modals';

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
          <Route path="/terms" element={<LegalPage page="terms" />} />
          <Route path="/privacy" element={<LegalPage page="privacy" />} />
          <Route path="/dpa" element={<LegalPage page="dpa" />} />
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
              <Route path="signups" element={<SignupsPage />} />
              <Route path="shops" element={<ShopsPage />} />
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
printInLight();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Light or dark follows the device until the user picks one in the header. */}
    <MantineProvider theme={theme} defaultColorScheme="auto" cssVariablesResolver={cssVariablesResolver}>
      <Notifications position="top-right" />
      <ModalsProvider>
        <QueryClientProvider client={queryClient}>
          <CrashBoundary>
            <App />
          </CrashBoundary>
        </QueryClientProvider>
      </ModalsProvider>
    </MantineProvider>
  </StrictMode>,
);
