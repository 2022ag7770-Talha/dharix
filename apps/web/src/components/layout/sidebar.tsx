'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronsUpDown, Lock, MapPin, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DharixLogo } from '@/components/brand/dharix-logo';
import { useAuth } from '@/contexts/auth-context';
import { navigationItems, isNavigationItemActive } from '@/lib/navigation';
import { cn } from '@/lib/utils';

type SidebarProps = {
  pathname: string;
  isOpen: boolean;
  onClose: () => void;
};

// Advanced modules restricted with a lock tooltip during the 3-day free trial
const TRIAL_LOCKED_ROUTES = new Set(['/reports', '/suppliers']);
// Heavy ERP modules hidden cleanly for SIMPLE_SHOP ("Express Register") accounts
const SIMPLE_SHOP_HIDDEN_ROUTES = new Set(['/suppliers', '/employees', '/categories', '/invoice-setup']);

export function Sidebar({ pathname, isOpen, onClose }: SidebarProps) {
  const { user, switchStore } = useAuth();
  const queryClient = useQueryClient();
  const [isSwitchingStore, setIsSwitchingStore] = useState(false);

  const permissions = user?.role?.permissions;
  const isTrialPlan = user?.company?.planTier === 'TRIAL';
  const isSimpleShopPlan = user?.company?.planTier === 'SIMPLE_SHOP';
  const accessibleStores = user?.stores ?? [];
  const hasMultipleStores = accessibleStores.length > 1;
  const activeStore = user?.activeStore ?? accessibleStores[0] ?? null;

  const isPermitted = (item: (typeof navigationItems)[number]) => {
    // Keep SIMPLE_SHOP ("Express Register") workspace focused and clutter-free
    if (isSimpleShopPlan && SIMPLE_SHOP_HIDDEN_ROUTES.has(item.href)) {
      return false;
    }
    // Store Managers are strictly restricted from owner-only subscription billing changes
    if (item.href === '/subscription' && user?.storeRole === 'STORE_MANAGER') {
      return false;
    }
    if (
      (item.href === '/settings' ||
        item.href === '/invoice-setup' ||
        item.href === '/subscription' ||
        item.href === '/suppliers' ||
        item.href === '/expenses' ||
        item.href === '/reports') &&
      user?.storeRole === 'SALESPERSON'
    ) {
      return false;
    }
    if (!permissions || !item.permissionKey) return true;
    return permissions[item.permissionKey] !== false;
  };
  const primaryItems = navigationItems.filter((item) => item.section === 'primary' && isPermitted(item));
  const secondaryItems = navigationItems.filter((item) => item.section === 'secondary' && isPermitted(item));

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleStoreChange = async (nextStoreId: string) => {
    if (!nextStoreId || nextStoreId === activeStore?.id) return;
    setIsSwitchingStore(true);
    try {
      const ok = await switchStore(nextStoreId);
      if (ok) {
        await queryClient.invalidateQueries();
      }
    } finally {
      setIsSwitchingStore(false);
    }
  };

  return (
    <>
      {/* Mobile Backdrop (when open on screens < 1024px) */}
      <div
        className={cn(
          'fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs transition-opacity duration-300 lg:hidden',
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        )}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Unified Dark Navy #0B1E3B Sidebar Container */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-white/10 bg-[#0B1E3B] text-slate-100 transition-all duration-300 ease-in-out lg:static lg:z-auto shrink-0 select-none',
          isOpen
            ? 'w-64 translate-x-0 opacity-100'
            : '-translate-x-full w-0 opacity-0 pointer-events-none border-r-0 lg:w-0 lg:-translate-x-full lg:opacity-0 lg:pointer-events-none lg:border-r-0',
        )}
        style={{ willChange: 'width, transform' }}
      >
        {/* Sidebar Brand Header with Standardized Dharix Lockup & White-Label Store Override */}
        <div className="flex h-16 items-center justify-between gap-2 border-b border-white/10 px-4 shrink-0">
          {(() => {
            const isPlatformAdminView =
              pathname.startsWith('/super-admin') || pathname.startsWith('/manager-admin');
            const displayBrandName = isPlatformAdminView
              ? 'Dharix'
              : activeStore?.displayName || activeStore?.name || 'Dharix';
            const displaySubtitle = isPlatformAdminView
              ? 'RETAIL ERP'
              : activeStore?.tagline ||
              (activeStore?.showPoweredByDharix === false
                ? activeStore?.city || 'RETAIL ERP'
                : 'RETAIL ERP');
            return (
              <Link
                className="flex min-w-0 flex-1 items-center rounded-lg text-white focus-visible:ring-2 focus-visible:ring-blue-400"
                href={isPlatformAdminView ? pathname : '/dashboard'}
                onClick={() => {
                  if (window.innerWidth < 1024) onClose();
                }}
                title={displayBrandName}
              >
                <DharixLogo
                  size="sm"
                  brandName={displayBrandName}
                  subtitle={displaySubtitle}
                  logoUrl={isPlatformAdminView ? null : activeStore?.logoUrl}
                  inverted
                />
              </Link>
            );
          })()}

          {/* Close Sidebar Button (works on both Desktop and Mobile!) */}
          <button
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            type="button"
            aria-label="Close navigation sidebar"
            title="Close sidebar"
            onClick={onClose}
          >
            <ChevronLeft className="h-4 w-4 hidden lg:block" />
            <X className="h-4 w-4 lg:hidden" />
          </button>
        </div>

        {/* Navigation Items List */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4" aria-label="Primary navigation">
          <div>
            <p className="px-3 pb-1.5 text-xs font-bold uppercase tracking-[0.15em] text-slate-300/80">
              Workspace
            </p>
            <div className="space-y-1">
              {primaryItems.map((item) => (
                <NavigationLink
                  key={item.href}
                  item={item}
                  pathname={pathname}
                  lockedForTrial={isTrialPlan && TRIAL_LOCKED_ROUTES.has(item.href)}
                  onClose={() => {
                    if (window.innerWidth < 1024) onClose();
                  }}
                />
              ))}
            </div>
          </div>

          {secondaryItems.length > 0 && (
            <div className="pt-2 border-t border-white/10">
              <p className="px-3 pb-1.5 text-xs font-bold uppercase tracking-[0.15em] text-slate-300/80">
                Manage
              </p>
              <div className="space-y-1">
                {secondaryItems.map((item) => (
                  <NavigationLink
                    key={item.href}
                    item={item}
                    pathname={pathname}
                    lockedForTrial={false}
                    onClose={() => {
                      if (window.innerWidth < 1024) onClose();
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </nav>

        {/* Bottom Store Profile Card (with Branch Switcher ONLY when user has multiple stores) */}
        <div className="border-t border-white/10 p-3 shrink-0">
          <div className="p-2.5 rounded-xl bg-white/5 border border-white/15 space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-200">Store</p>
              {activeStore?.city && (
                <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-slate-300">
                  <MapPin className="h-3 w-3" />
                  {activeStore.city}
                </span>
              )}
            </div>

            {hasMultipleStores ? (
              <div className="relative">
                <select
                  aria-label="Switch active store branch"
                  value={activeStore?.id ?? ''}
                  disabled={isSwitchingStore}
                  onChange={(e) => handleStoreChange(e.target.value)}
                  className="w-full appearance-none rounded-lg border border-white/20 bg-[#08152b] pr-7 pl-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-blue-400/50 disabled:opacity-60 cursor-pointer"
                >
                  {accessibleStores.map((store) => (
                    <option key={store.id} value={store.id} className="bg-[#0B1E3B] text-white">
                      {store.displayName || store.name} ({store.city})
                    </option>
                  ))}
                </select>
                <ChevronsUpDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-300" />
              </div>
            ) : (
              <p
                className="truncate text-xs font-bold text-white"
                title={activeStore?.displayName || activeStore?.name || user?.activeBusinessName || 'Super Mart'}
              >
                {activeStore?.displayName || activeStore?.name || user?.activeBusinessName || 'Super Mart'}
              </p>
            )}

            <p className="text-xs text-emerald-300 font-semibold flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse"></span>
              {isSwitchingStore ? 'Switching branch...' : `Active ${activeStore?.registerNumber ?? 'Register #1'}`}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}

function NavigationLink({
  item,
  pathname,
  lockedForTrial,
  onClose,
}: {
  item: (typeof navigationItems)[number];
  pathname: string;
  lockedForTrial: boolean;
  onClose: () => void;
}) {
  const Icon = item.icon;
  const active = isNavigationItemActive(pathname, item.href);

  if (lockedForTrial) {
    return (
      <Link
        href="/subscription"
        onClick={onClose}
        title={`${item.label} is locked during the 3-day free trial — upgrade to Basic, Pro, or Enterprise to unlock`}
        className="group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-300/60 hover:bg-white/10 hover:text-white transition-all duration-150"
      >
        <Icon className="h-4 w-4 shrink-0 text-slate-400/70" aria-hidden="true" />
        <span className="truncate">{item.label}</span>
        <span
          className="ml-auto inline-flex items-center gap-1 rounded bg-amber-400/15 px-1.5 py-0.5 text-xs font-bold text-amber-300"
          title="Upgrade plan to unlock"
        >
          <Lock className="h-2.5 w-2.5" />
          <span>Pro</span>
        </span>
      </Link>
    );
  }

  return (
    <Link
      className={cn(
        'group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-all duration-150',
        active
          ? 'bg-gradient-to-r from-[#163A70] to-[#1D4ED8] text-white shadow-sm ring-1 ring-blue-300/30'
          : 'text-slate-200 hover:bg-white/10 hover:text-white',
      )}
      href={item.href}
      aria-current={active ? 'page' : undefined}
      onClick={onClose}
    >
      <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-white' : 'text-slate-300 group-hover:text-white')} aria-hidden="true" />
      <span className="truncate">{item.label}</span>
      {item.availability === 'planned' ? (
        <span className="ml-auto text-xs font-bold uppercase tracking-wider bg-white/10 text-slate-200 px-1.5 py-0.5 rounded">
          Soon
        </span>
      ) : null}
    </Link>
  );
}
