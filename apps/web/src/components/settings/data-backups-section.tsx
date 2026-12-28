'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Crown,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  HardDriveDownload,
  Lock,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ClearSampleDataButton } from '@/components/products/clear-sample-data-button';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DataBackupsSection() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const isCompanyOwner = Boolean(user && (user.storeRole === 'COMPANY_OWNER' || user.isSuperAdmin));
  const isTrialPlan = user?.company?.planTier === 'TRIAL';

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [branchId, setBranchId] = useState('ALL');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const backupsQuery = useQuery({
    queryKey: ['tenant-backups'],
    queryFn: resources.tenantBackups,
    enabled: isCompanyOwner,
  });

  const runBackupMutation = useMutation({
    mutationFn: resources.runTenantBackup,
    onSuccess: (snap) => {
      setFeedback({
        type: 'success',
        message: `Company snapshot created (${snap.fileName}, ${formatBytes(snap.fileSizeBytes)}). Ready for download.`,
      });
      queryClient.invalidateQueries({ queryKey: ['tenant-backups'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || err?.message || 'Could not create company backup snapshot.',
      });
    },
  });

  if (!isCompanyOwner) return null;

  const handleDownload = async (key: string, fn: () => Promise<void>, successMsg: string) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      await fn();
      setFeedback({ type: 'success', message: successMsg });
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      setFeedback({
        type: 'error',
        message: apiErr?.response?.data?.message || apiErr?.message || 'Export download failed.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const snapshots = backupsQuery.data?.snapshots ?? [];

  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-foreground">Data, Backups &amp; Tenant Exports</h2>
            <p className="text-xs text-muted-foreground">
              Company Owner exclusive — create scoped company backups, download full JSON archives, and export Excel-ready UTF-8 CSVs.
            </p>
          </div>
        </div>
        {isTrialPlan && (
          <Link
            href="/subscription"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
          >
            <Crown className="h-3.5 w-3.5" />
            <span>Trial Preview · Upgrade to Unlock Full Exports</span>
          </Link>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-3 text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-destructive/30 bg-destructive/10 text-destructive'
          }`}
        >
          {feedback.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* 0. Clear Demo / Sample Data (One-Click Cleanup Before Going Live) */}
      <ClearSampleDataButton variant="panel" />

      {/* 1. One-Click Excel Spreadsheet CSV Exports */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-foreground">
              Clean Spreadsheet CSV Exports (Excel UTF-8 BOM)
            </h3>
            <p className="text-[13px] text-muted-foreground">
              Optional Date Range &amp; Branch filter applied to Sales and Expenses exports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
              title="From date"
            />
            <span className="text-muted-foreground">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
              title="To date"
            />
            {(user?.stores?.length ?? 0) > 1 && (
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
              >
                <option value="ALL">All Branches</option>
                {(user?.stores ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.city})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              {
                id: 'products',
                title: 'Products & Stock Inventory',
                file: 'Products_And_Stock_Inventory.csv',
                desc: 'SKU, Barcode, Branch Stock, Cost, Retail, Tax Slab',
                lockedOnTrial: isTrialPlan,
              },
              {
                id: 'sales',
                title: isTrialPlan ? "Today's Sales Preview" : 'Sales & Line Items',
                file: isTrialPlan ? 'Sales_Today_Trial_Preview.csv' : 'Sales_And_Line_Items.csv',
                desc: 'Invoice #, Customer, Salesperson, IMEIs, GST, Total',
                lockedOnTrial: false,
              },
              {
                id: 'khata',
                title: 'Customer Khata & Balances',
                file: 'Customer_Khata_Balances_And_Ledger.csv',
                desc: 'Customer, Phone, Credit Limit, Current Due, Last Pay',
                lockedOnTrial: isTrialPlan,
              },
              {
                id: 'expenses',
                title: 'Expenses & Supplier Payables',
                file: 'Expenses_And_Supplier_Payables.csv',
                desc: 'Date, Category, Vendor, Input GST, Payables',
                lockedOnTrial: isTrialPlan,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={item.lockedOnTrial || busyKey === `csv-${item.id}`}
              onClick={() =>
                handleDownload(
                  `csv-${item.id}`,
                  () =>
                    resources.downloadTenantCsv(item.id, {
                      from: fromDate || undefined,
                      to: toDate || undefined,
                      storeId: branchId !== 'ALL' ? branchId : undefined,
                    }),
                  `Downloaded ${item.file}`,
                )
              }
              className="flex flex-col justify-between rounded-xl border border-border bg-background p-3.5 text-left hover:border-primary/50 hover:bg-muted/30 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />
                  {item.lockedOnTrial ? (
                    <Lock className="h-3.5 w-3.5 text-amber-500" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                </div>
                <p className="mt-2 text-xs font-bold text-foreground">{item.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground leading-snug">{item.desc}</p>
              </div>
              <span className="mt-2.5 text-xs font-mono font-bold text-primary">
                {busyKey === `csv-${item.id}` ? 'Preparing CSV...' : item.lockedOnTrial ? 'Paid Plan Required' : 'Download CSV'}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* 2. Full Tenant JSON Archive + On-Demand Company Snapshot Backups */}
      <div className="grid gap-4 lg:grid-cols-2 pt-2 border-t border-border">
        <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 text-blue-600" />
            <h3 className="text-xs font-black text-foreground">Full Tenant Archive Export (.json)</h3>
          </div>
          <p className="text-[13px] text-muted-foreground">
            Exports all records scoped strictly to your company across all branches: Company Profile, Stores, Products,
            Inventory, Serials/IMEIs, Customers, Khata Ledger, Sales, Returns, Suppliers, POs, GRNs, Expenses, Commissions &amp; Payroll.
          </p>
          <button
            type="button"
            disabled={isTrialPlan || busyKey === 'archive-json'}
            onClick={() =>
              handleDownload(
                'archive-json',
                () => resources.downloadTenantArchiveJson(),
                'Full Tenant Archive (.json) downloaded.',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {isTrialPlan ? <Lock className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
            <span>
              {busyKey === 'archive-json'
                ? 'Exporting Archive...'
                : isTrialPlan
                  ? 'Upgrade Plan to Export Full Archive'
                  : 'Download Full Tenant Archive (.json)'}
            </span>
          </button>
        </div>

        <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardDriveDownload className="h-4 w-4 text-emerald-600" />
              <h3 className="text-xs font-black text-foreground">On-Demand Company Backup Snapshots</h3>
            </div>
            <button
              type="button"
              disabled={isTrialPlan || runBackupMutation.isPending}
              onClick={() => runBackupMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[13px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {isTrialPlan ? <Lock className="h-3 w-3" /> : <Database className="h-3 w-3" />}
              <span>{runBackupMutation.isPending ? 'Creating...' : 'Create Snapshot Now'}</span>
            </button>
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {snapshots.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">
                No on-demand company snapshots created yet. Click <strong>Create Snapshot Now</strong> to generate a compressed backup for USB or Google Drive storage.
              </p>
            ) : (
              snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-[13px]"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-foreground truncate">{snap.fileName}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(snap.createdAt).toLocaleString()} · {formatBytes(snap.fileSizeBytes)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleDownload(
                          `snap-gz-${snap.id}`,
                          () => resources.downloadTenantBackup(snap.id, 'gz'),
                          `Downloaded ${snap.fileName}`,
                        )
                      }
                      className="rounded-md border border-border px-2 py-1 text-xs font-bold hover:bg-muted"
                    >
                      .gz
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownload(
                          `snap-json-${snap.id}`,
                          () => resources.downloadTenantBackup(snap.id, 'json'),
                          `Downloaded ${snap.fileName.replace(/\.gz$/, '')}`,
                        )
                      }
                      className="rounded-md border border-border px-2 py-1 text-xs font-bold hover:bg-muted"
                    >
                      .json
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
