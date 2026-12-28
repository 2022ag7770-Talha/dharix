'use client';

import { ArrowLeft, ShieldAlert, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import {
  ACCESS_DENIED_EVENT,
  getAccessDeniedMessage,
  hasPermission,
  type PermissionKey,
} from '@/lib/permissions';

export function usePermission(permission: PermissionKey) {
  const { user, isLoading } = useAuth();
  const allowed = hasPermission(user, permission);
  const deniedMessage = getAccessDeniedMessage(user, permission);
  return { allowed, isLoading, deniedMessage, user };
}

export function AccessNotGrantedBanner({
  message,
  showBackActions = true,
}: {
  message?: string;
  showBackActions?: boolean;
}) {
  const { user } = useAuth();
  const displayMsg = message || getAccessDeniedMessage(user);

  return (
    <div
      role="alert"
      className="mx-auto my-8 max-w-2xl rounded-2xl border-2 border-rose-500 bg-rose-50 dark:bg-rose-950/40 p-6 shadow-md"
    >
      <div className="flex items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-sm">
          <ShieldAlert className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 className="text-base font-black text-rose-900 dark:text-rose-100">Access Not Granted</h2>
          <p className="text-sm font-medium text-rose-800 dark:text-rose-200 leading-relaxed">{displayMsg}</p>
          {user && (
            <p className="text-[13px] font-mono text-rose-700/80 dark:text-rose-300/80 pt-1">
              Signed in as: {user.name} ({user.storeStaffCode || user.storeRole || user.platformRole || 'USER'})
            </p>
          )}
          {showBackActions && (
            <div className="flex flex-wrap items-center gap-2 pt-3">
              <Link
                href={user?.isDharixManager ? '/manager-admin' : '/pos'}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{user?.isDharixManager ? 'Return to Manager Portal' : 'Return to POS Counter'}</span>
              </Link>
              {user?.storeRole !== 'SALESPERSON' && !user?.isDharixManager && (
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white dark:bg-rose-950 px-4 py-2 text-xs font-bold text-rose-800 dark:text-rose-200 hover:bg-rose-100 transition-colors"
                >
                  <span>Go to Dashboard</span>
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PermissionGuard({
  permission,
  children,
  fallback,
}: {
  permission: PermissionKey;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { allowed, isLoading, deniedMessage } = usePermission(permission);

  if (isLoading) return null;
  if (!allowed) {
    return fallback ? <>{fallback}</> : <AccessNotGrantedBanner message={deniedMessage} />;
  }
  return <>{children}</>;
}

export function GlobalAccessDeniedToast() {
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ title: string; message: string }>).detail;
      setToast({
        title: detail?.title || 'Access Not Granted',
        message:
          detail?.message ||
          'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 6000);
    };
    window.addEventListener(ACCESS_DENIED_EVENT, handler);
    return () => {
      window.removeEventListener(ACCESS_DENIED_EVENT, handler);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (!toast) return null;

  return (
    <div
      role="alert"
      className="fixed right-4 top-16 z-[100] max-w-md rounded-2xl border-2 border-rose-500 bg-rose-600 text-white px-4 py-3.5 shadow-2xl print:hidden animate-in fade-in slide-in-from-top-2"
    >
      <div className="flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-black uppercase tracking-wider">{toast.title}</p>
          <p className="text-xs font-medium text-rose-50 mt-0.5 leading-snug">{toast.message}</p>
        </div>
        <button
          type="button"
          onClick={() => setToast(null)}
          className="rounded-lg p-1 text-rose-100 hover:bg-rose-700"
          aria-label="Dismiss access alert"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
