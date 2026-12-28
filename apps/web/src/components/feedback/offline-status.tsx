'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  CloudOff,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/contexts/auth-context';
import { useOffline } from '@/contexts/offline-context';
import { resources, type SyncConflictRecord } from '@/lib/resources';
import { cn } from '@/lib/utils';

export function OfflineStatus() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const {
    isOnline,
    syncStatus,
    pendingCount,
    pendingItems,
    recentSynced,
    processQueue,
    refreshSnapshot,
    clearCompleted,
  } = useOffline();

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [imeiDrafts, setImeiDrafts] = useState<Record<string, string>>({});
  const [limitDrafts, setLimitDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const isManagerOrOwner = Boolean(
    user && (user.storeRole === 'COMPANY_OWNER' || user.storeRole === 'STORE_MANAGER' || user.isSuperAdmin),
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isDrawerOpen) return undefined;
    void refreshSnapshot();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDrawerOpen, refreshSnapshot]);

  const conflictsQuery = useQuery({
    queryKey: ['sync-conflicts'],
    queryFn: () => resources.syncConflicts('ALL'),
    enabled: Boolean(user && isOnline),
    refetchInterval: isDrawerOpen ? 15_000 : 60_000,
    retry: false,
  });

  const resolveMutation = useMutation({
    mutationFn: (payload: {
      conflictId: string;
      action: 'REASSIGN_IMEI' | 'ACKNOWLEDGE_STOCK_VARIANCE' | 'APPROVE_KHATA_OVERLIMIT' | 'DISMISS';
      replacementSerialNumber?: string;
      reconcileStockToZero?: boolean;
      newCreditLimit?: number;
      notes?: string;
    }) => {
      const { conflictId, ...body } = payload;
      return resources.resolveSyncConflict(conflictId, body);
    },
    onSuccess: () => {
      setFeedback({ type: 'success', message: 'Sync conflict resolved and audit logged.' });
      queryClient.invalidateQueries({ queryKey: ['sync-conflicts'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || err?.message || 'Failed to resolve conflict',
      });
    },
  });

  const unresolvedCount = conflictsQuery.data?.unresolvedCount ?? 0;
  const conflicts = conflictsQuery.data?.conflicts ?? [];
  const unresolvedConflicts = conflicts.filter((c) => c.status === 'UNRESOLVED');

  const pillConfig = (() => {
    if (!isOnline) {
      return {
        icon: WifiOff,
        text: pendingCount > 0 ? `Offline (${pendingCount})` : 'Offline',
        className: 'text-destructive border-destructive/30 bg-destructive/10 hover:bg-destructive/15',
      };
    }
    if (syncStatus === 'syncing') {
      return {
        icon: RefreshCw,
        text: 'Syncing...',
        className: 'text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10',
      };
    }
    if (unresolvedCount > 0) {
      return {
        icon: AlertTriangle,
        text: `Conflicts (${unresolvedCount})`,
        className: 'text-amber-700 dark:text-amber-300 border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/20',
      };
    }
    if (pendingCount > 0 || syncStatus === 'error') {
      return {
        icon: AlertTriangle,
        text: `Queue (${pendingCount})`,
        className: 'text-amber-600 border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20',
      };
    }
    return {
      icon: Check,
      text: 'Online',
      className: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/20 bg-emerald-500/5 hover:bg-emerald-500/15',
    };
  })();

  const PillIcon = pillConfig.icon;

  const renderConflictCard = (c: SyncConflictRecord) => {
    const details = (c.details ?? {}) as Record<string, unknown>;
    return (
      <div
        key={c.id}
        className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-3.5 space-y-2.5 text-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-xs font-black uppercase text-amber-800 dark:text-amber-200">
              <ShieldAlert className="h-3 w-3" />
              {c.conflictType.replace(/_/g, ' ')}
            </span>
            <p className="font-semibold text-foreground leading-snug">{c.summary}</p>
            <p className="text-xs text-muted-foreground font-mono">
              {c.offlineReceiptNumber ? `Offline Ref: ${c.offlineReceiptNumber} · ` : ''}
              {new Date(c.createdAt).toLocaleString()}
            </p>
          </div>
        </div>

        {isManagerOrOwner ? (
          <div className="pt-1 border-t border-amber-500/20 space-y-2">
            {c.conflictType === 'DUPLICATE_IMEI_CONFLICT' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={imeiDrafts[c.id] ?? ''}
                  onChange={(e) => setImeiDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                  placeholder="Enter replacement IMEI / Serial..."
                  className="flex-1 h-8 rounded-lg border border-border bg-background px-2.5 font-mono text-[13px]"
                />
                <button
                  type="button"
                  disabled={resolveMutation.isPending || !(imeiDrafts[c.id] ?? '').trim()}
                  onClick={() =>
                    resolveMutation.mutate({
                      conflictId: c.id,
                      action: 'REASSIGN_IMEI',
                      replacementSerialNumber: (imeiDrafts[c.id] ?? '').trim(),
                    })
                  }
                  className="h-8 rounded-lg bg-primary px-2.5 text-[13px] font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  Reassign IMEI
                </button>
              </div>
            )}

            {c.conflictType === 'NEGATIVE_STOCK_CONFLICT' && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={resolveMutation.isPending}
                  onClick={() =>
                    resolveMutation.mutate({
                      conflictId: c.id,
                      action: 'ACKNOWLEDGE_STOCK_VARIANCE',
                      reconcileStockToZero: false,
                    })
                  }
                  className="h-8 rounded-lg border border-border bg-card px-2.5 text-[13px] font-bold hover:bg-muted"
                >
                  Acknowledge Variance
                </button>
                <button
                  type="button"
                  disabled={resolveMutation.isPending}
                  onClick={() =>
                    resolveMutation.mutate({
                      conflictId: c.id,
                      action: 'ACKNOWLEDGE_STOCK_VARIANCE',
                      reconcileStockToZero: true,
                    })
                  }
                  className="h-8 rounded-lg bg-primary px-2.5 text-[13px] font-bold text-primary-foreground hover:bg-primary/90"
                >
                  Reconcile Stock to 0
                </button>
              </div>
            )}

            {c.conflictType === 'KHATA_LIMIT_CONFLICT' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  value={limitDrafts[c.id] ?? String(details.resultingBalance ?? '')}
                  onChange={(e) => setLimitDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                  placeholder="Optional new limit (Rs.)"
                  className="w-36 h-8 rounded-lg border border-border bg-background px-2 text-[13px]"
                />
                <button
                  type="button"
                  disabled={resolveMutation.isPending}
                  onClick={() =>
                    resolveMutation.mutate({
                      conflictId: c.id,
                      action: 'APPROVE_KHATA_OVERLIMIT',
                      newCreditLimit: limitDrafts[c.id] ? Number(limitDrafts[c.id]) : undefined,
                    })
                  }
                  className="h-8 rounded-lg bg-emerald-600 px-2.5 text-[13px] font-bold text-white hover:bg-emerald-700"
                >
                  Approve Khata Over-Limit
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-amber-700 dark:text-amber-300 font-semibold">
            Ask a Store Manager or Owner to resolve this sync conflict.
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFeedback(null);
          setIsDrawerOpen(true);
        }}
        title="Open Offline Sync Queue & Conflict Inspector"
        className={cn(
          'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer',
          pillConfig.className,
        )}
      >
        <PillIcon className={cn('h-3.5 w-3.5', syncStatus === 'syncing' && 'animate-spin')} />
        <span>{pillConfig.text}</span>
      </button>

      {mounted &&
        isDrawerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setIsDrawerOpen(false)}
          >
            <div
              className="w-full max-w-md h-full bg-card border-l border-border shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/30">
                <div className="flex items-center gap-2.5">
                  <div
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-xl',
                      isOnline
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-destructive/15 text-destructive',
                    )}
                  >
                    {isOnline ? <Wifi className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-foreground">Sync Status &amp; Conflict Queue</h3>
                    <p className="text-[13px] text-muted-foreground">
                      {isOnline ? 'Connected to Dharix API' : 'Offline Mode — IndexedDB persistence active'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Action Strip */}
              <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3 bg-background/60">
                <div className="flex items-center gap-3 text-xs">
                  <span>
                    Pending: <strong className="text-foreground">{pendingCount}</strong>
                  </span>
                  <span>
                    Conflicts:{' '}
                    <strong className={unresolvedCount > 0 ? 'text-amber-600' : 'text-emerald-600'}>
                      {unresolvedCount}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={!isOnline || syncStatus === 'syncing'}
                  onClick={() => {
                    setFeedback(null);
                    void processQueue().then(() => conflictsQuery.refetch());
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', syncStatus === 'syncing' && 'animate-spin')} />
                  <span>Sync Now</span>
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {feedback && (
                  <div
                    className={cn(
                      'rounded-xl border p-3 text-xs font-semibold flex items-center gap-2',
                      feedback.type === 'success'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-destructive/30 bg-destructive/10 text-destructive',
                    )}
                  >
                    {feedback.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                    <span>{feedback.message}</span>
                  </div>
                )}

                {/* 1. Pending Queued Transactions */}
                <section className="space-y-2.5">
                  <h4 className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                    Pending Offline Queue ({pendingItems.length})
                  </h4>
                  {pendingItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      All local offline transactions are synced.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {pendingItems.map((op) => (
                        <div
                          key={op.id ?? op.operationId}
                          className="rounded-xl border border-border bg-muted/20 p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-foreground">{op.entityType}</span>
                            <span
                              className={cn(
                                'rounded-full px-2 py-0.5 text-xs font-bold uppercase',
                                op.status === 'failed'
                                  ? 'bg-destructive/15 text-destructive'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                              )}
                            >
                              {op.status}
                            </span>
                          </div>
                          <p className="font-mono text-xs text-muted-foreground">
                            Ref: {op.offlineReceiptNumber || op.operationId}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Queued: {new Date(op.createdAt).toLocaleString()}
                          </p>
                          {op.lastError && (
                            <p className="text-xs font-semibold text-destructive">{op.lastError}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 2. Unresolved Conflicts */}
                <section className="space-y-2.5">
                  <h4 className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                    Unresolved Sync Conflicts ({unresolvedConflicts.length})
                  </h4>
                  {unresolvedConflicts.length === 0 ? (
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>Zero unresolved IMEI, stock, or Khata conflicts.</span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">{unresolvedConflicts.map(renderConflictCard)}</div>
                  )}
                </section>

                {/* 3. Recently Synced Transactions (OFF-... -> INV-... Mapping) */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                      Recently Synced ({recentSynced.length})
                    </h4>
                    {recentSynced.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void clearCompleted()}
                        className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>
                  {recentSynced.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No recently synced offline records.</p>
                  ) : (
                    <div className="space-y-2">
                      {recentSynced.map((op) => (
                        <div
                          key={op.id ?? op.operationId}
                          className="rounded-xl border border-border bg-card p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-foreground">{op.entityType}</span>
                            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              Synced
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 font-mono text-xs">
                            <span className="text-muted-foreground">{op.offlineReceiptNumber || op.operationId.slice(0, 14)}</span>
                            <ArrowRight className="h-3 w-3 text-primary shrink-0" />
                            <span className="font-bold text-foreground">
                              {op.serverReceiptNumber || op.serverId?.slice(0, 12) || 'Confirmed'}
                            </span>
                          </div>
                          {op.syncedAt && (
                            <p className="text-xs text-muted-foreground">
                              Synced at {new Date(op.syncedAt).toLocaleTimeString()}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
