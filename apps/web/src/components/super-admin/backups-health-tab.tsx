'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { resources, type BackupSnapshotRecord } from '@/lib/resources';

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupsHealthTab() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<BackupSnapshotRecord | null>(null);
  const [confirmText, setConfirmText] = useState('');

  const backupsQuery = useQuery({
    queryKey: ['super-admin-backups'],
    queryFn: resources.platformBackups,
  });

  const runBackupMutation = useMutation({
    mutationFn: resources.runPlatformBackup,
    onSuccess: (snap) => {
      setFeedback({
        type: 'success',
        message: `Full platform backup created (${snap.fileName} · ${formatBytes(snap.fileSizeBytes)}).`,
      });
      queryClient.invalidateQueries({ queryKey: ['super-admin-backups'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || err?.message || 'Failed to run full platform backup.',
      });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: () => {
      if (!restoreTarget) throw new Error('No snapshot selected');
      return resources.restorePlatformBackup(restoreTarget.id, confirmText.trim());
    },
    onSuccess: (res) => {
      setRestoreTarget(null);
      setConfirmText('');
      setFeedback({
        type: 'success',
        message: `Snapshot restored from ${res.restoredFromFileName}. Pre-restore safety snapshot saved as ${res.safetyBackupFileName} (${res.summary.restoredCompanies} companies, ${res.summary.restoredStores} branches).`,
      });
      queryClient.invalidateQueries({ queryKey: ['super-admin-backups'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || err?.message || 'Snapshot restore failed.',
      });
    },
  });

  const health = backupsQuery.data?.health;
  const snapshots = backupsQuery.data?.snapshots ?? [];

  return (
    <div className="space-y-5">
      {/* Health KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-emerald-500">
          <p className="text-xs uppercase font-bold text-muted-foreground">Backup Engine Status</p>
          <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" />
            <span>{health?.status === 'HEALTHY' ? 'Healthy' : 'Ready'}</span>
          </p>
          <p className="text-[13px] text-muted-foreground mt-0.5">Automated daily scheduler active</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-blue-500">
          <p className="text-xs uppercase font-bold text-muted-foreground">Last Full Backup</p>
          <p className="text-sm font-black text-foreground mt-1.5">
            {health?.lastBackupAt ? new Date(health.lastBackupAt).toLocaleString() : 'Never run yet'}
          </p>
          <p className="text-[13px] text-muted-foreground mt-0.5">Compressed JSON (.json.gz)</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-blue-500">
          <p className="text-xs uppercase font-bold text-muted-foreground">Total Snapshot Storage</p>
          <p className="text-lg font-black text-foreground mt-1 flex items-center gap-1.5">
            <HardDrive className="h-4 w-4 text-blue-500" />
            <span>{formatBytes(health?.totalStorageBytes ?? 0)}</span>
          </p>
          <p className="text-[13px] text-muted-foreground mt-0.5">{health?.totalSnapshots ?? 0} snapshots archived</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-amber-500">
          <p className="text-xs uppercase font-bold text-muted-foreground">Auto-Retention Policy</p>
          <p className="text-lg font-black text-foreground mt-1">Last {health?.retentionDays ?? 14} Days</p>
          <p className="text-[13px] text-muted-foreground mt-0.5">Older daily snapshots auto-pruned</p>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-3.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-destructive/30 bg-destructive/10 text-destructive'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
            {feedback.message}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Backups Table */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 className="text-sm font-black text-foreground">Platform Database Backup Snapshots</h3>
            <p className="text-xs text-muted-foreground">
              Excludes raw password hashes &amp; secret tokens. Supports cron execution via{' '}
              <code className="font-mono text-[13px]">POST /api/system/backups/run</code> with{' '}
              <code className="font-mono text-[13px]">x-cron-secret</code>.
            </p>
          </div>
          <button
            type="button"
            disabled={runBackupMutation.isPending}
            onClick={() => runBackupMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
          >
            <Database className="h-3.5 w-3.5" />
            <span>{runBackupMutation.isPending ? 'Running Full Backup...' : 'Run Full Backup Now'}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">Snapshot File</th>
                <th className="py-2 px-3">Trigger</th>
                <th className="py-2 px-3">Record Summary</th>
                <th className="py-2 px-3">Size</th>
                <th className="py-2 px-3">Created</th>
                <th className="py-2 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {snapshots.map((snap) => {
                const counts = snap.recordCounts ?? {};
                return (
                  <tr key={snap.id} className="hover:bg-muted/20">
                    <td className="py-2.5 pr-3">
                      <p className="font-mono font-bold text-foreground">{snap.fileName}</p>
                      <p className="text-xs text-muted-foreground">By {snap.createdByName}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${
                          snap.triggerType === 'PRE_RESTORE_SAFETY'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : snap.triggerType === 'SCHEDULED_DAILY'
                              ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {snap.triggerType.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[13px] text-muted-foreground">
                      {counts.companies ?? 0} co · {counts.stores ?? 0} stores · {counts.products ?? 0} prod ·{' '}
                      {counts.sales ?? 0} sales · {counts.customers ?? 0} cust
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold">{formatBytes(snap.fileSizeBytes)}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">
                      {new Date(snap.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-3 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void resources.downloadPlatformBackup(snap.id, 'gz')}
                        className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[13px] font-bold hover:bg-muted"
                      >
                        <Download className="h-3 w-3" />
                        <span>.json.gz</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void resources.downloadPlatformBackup(snap.id, 'json')}
                        className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[13px] font-bold hover:bg-muted"
                      >
                        <span>.json</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmText('');
                          setRestoreTarget(snap);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[13px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Restore</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
              {snapshots.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted-foreground">
                    No platform snapshots yet. Click <strong>Run Full Backup Now</strong> to create your first compressed snapshot.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Safety-Gated Snapshot Restore Confirmation Modal */}
      {restoreTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setRestoreTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <h3 className="text-sm font-black text-foreground">Confirm Snapshot Restore</h3>
              </div>
              <button type="button" onClick={() => setRestoreTarget(null)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-muted-foreground">
              <p>
                You are restoring from <strong className="font-mono text-foreground">{restoreTarget.fileName}</strong>.
              </p>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-[13px] text-emerald-800 dark:text-emerald-200 font-semibold">
                Safety guarantee: Dharix will automatically create a <code>PRE_RESTORE_SAFETY</code> backup of the current live database before restoring.
              </div>
              <div className="pt-1">
                <label className="block text-[13px] font-bold text-foreground mb-1">
                  Type <code className="font-mono bg-muted px-1 py-0.5 rounded">RESTORE</code> to confirm:
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="RESTORE"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 font-mono text-xs font-bold uppercase"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="rounded-xl border border-border px-3.5 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmText.trim() !== 'RESTORE' || restoreMutation.isPending}
                onClick={() => restoreMutation.mutate()}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {restoreMutation.isPending ? 'Creating Safety Backup & Restoring...' : 'Confirm Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
