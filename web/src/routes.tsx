import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Skeleton } from './design/components/index.ts';
import { ROUTE } from './links.ts';

const OverviewPage = lazy(() => import('./pages/overview/OverviewPage.tsx'));
const SpendingPage = lazy(() => import('./pages/spending/SpendingPage.tsx'));
const TransactionsPage = lazy(() => import('./pages/transactions/TransactionsPage.tsx'));
const CardsPage = lazy(() => import('./pages/cards/CardsPage.tsx'));
const InvestmentsPage = lazy(() => import('./pages/investments/InvestmentsPage.tsx'));
const PaymentsPage = lazy(() => import('./pages/payments/PaymentsPage.tsx'));
const InsightsPage = lazy(() => import('./pages/insights/InsightsPage.tsx'));
const ConnectionsPage = lazy(() => import('./pages/connections/ConnectionsPage.tsx'));
const DesignPage = lazy(() => import('./pages/design/DesignPage.tsx'));

function Fallback() {
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Skeleton height={80} radius={20} />
      <Skeleton height={240} radius={20} />
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<Fallback />}>
      <Routes>
        <Route path={ROUTE.overview} element={<OverviewPage />} />
        <Route path={ROUTE.spending} element={<SpendingPage />} />
        <Route path={ROUTE.transactions} element={<TransactionsPage />} />
        <Route path={ROUTE.cards} element={<CardsPage />} />
        <Route path={ROUTE.investments} element={<InvestmentsPage />} />
        <Route path={ROUTE.payments} element={<PaymentsPage />} />
        <Route path={ROUTE.insights} element={<InsightsPage />} />
        <Route path={ROUTE.connections} element={<ConnectionsPage />} />
        <Route path={ROUTE.design} element={<DesignPage />} />
        <Route path="*" element={<Navigate to={ROUTE.overview} replace />} />
      </Routes>
    </Suspense>
  );
}
