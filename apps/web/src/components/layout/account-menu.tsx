'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, HelpCircle, LogOut, Settings, ShieldCheck, User as UserIcon, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/utils';

export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    queryClient.clear();
    router.push('/login');
  };

  const displayName = user?.name || (user?.email ? user.email.split('@')[0] : 'Account');
  const email = user?.email || '';
  const businessName = user?.activeStore?.displayName || user?.activeStore?.name || user?.activeBusinessName || 'Store';

  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const isDharixManager = !isSuperAdmin && Boolean(user?.isDharixManager);
  const roleLabel = isSuperAdmin
    ? 'SUPER_ADMIN'
    : isDharixManager
      ? 'DHARIX_MANAGER'
      : user?.storeRole || 'SALESPERSON';

  return (
    <>
      <div ref={menuRef} className="relative">
        <button
          className={cn(
            'flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-slate-700 dark:text-slate-200 shadow-sm transition-all hover:bg-slate-50 dark:hover:bg-slate-800',
            open && 'bg-slate-50 dark:bg-slate-800 ring-2 ring-[#1D4ED8]/25',
          )}
          type="button"
          aria-label="Account menu"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((currentOpen) => !currentOpen)}
        >
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] dark:bg-blue-950/70 text-[#1D4ED8] dark:text-blue-300 font-bold text-xs">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <span className="hidden max-w-[115px] xl:max-w-[175px] truncate text-xs font-semibold text-slate-800 dark:text-slate-100 sm:inline">
            {displayName}
          </span>
          {user?.storeStaffCode && !isSuperAdmin && !isDharixManager && (
            <span className="hidden md:inline shrink-0 rounded bg-[#EFF6FF] dark:bg-blue-950/70 px-1.5 py-0.5 font-mono text-xs font-bold text-[#1D4ED8] dark:text-blue-300">
              {user.storeStaffCode}
            </span>
          )}
          <ChevronDown className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        </button>

        {open ? (
          <div
            className="absolute right-0 top-12 z-50 w-68 min-w-[260px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 text-slate-900 dark:text-slate-100 shadow-xl"
            role="menu"
            aria-label="Account options"
          >
            {/* User profile header */}
            <div className="border-b border-slate-200 dark:border-slate-800 p-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E3B] to-[#1D4ED8] text-white font-black text-sm shadow-sm">
                  {displayName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{displayName}</p>
                  <p className="truncate text-xs text-slate-600 dark:text-slate-300">{email}</p>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between rounded-lg bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1.5 text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">Role</span>
                <span className="rounded bg-[#EFF6FF] dark:bg-blue-950/70 px-2 py-0.5 font-mono font-bold text-[#1D4ED8] dark:text-blue-300">
                  {roleLabel}
                </span>
              </div>

              {!isSuperAdmin && !isDharixManager && (
                <div className="mt-1.5 flex items-center justify-between rounded-lg bg-slate-50 dark:bg-slate-800/40 px-2.5 py-1 text-xs">
                  <span className="text-slate-600 dark:text-slate-400">Branch</span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[140px]">
                    {businessName}
                  </span>
                </div>
              )}
            </div>

            {/* Strictly Isolated Role-Specific Menu Items (ZERO cross-panel links, ZERO 1-click role switcher) */}
            <div className="space-y-0.5 py-1.5 text-sm">
              {isSuperAdmin ? (
                <Link
                  href="/super-admin/settings"
                  onClick={() => setOpen(false)}
                  role="menuitem"
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Settings className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                  <span>Account Settings</span>
                </Link>
              ) : isDharixManager ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    setProfileModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left"
                >
                  <UserIcon className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                  <span>My Profile</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      setProfileModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left"
                  >
                    <UserIcon className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                    <span>My Profile</span>
                  </button>
                  <Link
                    href="/help"
                    onClick={() => setOpen(false)}
                    role="menuitem"
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <HelpCircle className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                    <span>Help &amp; Shortcuts</span>
                  </Link>
                </>
              )}
            </div>

            {/* Log out */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-[#DC2626] dark:text-red-400 hover:bg-[#FEF2F2] dark:hover:bg-red-950/40 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>Log out</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Lightweight Read-Only My Profile Modal (No Cross-Panel Leaks) */}
      {profileModalOpen && user && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setProfileModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1E3B] to-[#1D4ED8] text-white font-black text-sm">
                  {displayName.charAt(0).toUpperCase()}
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">My Profile</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">Verified account session details</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5">
                <span className="text-slate-600 dark:text-slate-400">Full Name</span>
                <span className="font-bold text-slate-900 dark:text-white">{user.name}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5">
                <span className="text-slate-600 dark:text-slate-400">Email</span>
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">{user.email}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5">
                <span className="text-slate-600 dark:text-slate-400">Role</span>
                <span className="inline-flex items-center gap-1 rounded-md bg-[#EFF6FF] dark:bg-blue-950/70 px-2 py-0.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {roleLabel}
                </span>
              </div>
              {user.storeStaffCode && !isSuperAdmin && !isDharixManager && (
                <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5">
                  <span className="text-slate-600 dark:text-slate-400">Store Staff ID</span>
                  <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-300">{user.storeStaffCode}</span>
                </div>
              )}
              {!isSuperAdmin && !isDharixManager && (
                <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5">
                  <span className="text-slate-600 dark:text-slate-400">Active Branch</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{businessName}</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="h-9 rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-sm font-semibold text-white hover:bg-red-700"
              >
                <LogOut className="h-4 w-4" />
                <span>Log out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
