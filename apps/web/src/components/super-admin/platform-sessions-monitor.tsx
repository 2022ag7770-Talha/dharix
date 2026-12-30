'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Laptop,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { resources, type PlatformActiveSessionRow } from '@/lib/resources';
import { cn } from '@/lib/utils';

const ROLE_OPTIONS = [
  { value: 'ALL', label: 'All Roles' },
  { value: 'SUPER_ADMIN', label: 'Super Admin' },
  { value: 'DHARIX_MANAGER', label: 'Dharix Manager' },
  { value: 'COMPANY_OWNER', label: 'Company Owner' },
  { value: 'STORE_MANAGER', label: 'Store Manager' },
  { value: 'SALESPERSON', label: 'Salesperson / Cashier' },
] as const;

function formatPkt(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const formatted = new Intl.DateTimeFormat('en-PK', {
      timeZone: 'Asia/Karachi',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
    return `${formatted} PKT`;
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function roleBadgeStyle(role: PlatformActiveSessionRow['role']): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'bg-[#0B1E3B] text-white border-[#0B1E3B]';
    case 'DHARIX_MANAGER':
      return 'bg-[#EFF6FF] text-[#1D4ED8] border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
    case 'COMPANY_OWNER':
      return 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    case 'STORE_MANAGER':
      return 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

function roleLabel(role: PlatformActiveSessionRow['role']): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'SUPER ADMIN';
    case 'DHARIX_MANAGER':
      return 'DHARIX MANAGER';
    case 'COMPANY_OWNER':
      return 'OWNER';
    case 'STORE_MANAGER':
      return 'STORE MANAGER';
    default:
      return 'CASHIER / SALES';
  }
}

function extractErrorMsg(err: unknown, fallback: string): string {
  const raw = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(raw)) return raw.join(', ');
  if (typeof raw === 'string' && raw.trim()) return raw;
  return err instanceof Error ? err.message : fallback;
}

