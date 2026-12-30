'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Building2,
  ChevronLeft,
  CreditCard,
  Database,
  LayoutDashboard,
  Menu,
  Search,
  Settings2,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GlobalAccessDeniedToast } from '@/components/auth/permission-guard';
import { DharixLogo } from '@/components/brand/dharix-logo';
import { PanelErrorBoundary } from '@/components/feedback/panel-error-boundary';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';
import { cn } from '@/lib/utils';
import { AccountMenu } from './account-menu';
import { NotificationCenter } from './notification-center';

const SUPER_ADMIN_NAV = [
  { label: 'Overview & MRR', href: '/super-admin', icon: LayoutDashboard, exact: true },
  { label: 'Companies & Tenants', href: '/super-admin/companies', icon: Building2 },
  { label: 'Payment Verification', href: '/super-admin/payments', icon: CreditCard, showPendingBadge: true },
  { label: 'Subscription Plans', href: '/super-admin/plans', icon: Settings2 },
  { label: 'Dharix Account Managers', href: '/super-admin/managers', icon: ShieldCheck },
  { label: 'Security & Activity Audit', href: '/super-admin/security', aliases: ['/super-admin/audit'], icon: Activity },
  { label: 'Backups & System Health', href: '/super-admin/backups', icon: Database },
  { label: 'Platform Payment Accounts', href: '/super-admin/settings', icon: Wallet },
];

export function SuperAdminShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [platformSearch, setPlatformSearch] = useState('');

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem('dharix-sa-sidebar-open') : null;
    if (stored !== null) {
      setSidebarOpen(stored === 'true');
    }
  }, []);

  const overviewQuery = useQuery({
    queryKey: ['super-admin-overview'],
    queryFn: resources.superAdminOverview,
    enabled: Boolean(user?.isSuperAdmin),
    staleTime: 30_000,
  });

  const pendingPaymentsCount = overviewQuery.data?.kpis?.pendingPaymentsCount ?? 0;

  const activeNav =
    SUPER_ADMIN_NAV.find((item) => {
      if (item.exact) return pathname === item.href;
      if (pathname === item.href || pathname?.startsWith(`${item.href}/`)) return true;
      const aliases = (item as { aliases?: string[] }).aliases;
      return Boolean(aliases?.some((a) => pathname === a || pathname?.startsWith(`${a}/`)));
    }) ?? SUPER_ADMIN_NAV[0];

  const handleToggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('dharix-sa-sidebar-open', String(next));
      }
      return next;
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = platformSearch.trim();
    router.push(q ? `/super-admin/companies?q=${encodeURIComponent(q)}` : '/super-admin/companies');
  };

  return (
    <div className="flex h-screen max-h-screen w-full max-w-full overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Mobile Backdrop */}
      <div
        className={cn(
          'fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-300 lg:hidden',
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        )}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      {/* Shell A — Unified Dark Navy #0B1E3B Platform Super Admin Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-white/10 bg-[#0B1E3B] text-slate-100 transition-all duration-300 ease-in-out lg:static lg:z-auto shrink-0 select-none',
          sidebarOpen
            ? 'w-64 translate-x-0 opacity-100'
            : '-translate-x-full w-0 opacity-0 pointer-events-none border-r-0 lg:w-0 lg:-translate-x-full lg:opacity-0 lg:pointer-events-none lg:border-r-0',
        )}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between gap-2 border-b border-white/10 px-4 shrink-0">
          <Link
            href="/super-admin"
            onClick={() => {
              if (window.innerWidth < 1024) setSidebarOpen(false);
            }}
            className="flex min-w-0 flex-1 items-center rounded-lg"
          >
            <DharixLogo size="sm" brandName="Dharix" subtitle="RETAIL ERP" inverted />
          </Link>
          <button
            type="button"
            onClick={handleToggleSidebar}
            aria-label="Collapse platform sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <ChevronLeft className="h-4 w-4 hidden lg:block" />
            <X className="h-4 w-4 lg:hidden" />
          </button>
        </div>

        {/* Platform Identity Badge */}
        <div className="px-4 py-3 border-b border-white/10">
          <div className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-100">
              Platform Control
            </span>
            <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse" />
          </div>
        </div>

        {/* Navigation Links (Platform-Only — Zero Store POS Items) */}
        <nav aria-label="Platform Super Admin Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          <p className="px-3 pb-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-300/80">
            Platform Modules
          </p>
          {SUPER_ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const aliases = (item as { aliases?: string[] }).aliases;
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href ||
                pathname?.startsWith(`${item.href}/`) ||
                Boolean(aliases?.some((a) => pathname === a || pathname?.startsWith(`${a}/`)));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => {
                  if (window.innerWidth < 1024) setSidebarOpen(false);
                }}
                className={cn(
                  'group flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
                  active
                    ? 'bg-gradient-to-r from-[#163A70] to-[#1D4ED8] text-white shadow-sm ring-1 ring-blue-300/30'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white',
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      active ? 'text-white' : 'text-slate-300 group-hover:text-white',
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.showPendingBadge && pendingPaymentsCount > 0 && (
                  <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#DC2626] px-1.5 text-xs font-black text-white">
                    {pendingPaymentsCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Bottom Platform Status Card (No Active Register / No Store Switcher) */}
        <div className="border-t border-white/10 p-3 shrink-0">
          <div className="rounded-xl border border-white/15 bg-white/5 p-3 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-200">
              Dharix Cloud Infrastructure
            </p>
            <p className="text-xs text-slate-200 font-medium truncate">
              {overviewQuery.data?.kpis?.totalCompanies ?? 0} Registered Tenants · PKR SaaS
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area: Unified Crisp Top Header + Independently Scrollable Workspace */}
      <div className="flex min-w-0 flex-1 flex-col h-screen max-h-screen overflow-hidden bg-[#F8FAFC] dark:bg-[#020617]">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 sm:px-6 shadow-xs">
          {/* Left: Toggle + Platform Breadcrumb */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={handleToggleSidebar}
              aria-label="Toggle platform navigation"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <Menu className="h-4 w-4" />
            </button>
            {!sidebarOpen && (
              <Link href="/super-admin" className="hidden sm:flex shrink-0 items-center">
                <DharixLogo size="sm" brandName="Dharix" subtitle="RETAIL ERP" />
              </Link>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="hidden md:inline rounded-lg bg-[#EFF6FF] dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2.5 py-0.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-300 whitespace-nowrap">
                  Dharix · Platform Control
                </span>
                <span className="truncate text-sm font-bold text-slate-900 dark:text-white">{activeNav.label}</span>
              </div>
            </div>
          </div>

          {/* Right: Platform Search + System Alerts Bell + Theme Toggle + Super Admin Profile */}
          <div className="flex shrink-0 items-center gap-2">
            <form onSubmit={handleSearchSubmit} className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
              <input
                value={platformSearch}
                onChange={(e) => setPlatformSearch(e.target.value)}
                placeholder="Search tenants, emails, plans..."
                className="h-9 w-56 lg:w-64 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </form>
            <NotificationCenter />
            <ThemeToggle />
            <AccountMenu />
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
          <PanelErrorBoundary homeHref="/super-admin" homeLabel="Return to Super Admin" panelName="Super Admin">
            {children}
          </PanelErrorBoundary>
        </main>
        <GlobalAccessDeniedToast />
      </div>
    </div>
  );
}
