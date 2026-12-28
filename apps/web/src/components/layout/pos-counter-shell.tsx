'use client';

import {
  Award,
  Boxes,
  ChevronLeft,
  Clock,
  Keyboard,
  Menu,
  ShoppingCart,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GlobalAccessDeniedToast } from '@/components/auth/permission-guard';
import { DharixLogo } from '@/components/brand/dharix-logo';
import { OfflineStatus } from '@/components/feedback/offline-status';
import { PanelErrorBoundary } from '@/components/feedback/panel-error-boundary';
import { KeyboardShortcutsModal, triggerKeyboardShortcutsModal } from '@/components/pos/keyboard-shortcuts-modal';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/utils';
import { AccountMenu } from './account-menu';
import { ContactVerificationBanner } from './contact-verification-banner';

const COUNTER_NAV = [
  { label: 'POS Counter', href: '/pos', icon: ShoppingCart },
  { label: 'Customer Lookup', href: '/customers', icon: Users },
  { label: 'Stock Availability', href: '/inventory', icon: Boxes },
  { label: 'My Shift & Attendance', href: '/my-shift', icon: Clock },
  { label: 'My Sales & Commission', href: '/my-commission', icon: Award },
];

export function PosCounterShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem('dharix-counter-sidebar-open') : null;
    if (stored !== null) {
      setSidebarOpen(stored === 'true');
    }
  }, []);

  const activeStore = user?.activeStore ?? user?.stores?.[0] ?? null;
  const storeName = activeStore?.displayName || activeStore?.name || user?.activeBusinessName || 'Super Mart';
  const activeNav =
    COUNTER_NAV.find((item) => pathname === item.href || pathname?.startsWith(`${item.href}/`)) ?? {
      label: 'Counter POS',
      href: '/pos',
    };

  const handleToggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('dharix-counter-sidebar-open', String(next));
      }
      return next;
    });
  };

  return (
    <div className="flex h-screen max-h-screen w-full max-w-full overflow-hidden bg-background">
      {/* Mobile Backdrop */}
      <div
        className={cn(
          'fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs transition-opacity duration-300 lg:hidden',
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        )}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      {/* Shell D — Unified Dark Navy #0B1E3B Salesperson Counter Sidebar (ZERO Back-Office Links in DOM) */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-white/10 bg-[#0B1E3B] text-slate-100 transition-all duration-300 ease-in-out lg:static lg:z-auto shrink-0 select-none',
          sidebarOpen
            ? 'w-60 translate-x-0 opacity-100'
            : '-translate-x-full w-0 opacity-0 pointer-events-none border-r-0 lg:w-0 lg:-translate-x-full lg:opacity-0 lg:pointer-events-none lg:border-r-0',
        )}
      >
        <div className="flex h-16 items-center justify-between gap-2 border-b border-white/10 px-3.5 shrink-0">
          <Link
            href="/pos"
            onClick={() => {
              if (window.innerWidth < 1024) setSidebarOpen(false);
            }}
            className="flex min-w-0 flex-1 items-center rounded-lg"
          >
            <DharixLogo
              size="sm"
              brandName={storeName}
              subtitle={activeStore?.registerNumber || 'POS Counter'}
              logoUrl={activeStore?.logoUrl}
              inverted
            />
          </Link>
          <button
            type="button"
            onClick={handleToggleSidebar}
            aria-label="Toggle counter sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <ChevronLeft className="h-4 w-4 hidden lg:block" />
            <X className="h-4 w-4 lg:hidden" />
          </button>
        </div>

        <nav aria-label="Salesperson Counter Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          <p className="px-3 pb-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-300/80">
            Counter Desk
          </p>
          {COUNTER_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname?.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => {
                  if (window.innerWidth < 1024) setSidebarOpen(false);
                }}
                className={cn(
                  'group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
                  active
                    ? 'bg-gradient-to-r from-[#163A70] to-[#1D4ED8] text-white shadow-sm ring-1 ring-blue-300/30'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white',
                )}
              >
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0',
                    active ? 'text-white' : 'text-slate-300 group-hover:text-white',
                  )}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Assigned Counter Footer */}
        <div className="border-t border-white/10 p-3 shrink-0">
          <div className="rounded-xl border border-white/15 bg-white/5 p-3 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-200">
              Salesperson Desk
            </p>
            <p className="truncate text-xs font-bold text-white">{storeName}</p>
            <p className="text-xs font-semibold text-emerald-300">
              ● Active {activeStore?.registerNumber || 'Register #1'}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area: Minimal Counter Header + Scrollable Workspace */}
      <div className="flex min-w-0 flex-1 flex-col h-screen max-h-screen overflow-hidden">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-background/95 px-3 sm:px-5 backdrop-blur shadow-xs">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleSidebar}
              aria-label="Toggle counter navigation"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-[100px] overflow-hidden">
              <p className="truncate text-sm font-bold text-foreground">{activeNav.label}</p>
              <p className="hidden sm:block truncate text-xs text-muted-foreground">
                {storeName}
                {activeStore?.city ? ` · ${activeStore.city}` : ''}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {pathname === '/pos' ? (
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('dharix-pos-toggle-mode'));
                  }
                }}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 xl:px-3 rounded-lg bg-primary text-primary-foreground font-bold text-xs shadow-xs hover:bg-primary/90 transition-all whitespace-nowrap"
              >
                <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">Sale &amp; Return (POS)</span>
                <span className="xl:hidden">POS</span>
              </button>
            ) : (
              <Link
                href="/pos"
                className="inline-flex items-center gap-1.5 h-8 px-2.5 xl:px-3 rounded-lg bg-primary text-primary-foreground font-bold text-xs shadow-xs hover:bg-primary/90 transition-all whitespace-nowrap"
              >
                <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">Open POS Counter</span>
                <span className="xl:hidden">POS</span>
              </Link>
            )}
            <div className="hidden sm:flex items-center border-l border-border pl-1.5">
              <OfflineStatus />
            </div>
            <button
              type="button"
              onClick={triggerKeyboardShortcutsModal}
              title="POS Keyboard Shortcuts (? or F1)"
              aria-label="POS Keyboard Shortcuts"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <Keyboard className="h-4 w-4" />
            </button>
            <ThemeToggle />
            <AccountMenu />
          </div>
        </header>
        <ContactVerificationBanner />

        <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
          <PanelErrorBoundary homeHref="/pos" homeLabel="Return to POS Counter" panelName="POS Counter">
            {children}
          </PanelErrorBoundary>
        </main>
        <KeyboardShortcutsModal />
        <GlobalAccessDeniedToast />
      </div>
    </div>
  );
}
