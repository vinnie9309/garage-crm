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
import './i18n';

import { Center, createTheme, Loader, MantineProvider } from '@mantine/core';
import { DatesProvider } from '@mantine/dates';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router';
import { ApiError } from './api/client';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { BoardPage } from './pages/BoardPage';
import { CustomerPage } from './pages/CustomerPage';
import { CustomersPage } from './pages/CustomersPage';
import { InvoicePage } from './pages/InvoicePage';
import { PartOrdersPage } from './pages/PartOrdersPage';
import { OfferPage } from './pages/OfferPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { LoginPage } from './pages/LoginPage';
import { PartsPage } from './pages/PartsPage';
import { RegisterPage } from './pages/RegisterPage';
import { StaffPage } from './pages/StaffPage';
import { ReportsPage } from './pages/ReportsPage';
import { VehiclePage } from './pages/VehiclePage';
import { VehiclesPage } from './pages/VehiclesPage';
import { WorkOrderPage } from './pages/WorkOrderPage';

// Subtle corners everywhere: 2–5px. Badges and pills use 'xl', so they stay at 5px too.
const theme = createTheme({
  primaryColor: 'indigo',
  defaultRadius: 'sm',
  radius: { xs: '2px', sm: '3px', md: '4px', lg: '5px', xl: '5px' },
  fontFamily: 'Onest, system-ui, sans-serif',
  headings: { fontFamily: 'Onest, system-ui, sans-serif' },
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retrying a 4xx (not found, forbidden, invalid) won't change the answer.
      retry: (failures, error) => !(error instanceof ApiError && error.status < 500) && failures < 2,
    },
  },
});

/** Shows the page only to logged-in users; sends everyone else to /login. */
function RequireAuth() {
  const { user } = useAuth();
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
        <Routes key={i18n.language}>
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
        </Routes>
      </BrowserRouter>
    </DatesProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme}>
      <Notifications position="top-right" />
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