export function PlatformSessionsMonitor() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const sessionsQuery = useQuery({
    queryKey: ['super-admin-platform-sessions', search, roleFilter, companyFilter],
    queryFn: () =>
      resources.superAdminListSessions({
        search,
        role: roleFilter,
        companyId: companyFilter,
      }),
    refetchInterval: 30_000,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['super-admin-platform-sessions'] });
    queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
  };

  const revokeMutation = useMutation({
    mutationFn: (row: PlatformActiveSessionRow) => resources.superAdminRevokeSession(row.sessionId),
    onSuccess: (res) => {
      setToast({
        type: 'ok',
        text: `Revoked active session for ${res.userEmail} (tokenVersion v${res.tokenVersion}). Browser will be signed out immediately.`,
      });
      invalidateAll();
    },
    onError: (err) => {
      setToast({ type: 'err', text: extractErrorMsg(err, 'Could not revoke session.') });
    },
  });

  const forceLogoutMutation = useMutation({
    mutationFn: (row: PlatformActiveSessionRow) => resources.superAdminForceLogoutUser(row.userId),
    onSuccess: (res) => {
      setToast({
        type: 'ok',
        text: `Force-logged out ${res.userEmail} (${res.revokedCount} session(s) revoked, tokenVersion v${res.tokenVersion}).`,
      });
      invalidateAll();
    },
    onError: (err) => {
      setToast({ type: 'err', text: extractErrorMsg(err, 'Could not force-logout user.') });
    },
  });

  const summary = sessionsQuery.data?.summary ?? {
    totalActiveSessions: 0,
    totalActiveUsersOnline: 0,
    anomaliesCount: 0,
    singleBrowserLockEnabled: true,
  };
  const companies = sessionsQuery.data?.companies ?? [];
  const sessions = sessionsQuery.data?.sessions ?? [];

  const handleRevokeClick = (row: PlatformActiveSessionRow) => {
    if (row.isCurrentAdmin) {
      const ok = window.confirm(
        'This is your own active Super Admin session. Revoking it will log you out immediately. Continue?',
      );
      if (!ok) return;
    }
    setToast(null);
    revokeMutation.mutate(row);
  };

  const handleForceLogoutClick = (row: PlatformActiveSessionRow) => {
    if (row.isCurrentAdmin) {
      const ok = window.confirm(
        'This will force-logout your own Super Admin account across all browsers. Continue?',
      );
      if (!ok) return;
    }
    setToast(null);
    forceLogoutMutation.mutate(row);
  };

  return (
    <section className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
      {/* Branded Header */}
      <div
        className="px-5 py-4 text-white flex flex-wrap items-center justify-between gap-3"
        style={{ background: 'linear-gradient(135deg, #0B1E3B 0%, #1D4ED8 100%)' }}
      >
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-300" />
            <h2 className="text-base font-black tracking-tight">Platform-Wide Active User Sessions</h2>
          </div>
          <p className="text-xs text-blue-100">
            Live monitor of every active browser session across all companies, stores, account managers, and platform admins.
          </p>
        </div>

        <button
          type="button"
          onClick={() => sessionsQuery.refetch()}
          disabled={sessionsQuery.isFetching}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 px-3.5 py-2 text-xs font-bold text-white transition-colors disabled:opacity-60"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', sessionsQuery.isFetching && 'animate-spin')} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="p-5 space-y-4">
        {/* Top KPI Badges */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-border bg-muted/20 p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Total Active Users Online
              </p>
              <p className="mt-1 text-2xl font-black text-foreground tabular-nums">
                {summary.totalActiveUsersOnline}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.totalActiveSessions} active session{summary.totalActiveSessions === 1 ? '' : 's'} total
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#EFF6FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300 flex items-center justify-center">
              <Users className="h-5 w-5" />
            </span>
          </div>

          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-[#ECFDF5]/70 dark:bg-emerald-950/20 p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Single-Browser Lock Status
              </p>
              <p className="mt-1 text-lg font-black text-[#059669] dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="h-5 w-5" />
                <span>Enforced (1/1)</span>
              </p>
              <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
                Backed by DB <code className="font-mono">tokenVersion</code> + <code className="font-mono">sid</code>
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-[#059669] dark:text-emerald-300 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </span>
          </div>

          <div
            className={cn(
              'rounded-xl border p-3.5 flex items-center justify-between gap-3',
              summary.anomaliesCount > 0
                ? 'border-red-300 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/30'
                : 'border-border bg-muted/20',
            )}
          >
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Anomalies (&gt;1 Session)
              </p>
              <p
                className={cn(
                  'mt-1 text-2xl font-black tabular-nums',
                  summary.anomaliesCount > 0
                    ? 'text-[#DC2626] dark:text-red-300'
                    : 'text-[#059669] dark:text-emerald-400',
                )}
              >
                {summary.anomaliesCount}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.anomaliesCount === 0
                  ? 'Every online user has ≤ 1 active browser'
                  : 'Use Force Logout to clear duplicate sessions'}
              </p>
            </div>
            <span
              className={cn(
                'h-10 w-10 rounded-xl flex items-center justify-center',
                summary.anomaliesCount > 0
                  ? 'bg-red-100 dark:bg-red-900/50 text-[#DC2626] dark:text-red-300'
                  : 'bg-emerald-100 dark:bg-emerald-900/40 text-[#059669] dark:text-emerald-300',
              )}
            >
              {summary.anomaliesCount > 0 ? <ShieldAlert className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
            </span>
          </div>
        </div>

        {/* Status Toast */}
        {toast && (
          <div
            role="status"
            className={cn(
              'rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2',
              toast.type === 'ok'
                ? 'border-emerald-300 bg-[#ECFDF5] text-[#059669] dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                : 'border-red-300 bg-[#FEF2F2] text-[#DC2626] dark:border-red-900 dark:bg-red-950/30 dark:text-red-300',
            )}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs font-bold underline opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Search & Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by user, email, company, store, or IP..."
              className="w-full h-10 rounded-xl border border-border bg-background pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/25 focus:border-[#1D4ED8]"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter by role"
            className="h-10 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            aria-label="Filter by company"
            className="h-10 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground max-w-[220px]"
          >
            <option value="ALL">All Companies &amp; Platform</option>
            <option value="PLATFORM">Dharix Platform Admins</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Active Sessions Table */}
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2.5 px-3">User &amp; Role</th>
                <th className="py-2.5 px-3">Company / Store</th>
                <th className="py-2.5 px-3">Device / Browser</th>
                <th className="py-2.5 px-3">IP Address</th>
                <th className="py-2.5 px-3">Signed In / Expires (PKT)</th>
                <th className="py-2.5 px-3 text-center">Session Lock</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sessionsQuery.isLoading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-foreground">
                    Loading platform-wide active sessions...
                  </td>
                </tr>
              ) : sessionsQuery.isError ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#DC2626] font-semibold">
                    Could not load active sessions. Click Refresh to try again.
                  </td>
                </tr>
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-foreground">
                    No active browser sessions match the current filters.
                  </td>
                </tr>
              ) : (
                sessions.map((row) => {
                  const isAnomaly = row.activeSessionCountForUser > 1;
                  const isMobile =
                    row.deviceSummary.includes('Android') || row.deviceSummary.includes('iOS');
                  const busy = revokeMutation.isPending || forceLogoutMutation.isPending;

                  return (
                    <tr key={row.sessionId} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-foreground">{row.userName}</span>
                          {row.isCurrentAdmin && (
                            <span className="rounded bg-[#EFF6FF] dark:bg-blue-950/60 border border-[#1D4ED8]/30 px-1.5 py-0.5 text-[10px] font-black text-[#1D4ED8] dark:text-blue-300">
                              YOU
                            </span>
                          )}
                          {row.staffCode && (
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-foreground">
                              {row.staffCode}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-muted-foreground mt-0.5">{row.userEmail}</p>
                        <span
                          className={cn(
                            'mt-1 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-black tracking-wide',
                            roleBadgeStyle(row.role),
                          )}
                        >
                          {roleLabel(row.role)}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <p className="font-bold text-foreground flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400 shrink-0" />
                          <span>{row.companyName}</span>
                        </p>
                        {(row.storeName || row.branchCity) && (
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {[row.storeName, row.branchCity].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-3" title={row.userAgent || row.deviceSummary}>
                        <div className="flex items-center gap-1.5 font-semibold text-foreground">
                          {isMobile ? (
                            <Smartphone className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          ) : (
                            <Laptop className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          )}
                          <span>{row.deviceSummary}</span>
                        </div>
                        <p className="text-[10px] font-mono text-muted-foreground mt-0.5">
                          v{row.tokenVersion}
                        </p>
                      </td>

                      <td className="py-3 px-3 font-mono font-semibold text-foreground whitespace-nowrap">
                        {row.ipAddress}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <p className="font-semibold text-foreground">{formatPkt(row.createdAt)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Exp: {formatPkt(row.expiresAt)}
                        </p>
                      </td>

                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {isAnomaly ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-300 dark:border-red-800 bg-[#FEF2F2] dark:bg-red-950/50 px-2.5 py-0.5 text-[11px] font-black text-[#DC2626] dark:text-red-300">
                            <AlertTriangle className="h-3 w-3" />
                            <span>{row.activeSessionCountForUser} Active</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 dark:border-emerald-800 bg-[#ECFDF5] dark:bg-emerald-950/40 px-2.5 py-0.5 text-[11px] font-black text-[#059669] dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>1/1 Locked</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRevokeClick(row)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-2.5 py-1.5 text-[11px] font-bold text-[#DC2626] dark:text-red-300 hover:bg-[#DC2626] hover:text-white transition-colors disabled:opacity-50"
                            title="Revoke this browser session and bump tokenVersion"
                          >
                            <LogOut className="h-3 w-3" />
                            <span>Revoke</span>
                          </button>
                          {isAnomaly && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleForceLogoutClick(row)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#DC2626] hover:bg-red-700 px-2.5 py-1.5 text-[11px] font-bold text-white transition-colors disabled:opacity-50"
                              title="Force logout all active sessions for this user"
                            >
                              <span>Force Logout All</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function PlatformSessionsSummaryBanner() {
  const sessionsQuery = useQuery({
    queryKey: ['super-admin-platform-sessions', '', 'ALL', 'ALL'],
    queryFn: () => resources.superAdminListSessions(),
    staleTime: 30_000,
  });

  const summary = sessionsQuery.data?.summary;

  return (
    <div className="rounded-2xl border border-[#1D4ED8]/25 bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] p-4 text-white flex flex-wrap items-center justify-between gap-4 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="h-10 w-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
          <Users className="h-5 w-5 text-emerald-300" />
        </span>
        <div>
          <p className="text-sm font-black tracking-tight flex items-center gap-2 flex-wrap">
            <span>Platform-Wide Active User Sessions</span>
            {summary && (
              <span className="rounded-full bg-emerald-400/20 border border-emerald-300/40 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                {summary.totalActiveUsersOnline} User{summary.totalActiveUsersOnline === 1 ? '' : 's'} Online ·{' '}
                {summary.anomaliesCount === 0 ? '0 Anomalies (1/1 Locked)' : `${summary.anomaliesCount} Anomaly`}
              </span>
            )}
          </p>
          <p className="text-xs text-blue-100 mt-0.5">
            Track active sessions across all companies &amp; stores, verify single-browser lock compliance, and force-logout any user immediately.
          </p>
        </div>
      </div>

      <Link
        href="/super-admin/security"
        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-black text-[#0B1E3B] hover:bg-blue-50 transition-colors shrink-0"
      >
        <span>Open Sessions Monitor</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
