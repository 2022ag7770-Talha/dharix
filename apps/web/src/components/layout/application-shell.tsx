'use client';

import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import { GlobalAccessDeniedToast } from '@/components/auth/permission-guard';
import { PanelErrorBoundary } from '@/components/feedback/panel-error-boundary';
import { KeyboardShortcutsModal } from '@/components/pos/keyboard-shortcuts-modal';
import { useAuth } from '@/contexts/auth-context';
import { ApplicationHeader } from './application-header';
import { ContactVerificationBanner } from './contact-verification-banner';
import { ManagerAdminShell } from './manager-admin-shell';
import { PosCounterShell } from './pos-counter-shell';
import { Sidebar } from './sidebar';
import { SuperAdminShell } from './super-admin-shell';

/**
 * RoleLayoutResolver: enforces strict 4-shell isolation across the entire app:
 * - Shell A: Platform Super Admin (/super-admin/*)
 * - Shell B: Dharix Account / Regional Manager (/manager-admin/*)
 * - Shell D: Salesperson / Cashier Counter (SALESPERSON role on any route)
 * - Shell C: Store ERP (COMPANY_OWNER & STORE_MANAGER, or Super Admin impersonating a store)
 */
export function ApplicationShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const { user } = useAuth();

  // Load user sidebar preference from localStorage
  useEffect(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem('dharix-sidebar-open') : null;
    if (stored !== null) {
      setSidebarOpen(stored === 'true');
    }
  }, []);

  // Shell A — Platform Super Admin isolation
  if (pathname === '/super-admin' || pathname?.startsWith('/super-admin/')) {
    return <SuperAdminShell>{children}</SuperAdminShell>;
  }

  // Shell B — Dharix Account / Regional Manager isolation
  if (pathname === '/manager-admin' || pathname?.startsWith('/manager-admin/')) {
    return <ManagerAdminShell>{children}</ManagerAdminShell>;
  }

  // Shell D — Salesperson / Cashier distraction-free Counter Shell (zero back-office clutter)
  const isSalespersonCounter =
    Boolean(user) &&
    !user?.isSuperAdmin &&
    !user?.isDharixManager &&
    user?.storeRole === 'SALESPERSON';

  if (isSalespersonCounter) {
    return <PosCounterShell>{children}</PosCounterShell>;
  }

  const handleToggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('dharix-sidebar-open', String(next));
      }
      return next;
    });
  };

  // Shell C — Company Owner & Store Manager ERP Shell
  return (
    <div className="flex h-screen max-h-screen w-full max-w-full overflow-hidden bg-background">
      {/* Pinned Left Store ERP Sidebar */}
      <Sidebar
        pathname={pathname}
        isOpen={sidebarOpen}
        onClose={() => {
          setSidebarOpen(false);
          if (typeof window !== 'undefined') {
            window.localStorage.setItem('dharix-sidebar-open', 'false');
          }
        }}
      />

      {/* Main Content Area: Fixed Header + Independently Scrollable Main */}
      <div className="flex min-w-0 flex-1 flex-col h-screen max-h-screen overflow-hidden transition-all duration-300">
        <ApplicationHeader
          pathname={pathname}
          onMenuClick={handleToggleSidebar}
          businessName={user?.activeBusinessName ?? 'Super Mart'}
          isSidebarOpen={sidebarOpen}
        />
        <ContactVerificationBanner />

        <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
          <PanelErrorBoundary homeHref="/dashboard" homeLabel="Go Back to Dashboard" panelName="Store ERP">
            {children}
          </PanelErrorBoundary>
        </main>
        <KeyboardShortcutsModal />
        <GlobalAccessDeniedToast />
      </div>
    </div>
  );
}
