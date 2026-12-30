'use client';

import { useQuery } from '@tanstack/react-query';
import { RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { resources } from '@/lib/resources';

const AUDIT_ACTIONS = [
  'ALL',
  'LOGIN_SUCCESS',
  'LOGIN_2FA_SENT',
  'LOGIN_FAILED',
  'SESSION_REPLACED',
  'SESSION_FORCE_REVOKED',
  'IP_MISMATCH',
  'LOGOUT',
  'OTP_FAILED',
  'TWO_FACTOR_ENABLED',
  'TWO_FACTOR_DISABLED',
  'TWO_FACTOR_METHOD_UPDATED',
  'TOTP_ENABLED',
  'TOTP_DISABLED',
  'SINGLE_IP_LOCK_UPDATED',
  'ALL_SESSIONS_REVOKED',
  'PRODUCT_CREATED',
  'PRODUCT_UPDATED',
  'PRODUCT_PRICE_CHANGED',
  'PRODUCT_DELETED',
  'STOCK_ADJUSTED',
  'GRN_RECORDED',
  'RTV_RECORDED',
  'SALE_VOIDED',
  'SALE_RETURNED',
  'DISCOUNT_PIN_OVERRIDE',
  'USER_CREATED',
  'USER_UPDATED',
  'STAFF_ID_RESET',
  'USER_DEACTIVATED',
  'USER_SUSPENDED',
  'SETTINGS_UPDATED',
  'COMPANY_DELETED',
  'MANAGER_ASSIGNED',
  'SUBSCRIPTION_APPROVED',
  'SUBSCRIPTION_REJECTED',
  'CUSTOM_SUBSCRIPTION_SAVED',
  'CUSTOM_SUBSCRIPTION_REVERTED',
  'PAYMENT_ACCOUNT_CREATED',
  'PAYMENT_ACCOUNT_UPDATED',
  'PAYMENT_ACCOUNT_TOGGLED',
  'PAYMENT_ACCOUNT_DELETED',
  'BACKUP_RESTORED',
];

function formatPktTimestamp(iso: string): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-PK', {
      timeZone: 'Asia/Karachi',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date(iso));
    return `${formatted} PKT`;
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function parseDeviceLabel(ua?: string | null): string {
  if (!ua) return 'API / Browser';
  const os = ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Mac OS')
      ? 'macOS'
      : ua.includes('Android')
        ? 'Android'
        : ua.includes('iPhone') || ua.includes('iPad')
          ? 'iOS'
          : ua.includes('Linux')
            ? 'Linux'
            : 'Desktop';
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/')
      ? 'Chrome'
      : ua.includes('Firefox/')
        ? 'Firefox'
        : ua.includes('Safari/')
          ? 'Safari'
          : 'Web Client';
  return `${browser} · ${os}`;
}

function actionBadgeTone(action: string): string {
  if (
    action.includes('FAILED') ||
    action.includes('REJECTED') ||
    action.includes('DEACTIVATED') ||
    action.includes('IP_MISMATCH') ||
    action.includes('DELETED') ||
    action.includes('VOIDED')
  ) {
    return 'bg-[#FEF2F2] text-[#DC2626] border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900';
  }
  if (
    action.includes('APPROVED') ||
    action.includes('LOGIN_SUCCESS') ||
    action.includes('CREATED') ||
    action.includes('GRN_') ||
    action.includes('TWO_FACTOR_ENABLED')
  ) {
    return 'bg-[#ECFDF5] text-[#059669] border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900';
  }
  if (
    action.includes('OVERRIDE') ||
    action.includes('RETURN') ||
    action.includes('RTV_') ||
    action.includes('RESET') ||
    action.includes('SESSION_REPLACED') ||
    action.includes('PRICE_CHANGED') ||
    action.includes('TWO_FACTOR_DISABLED')
  ) {
    return 'bg-[#FFFBEB] text-[#D97706] border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900';
  }
  return 'bg-[#EFF6FF] text-[#1D4ED8] border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900';
}

