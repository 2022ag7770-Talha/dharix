'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { LoadingState } from '@/components/feedback/loading-state';
import { useAuth } from '@/contexts/auth-context';

const BILLING_PATHS = ['/subscription', '/settings/subscription'];
const STORE_BACKOFFICE_PATHS = [
  '/dashboard',
  '/sales',
  '/products',
  '/categories',
  '/expenses',
  '/reports',
  '/employees',
  '/suppliers',
  '/settings',
  '/invoice-setup',
  '/subscription',
];
const STORE_ALL_PATHS = [
  ...STORE_BACKOFFICE_PATHS,
  '/pos',
  '/inventory',
  '/customers',
  '/my-shift',
  '/my-commission',
];

function matchesAny(pathname: string | null, prefixes: string[]) {
  if (!pathname) return false;
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, isTrialExpired } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isBillingRoute = matchesAny(pathname, BILLING_PATHS);
  const isSuperAdminRoute = pathname === '/super-admin' || pathname?.startsWith('/super-admin/');
  const isManagerAdminRoute = pathname === '/manager-admin' || pathname?.startsWith('/manager-admin/');
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const isDharixManager = Boolean(user?.isDharixManager);
  const isStoreManager = !isSuperAdmin && !isDharixManager && user?.storeRole === 'STORE_MANAGER';
  const isSalesperson = !isSuperAdmin && !isDharixManager && user?.storeRole === 'SALESPERSON';

  const deniedReason =
    isSuperAdminRoute && !isSuperAdmin
      ? 'Platform Super-Admin privileges are required.'
      : isManagerAdminRoute && !isDharixManager && !isSuperAdmin
        ? 'Dharix Account Manager privileges are required.'
        : isDharixManager && !isSuperAdmin && matchesAny(pathname, STORE_ALL_PATHS)
          ? 'Dharix Account Managers operate exclusively inside the Regional Support Desk.'
          : isStoreManager && isBillingRoute
            ? 'Subscription & billing controls are restricted to the Company Owner.'
            : isSalesperson && matchesAny(pathname, STORE_BACKOFFICE_PATHS)
              ? 'Back-office ERP settings, reports, and pricing controls are restricted for Salesperson accounts.'
              : null;

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login');
      return;
    }
    if (!isLoading && isAuthenticated && deniedReason) {
      router.replace(`/access-denied?reason=${encodeURIComponent(deniedReason)}`);
      return;
    }
    if (
      !isLoading &&
      isAuthenticated &&
      !isSuperAdmin &&
      !isDharixManager &&
      isTrialExpired &&
      !isBillingRoute
    ) {
      router.replace('/subscription');
    }
  }, [
    isAuthenticated,
    isLoading,
    isSuperAdmin,
    isDharixManager,
    deniedReason,
    isTrialExpired,
    isBillingRoute,
    router,
  ]);

  if (isLoading) {
    return <LoadingState label="Loading session..." />;
  }

  if (!isAuthenticated) {
    return null;
  }

  if (deniedReason) {
    return <LoadingState label="Verifying workspace access..." />;
  }

  if (!isSuperAdmin && !isDharixManager && isTrialExpired && !isBillingRoute) {
    return <LoadingState label="Redirecting to subscription plans..." />;
  }

  return <>{children}</>;
}
