'use client';

import { ArrowLeft, LogOut, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { DharixLogo } from '@/components/brand/dharix-logo';
import { useAuth } from '@/contexts/auth-context';

function AccessDeniedContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, logout } = useAuth();

  const reason =
    searchParams.get('reason') ||
    'Access not granted for this user. Your current role does not have permission to open this workspace or route.';

  const homeHref = user?.isSuperAdmin
    ? '/super-admin'
    : user?.isDharixManager
      ? '/manager-admin'
      : user?.storeRole === 'SALESPERSON'
        ? '/pos'
        : user
          ? '/dashboard'
          : '/login';

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#020617] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg p-7 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <DharixLogo size="sm" brandName="Dharix" subtitle="RETAIL ERP" />
          <span className="rounded-lg bg-[#FEF2F2] dark:bg-red-950/60 border border-red-200 dark:border-red-900 px-2.5 py-1 text-xs font-bold text-[#DC2626] dark:text-red-300">
            HTTP 403 · ACCESS_NOT_GRANTED
          </span>
        </div>

        <div
          role="alert"
          className="rounded-2xl border-2 border-[#DC2626] bg-[#FEF2F2] dark:bg-red-950/50 p-5 text-[#DC2626] dark:text-red-200 space-y-2"
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-6 w-6 shrink-0 text-[#DC2626] dark:text-red-400" />
            <h1 className="text-lg font-extrabold tracking-tight text-red-900 dark:text-red-100">
              Access Not Granted
            </h1>
          </div>
          <p className="text-sm font-medium text-red-800 dark:text-red-200 leading-relaxed">
            {reason}
          </p>
        </div>

        {user && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-300">
              Signed in as <strong className="text-slate-900 dark:text-white">{user.email}</strong>
            </span>
            <span className="rounded-md bg-[#EFF6FF] dark:bg-blue-950/60 px-2 py-0.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-300">
              {user.isSuperAdmin
                ? 'SUPER_ADMIN'
                : user.isDharixManager
                  ? 'DHARIX_MANAGER'
                  : user.storeRole || 'USER'}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          {user && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <LogOut className="h-4 w-4" />
              <span>Log Out &amp; Switch Account</span>
            </button>
          )}
          <Link
            href={homeHref}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-5 text-sm font-semibold text-white shadow-sm hover:brightness-110 transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Return to Authorized Workspace</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function AccessDeniedPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F8FAFC] dark:bg-[#020617]" />}>
      <AccessDeniedContent />
    </Suspense>
  );
}
