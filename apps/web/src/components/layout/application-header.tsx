'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Clock, Crown, Menu, Receipt, RotateCw, ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DharixLogoMark } from '@/components/brand/dharix-logo';
import { OfflineStatus } from '@/components/feedback/offline-status';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/contexts/auth-context';
import { getNavigationItem } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { AccountMenu } from './account-menu';
import { HelpMenu } from './help-menu';
import { NotificationCenter } from './notification-center';

export type HeaderBreadcrumb = {
  label: string;
  href?: string;
};

type ApplicationHeaderProps = {
  pathname: string;
  onMenuClick: () => void;
  businessName?: string;
  breadcrumbs?: HeaderBreadcrumb[];
  isSidebarOpen?: boolean;
};

function formatTrialCountdown(trialEndsAt?: string | null): string | null {
  if (!trialEndsAt) return null;
  const remainingMs = new Date(trialEndsAt).getTime() - Date.now();
  if (remainingMs <= 0) return 'Ended';
  const totalMinutes = Math.floor(remainingMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export function ApplicationHeader({
  pathname,
  onMenuClick,
  businessName,
  breadcrumbs,
  isSidebarOpen,
}: ApplicationHeaderProps) {
  const queryClient = useQueryClient();
  const { user, isTrialing, isTrialExpired } = useAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [countdownLabel, setCountdownLabel] = useState<string | null>(() =>
    formatTrialCountdown(user?.company?.trialEndsAt),
  );
  const currentItem = getNavigationItem(pathname);

  useEffect(() => {
    const update = () => setCountdownLabel(formatTrialCountdown(user?.company?.trialEndsAt));
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [user?.company?.trialEndsAt]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await queryClient.invalidateQueries();
    setTimeout(() => setIsRefreshing(false), 500);
  };

  const activeStoreLabel = user?.activeStore
    ? `${user.activeStore.displayName || user.activeStore.name}${user.activeStore.city ? ` · ${user.activeStore.city}` : ''}`
    : (businessName ?? 'Super Mart');

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-background/95 px-3 sm:px-5 lg:px-6 backdrop-blur shadow-xs">
      {/* Left: Brand (when sidebar closed) + Hamburger Menu Toggle + Breadcrumbs */}
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        {/* Brand logo when sidebar is closed */}
        {!isSidebarOpen && (() => {
          const isPlatformAdminView =
            pathname.startsWith('/super-admin') || pathname.startsWith('/manager-admin');
          const brandLabel = isPlatformAdminView
            ? 'Dharix'
            : user?.activeStore?.displayName || user?.activeStore?.name || 'Dharix';
          return (
            <Link
              href={isPlatformAdminView ? pathname : '/dashboard'}
              className="flex shrink-0 items-center gap-2 text-foreground mr-0.5"
              title={brandLabel}
            >
              <DharixLogoMark
                size="sm"
                letter={isPlatformAdminView ? 'D' : brandLabel.trim().charAt(0).toUpperCase()}
                logoUrl={isPlatformAdminView ? null : user?.activeStore?.logoUrl}
                alt={brandLabel}
              />
              <span className="hidden md:inline max-w-[140px] truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                {brandLabel}
              </span>
            </Link>
          );
        })()}

        {/* Hamburger Menu Toggle (Works on both Desktop & Mobile to Open/Close the Sidebar) */}
        <button
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-all shadow-xs',
            !isSidebarOpen && 'bg-primary/10 text-primary border-primary/30',
          )}
          type="button"
          aria-label={isSidebarOpen ? 'Close sidebar navigation' : 'Open sidebar navigation'}
          title={isSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          onClick={onMenuClick}
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Breadcrumb & Store Label */}
        <div className="min-w-[96px] flex-1 overflow-hidden">
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-foreground">
            {(breadcrumbs ?? [{ label: currentItem?.label ?? 'Workspace' }]).map((breadcrumb, index) => (
              <span className="flex min-w-0 items-center gap-1" key={`${breadcrumb.label}-${index}`}>
                {index > 0 ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
                {breadcrumb.href ? (
                  <Link className="truncate text-muted-foreground hover:text-foreground transition-colors" href={breadcrumb.href}>
                    {breadcrumb.label}
                  </Link>
                ) : (
                  <span className="truncate">{breadcrumb.label}</span>
                )}
              </span>
            ))}
          </div>
          <p className="hidden truncate text-[13px] text-muted-foreground sm:block">
            {activeStoreLabel}
          </p>
        </div>
      </div>

      {/* Right: Trial Countdown Badge + Return to Platform (if Super Admin impersonating) + Store ERP Shortcuts + Controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        {user?.isSuperAdmin && (
          <Link
            href="/super-admin"
            className="hidden xl:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-blue-500/35 bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300 text-xs font-bold hover:bg-[#1D4ED8] hover:text-white transition-colors whitespace-nowrap"
            title="Return to Platform Super Admin Control Plane"
          >
            <Crown className="h-3.5 w-3.5 shrink-0" />
            <span>Platform Control</span>
          </Link>
        )}

        {/* Compact Non-Intrusive Trial Countdown Badge */}
        {isTrialing && countdownLabel && (
          <Link
            href="/subscription"
            title="3-Day Free Trial active — click to view or upgrade plans"
            className="hidden xl:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[13px] font-bold hover:bg-amber-500/20 transition-colors whitespace-nowrap"
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>Trial: {countdownLabel}</span>
          </Link>
        )}

        {isTrialExpired && (
          <Link
            href="/subscription"
            title="Your 3-day free trial has ended — choose a plan to continue"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-destructive/40 bg-destructive/15 text-destructive text-[13px] font-bold hover:bg-destructive/20 transition-colors whitespace-nowrap"
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>Trial Ended</span>
          </Link>
        )}

        {/* Quick Point-of-Sale Action Button (Toggles Return/Exchange Mode when already on /pos) */}
        {pathname === '/pos' ? (
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('dharix-pos-toggle-mode'));
              }
            }}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 lg:px-3 rounded-lg bg-primary text-primary-foreground font-bold text-xs shadow-xs hover:bg-primary/90 transition-all active:scale-95 whitespace-nowrap"
            title="Switch between POS Sale Mode and Return / Exchange Mode"
          >
            <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden xl:inline">Sale &amp; Return (POS)</span>
            <span className="xl:hidden">POS</span>
          </button>
        ) : (
          <Link
            href="/pos"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 xl:px-3 rounded-lg bg-primary text-primary-foreground font-bold text-xs shadow-xs hover:bg-primary/90 transition-all active:scale-95 whitespace-nowrap"
            title="Open Point of Sale (POS) Counter"
          >
            <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden xl:inline">Sale &amp; Return (POS)</span>
            <span className="xl:hidden">POS</span>
          </Link>
        )}

        {/* Today's Sales & Clock In/Out Quick Header Controls (Owner / Store Manager on wide viewports) */}
        {(user?.storeRole === 'COMPANY_OWNER' || user?.storeRole === 'STORE_MANAGER' || user?.isSuperAdmin) && (
          <>
            {pathname === '/pos' ? (
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('dharix-pos-open-today-sales'));
                  }
                }}
                className="hidden 2xl:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-border bg-card text-foreground font-bold text-xs shadow-xs hover:bg-muted transition-all whitespace-nowrap"
                title="Open Today's Mid-Day Sales Drawer"
              >
                <Receipt className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>Today&apos;s Sales</span>
              </button>
            ) : (
              <Link
                href="/pos?drawer=today-sales"
                className="hidden 2xl:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-border bg-card text-foreground font-bold text-xs shadow-xs hover:bg-muted transition-all whitespace-nowrap"
                title="Open Today's Mid-Day Sales Drawer"
              >
                <Receipt className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>Today&apos;s Sales</span>
              </Link>
            )}
            <Link
              href="/employees"
              className="hidden 2xl:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold text-xs hover:bg-emerald-500/20 transition-all whitespace-nowrap"
              title="Staff Clock In / Out & Shift Attendance"
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Clock In / Out</span>
            </Link>
          </>
        )}

        {/* Live Refresh Trigger */}
        <button
          type="button"
          onClick={handleRefresh}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-all shadow-xs"
          title="Refresh live workspace data"
          aria-label="Refresh data"
        >
          <RotateCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin text-primary')} />
        </button>

        <div className="hidden sm:flex items-center gap-1 border-l border-border pl-1.5">
          <OfflineStatus />
          <NotificationCenter />
          <HelpMenu />
        </div>

        <ThemeToggle />
        <AccountMenu />
      </div>
    </header>
  );
}