export function AuditLogViewer({ scope }: { scope: 'tenant' | 'platform' }) {
  const [action, setAction] = useState('ALL');
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['audit-logs', scope, action, search],
    queryFn: () =>
      scope === 'platform'
        ? resources.superAdminAuditLogs({ action, search: search.trim() || undefined, limit: 120 })
        : resources.tenantAuditLogs({ action, search: search.trim() || undefined, limit: 100 }),
    staleTime: 5_000,
    refetchInterval: 10_000,
  });

  const rows = query.data ?? [];

  return (
    <section
      data-testid="audit-log-viewer"
      className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-blue-950/50 text-[#1D4ED8] dark:text-blue-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-sm text-foreground">
                {scope === 'platform'
                  ? 'Real-Time Platform Security & Activity Audit Log'
                  : 'Store Security & Activity Audit Log'}
              </h3>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-bold text-[#059669]">
                <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse" />
                <span>Live · PKT (Asia/Karachi)</span>
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Real-time trail of logins, 2FA OTPs, IP/session blocks, product/price edits, stock adjustments, GRN/RTV, returns, and settings changes.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportToolbar
            compact
            reportTitle={scope === 'platform' ? 'Platform Security & Activity Audit Log' : 'Store Security & Activity Audit Log'}
            filePrefix={scope === 'platform' ? 'Platform_Audit_Log' : 'Store_Audit_Log'}
            primarySheetName="Audit_Log"
            dateRangeLabel={`${rows.length} event(s) · Filter: ${action} · Asia/Karachi (PKT)`}
            columns={[
              { key: 'timestamp', label: 'Timestamp (PKT)', format: 'text' },
              { key: 'action', label: 'Action', format: 'text' },
              { key: 'actor', label: 'Actor', format: 'text' },
              { key: 'role', label: 'Role', format: 'text' },
              ...(scope === 'platform' ? [{ key: 'company', label: 'Company', format: 'text' as const }] : []),
              { key: 'branch', label: 'Branch', format: 'text' },
              { key: 'ipAddress', label: 'Client IP', format: 'text' },
              { key: 'device', label: 'Device / Browser', format: 'text' },
              { key: 'details', label: 'Action Summary', format: 'text' },
            ]}
            rows={rows.map((r) => ({
              timestamp: formatPktTimestamp(r.createdAt),
              action: r.action,
              actor: [r.actorName, r.actorStaffCode ? `[${r.actorStaffCode}]` : '', r.actorEmail ? `(${r.actorEmail})` : '']
                .filter(Boolean)
                .join(' '),
              role: r.actorRole || '—',
              ...(scope === 'platform'
                ? { company: String(('companyName' in r && r.companyName ? r.companyName : 'Dharix Platform')) }
                : {}),
              branch: r.storeName,
              ipAddress: r.ipAddress || '—',
              device: parseDeviceLabel(r.userAgent),
              details: r.reason || r.entityType || '—',
            }))}
          />
          <button
            type="button"
            onClick={() => query.refetch()}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-bold text-foreground hover:bg-muted"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by actor, email, IP address, action, or summary..."
            className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-xs"
          />
        </div>
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
        >
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a === 'ALL' ? 'All Actions' : a.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
        {(action !== 'ALL' || search) && (
          <button
            type="button"
            onClick={() => {
              setAction('ALL');
              setSearch('');
            }}
            className="h-9 rounded-xl border border-border px-3 text-xs font-bold text-muted-foreground hover:bg-muted"
          >
            Clear Filters
          </button>
        )}
      </div>

      {query.isLoading ? (
        <div className="space-y-2 py-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-10 w-full animate-pulse rounded-xl bg-muted/60" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-10 text-center space-y-2">
          <ShieldCheck className="h-8 w-8 text-muted-foreground mx-auto" />
          <p className="text-sm font-bold text-foreground">No security audit events match this filter</p>
          <p className="text-xs text-muted-foreground">
            Logins, 2FA events, IP/session blocks, inventory adjustments, price edits, and settings updates stream here automatically.
          </p>
          {(action !== 'ALL' || search) && (
            <button
              type="button"
              onClick={() => {
                setAction('ALL');
                setSearch('');
              }}
              className="mt-2 inline-flex rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="py-2.5 px-3">Timestamp (PKT)</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Actor</th>
                {scope === 'platform' && <th className="py-2.5 px-3">Store / Company</th>}
                <th className="py-2.5 px-3">IP &amp; Device</th>
                <th className="py-2.5 px-3">Action Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {rows.map((log) => (
                <tr key={log.id} className="hover:bg-muted/20">
                  <td className="py-2.5 px-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                    {formatPktTimestamp(log.createdAt)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-bold ${actionBadgeTone(log.action)}`}
                    >
                      {log.action.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <p className="font-bold text-foreground">
                      {log.actorName}
                      {log.actorStaffCode && (
                        <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-bold text-foreground">
                          {log.actorStaffCode}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {log.actorRole ? `${log.actorRole} · ` : ''}
                      {log.actorEmail || 'System'}
                    </p>
                  </td>
                  {scope === 'platform' && (
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-foreground">
                        {String(('companyName' in log && log.companyName ? log.companyName : 'Dharix Platform'))}
                      </p>
                      <p className="text-xs text-muted-foreground">{log.storeName}</p>
                    </td>
                  )}
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <p className="font-mono text-xs font-semibold text-foreground">
                      {log.ipAddress || '—'}
                    </p>
                    <p className="text-xs text-muted-foreground">{parseDeviceLabel(log.userAgent)}</p>
                  </td>
                  <td className="py-2.5 px-3 text-foreground max-w-md">
                    <span>{log.reason || log.entityType || '—'}</span>
                    {log.approvedByName && (
                      <span className="ml-1.5 inline-flex rounded bg-muted px-1.5 py-0.5 text-xs font-bold text-muted-foreground">
                        Approved by {log.approvedByName}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
