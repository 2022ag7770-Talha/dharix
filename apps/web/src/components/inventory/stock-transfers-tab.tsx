'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  PackageCheck,
  Plus,
  Printer,
  ShieldCheck,
  Smartphone,
  Truck,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AccessNotGrantedBanner } from '@/components/auth/permission-guard';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { StockTransferDispatchModal } from '@/components/inventory/stock-transfer-dispatch-modal';
import { StockTransferReceiveModal } from '@/components/inventory/stock-transfer-receive-modal';
import { TransferGatePassModal } from '@/components/inventory/transfer-gate-pass-modal';
import { useAuth } from '@/contexts/auth-context';
import { resources, type StockTransferRecord } from '@/lib/resources';

type DirectionFilter = 'all' | 'incoming' | 'outgoing' | 'discrepancy';

function statusBadgeClasses(status: string): string {
  switch (status) {
    case 'IN_TRANSIT':
      return 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/60 dark:text-blue-200';
    case 'COMPLETED':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200';
    case 'DISCREPANCY_HOLD':
    case 'PARTIALLY_RECEIVED':
      return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200';
    case 'CANCELLED':
      return 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300';
    default:
      return 'bg-amber-100 text-amber-800 border-amber-300';
  }
}

export function StockTransfersTab() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSalesperson = user?.storeRole === 'SALESPERSON';
  const isOwnerOrAdmin =
    user?.storeRole === 'COMPANY_OWNER' || Boolean(user?.isSuperAdmin) || Boolean(user?.isDharixManager);

  const [direction, setDirection] = useState<DirectionFilter>('all');
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [receiveTransfer, setReceiveTransfer] = useState<StockTransferRecord | null>(null);
  const [gatePassTransfer, setGatePassTransfer] = useState<StockTransferRecord | null>(null);
  const [resolveTarget, setResolveTarget] = useState<StockTransferRecord | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const transfersQuery = useQuery({
    queryKey: ['stock-transfers', direction],
    queryFn: () => resources.stockTransfers({ direction }),
    enabled: !isSalesperson,
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => resources.cancelStockTransfer(id),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['stock-transfers'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setActionError(msg || 'Failed to cancel transfer.');
    },
  });

  const resolveMutation = useMutation({
    mutationFn: (payload: { id: string; notes: string }) =>
      resources.resolveTransferDiscrepancy(payload.id, {
        resolutionNotes: payload.notes,
        markCompleted: true,
      }),
    onSuccess: () => {
      setResolveTarget(null);
      setResolutionNotes('');
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['stock-transfers'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setActionError(msg || 'Failed to resolve discrepancy.');
    },
  });

  if (isSalesperson) {
    return (
      <AccessNotGrantedBanner
        message="Access not granted for this user. Inter-branch stock transfers require Store Manager or Company Owner permission."
        showBackActions={false}
      />
    );
  }

  if (transfersQuery.isLoading) {
    return (
      <div className="rounded-2xl border border-border bg-card p-10 text-center text-xs text-muted-foreground">
        Loading inter-branch stock transfers...
      </div>
    );
  }

  const data = transfersQuery.data;
  if (!data) {
    return (
      <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-xs font-bold text-rose-800">
        Unable to load inter-branch stock transfers.
      </div>
    );
  }

  if (!data.multiBranchEligible) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 p-7 text-center space-y-3 shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-700">
          <Lock className="h-6 w-6" />
        </span>
        <h3 className="text-base font-black text-foreground">Multi-Branch Stock Transfers</h3>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Your current plan (<strong>{data.planTier}</strong>) is configured for a single branch. Upgrade to{' '}
          <strong>PRO</strong> or <strong>ENTERPRISE</strong> to add multiple city branches and track in-transit stock
          &amp; IMEIs between stores.
        </p>
        <div className="pt-2">
          <Link
            href="/subscription"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95"
          >
            <span>Upgrade Plan for Multi-Branch Transfers →</span>
          </Link>
        </div>
      </div>
    );
  }

  const transfers = data.transfers;
  const activeStoreId = data.activeStoreId || user?.activeStore?.id || '';

  return (
    <div className="space-y-5">
      {actionError && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="text-rose-700 hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-[13px] font-bold uppercase text-muted-foreground">Incoming In-Transit Shipments</p>
          <p className="mt-1 text-2xl font-black text-blue-700 dark:text-blue-400">
            {data.incomingInTransitCount}
          </p>
          <p className="text-[13px] text-muted-foreground">Awaiting verification at active branch</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-[13px] font-bold uppercase text-muted-foreground">Total In-Transit Valuation</p>
          <p className="mt-1 text-2xl font-black font-mono text-foreground">
            Rs. {data.totalInTransitValuation.toLocaleString()}
          </p>
          <p className="text-[13px] text-muted-foreground">Stock cost currently moving between branches</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-[13px] font-bold uppercase text-muted-foreground">Open Discrepancy Holds</p>
          <p
            className={`mt-1 text-2xl font-black ${
              data.discrepancyCount > 0 ? 'text-rose-600' : 'text-emerald-600'
            }`}
          >
            {data.discrepancyCount}
          </p>
          <p className="text-[13px] text-muted-foreground">Missing units or unverified IMEIs</p>
        </div>
      </div>

      {/* Filter & Actions Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All Transfers' },
              { id: 'incoming', label: `Incoming (${data.incomingInTransitCount})` },
              { id: 'outgoing', label: 'Outgoing' },
              { id: 'discrepancy', label: `Discrepancies (${data.discrepancyCount})` },
            ] as Array<{ id: DirectionFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDirection(tab.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                direction === tab.id
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'bg-muted/50 text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportToolbar
            reportTitle="Inter-Branch Stock Transfers & Transit Valuation Report"
            filePrefix="Inter_Branch_Stock_Transfers"
            dateRangeLabel={`${transfers.length} transfer(s) · Filter: ${direction.toUpperCase()}`}
            columns={[
              { key: 'transferNumber', label: 'Transfer #' },
              { key: 'status', label: 'Status' },
              { key: 'fromBranch', label: 'Source Branch' },
              { key: 'toBranch', label: 'Destination Branch' },
              { key: 'courier', label: 'Courier / Rider' },
              { key: 'tracking', label: 'Tracking Ref' },
              { key: 'dispatchedUnits', label: 'Dispatched Qty', align: 'right' },
              { key: 'receivedUnits', label: 'Received Qty', align: 'right' },
              { key: 'valuation', label: 'Cost Valuation (Rs.)', align: 'right' },
              { key: 'dispatchedAt', label: 'Dispatched Date' },
            ]}
            rows={transfers.map((t) => ({
              transferNumber: t.transferNumber,
              status: t.status,
              fromBranch: `${t.fromStore.displayName || t.fromStore.name} (${t.fromStore.city})`,
              toBranch: `${t.toStore.displayName || t.toStore.name} (${t.toStore.city})`,
              courier: t.courierOrDriverName || '—',
              tracking: t.trackingOrVehicleRef || '—',
              dispatchedUnits: t.items.reduce((a, i) => a + i.dispatchedQty, 0),
              receivedUnits: t.items.reduce((a, i) => a + i.receivedQty, 0),
              valuation: t.totalCostValuation,
              dispatchedAt: t.dispatchedAt ? new Date(t.dispatchedAt).toLocaleString() : '—',
            }))}
            extraSheets={[
              {
                name: 'InTransit_IMEI_Manifest',
                columns: [
                  { key: 'transferNumber', label: 'Transfer #' },
                  { key: 'transferStatus', label: 'Shipment Status' },
                  { key: 'fromBranch', label: 'From Branch' },
                  { key: 'toBranch', label: 'To Branch' },
                  { key: 'productName', label: 'Product' },
                  { key: 'sku', label: 'SKU' },
                  { key: 'serialNumber', label: 'IMEI / Serial Number' },
                  { key: 'verifiedStatus', label: 'Verification' },
                ],
                rows: transfers.flatMap((t) =>
                  t.items.flatMap((item) =>
                    item.dispatchedSerials.map((sn) => ({
                      transferNumber: t.transferNumber,
                      transferStatus: t.status,
                      fromBranch: t.fromStore.displayName || t.fromStore.name,
                      toBranch: t.toStore.displayName || t.toStore.name,
                      productName: item.product.name,
                      sku: item.product.sku,
                      serialNumber: sn,
                      verifiedStatus: item.receivedSerials.includes(sn)
                        ? 'RECEIVED_VERIFIED'
                        : t.status === 'DISCREPANCY_HOLD'
                          ? 'DISCREPANCY_MISSING'
                          : t.status === 'IN_TRANSIT'
                            ? 'IN_TRANSIT'
                            : t.status,
                    })),
                  ),
                ),
              },
            ]}
            summaryKpis={[
              { label: 'Total Transfers', value: String(transfers.length) },
              { label: 'Incoming In-Transit', value: String(data.incomingInTransitCount) },
              {
                label: 'In-Transit Valuation',
                value: `Rs. ${data.totalInTransitValuation.toLocaleString()}`,
              },
            ]}
          />

          <button
            type="button"
            onClick={() => setShowDispatchModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>New Stock Transfer</span>
          </button>
        </div>
      </div>

      {/* Transfers List */}
      {transfers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center space-y-2">
          <Truck className="mx-auto h-8 w-8 text-muted-foreground/60" />
          <p className="text-sm font-bold text-foreground">No inter-branch transfers in this view</p>
          <p className="text-xs text-muted-foreground">
            Click &ldquo;New Stock Transfer&rdquo; to dispatch stock or serialized IMEIs to another city branch.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {transfers.map((trf) => {
            const fromName = trf.fromStore.displayName || trf.fromStore.name;
            const toName = trf.toStore.displayName || trf.toStore.name;
            const canReceive =
              trf.status === 'IN_TRANSIT' &&
              (isOwnerOrAdmin || user?.activeStore?.id === trf.toStoreId || activeStoreId === trf.toStoreId);
            const canCancel =
              (trf.status === 'IN_TRANSIT' || trf.status === 'DRAFT') &&
              (isOwnerOrAdmin || user?.activeStore?.id === trf.fromStoreId);
            const totalUnits = trf.items.reduce((acc, i) => acc + i.dispatchedQty, 0);
            const totalSerials = trf.items.reduce((acc, i) => acc + i.dispatchedSerials.length, 0);

            return (
              <article
                key={trf.id}
                className="rounded-2xl border border-border bg-card p-4 shadow-2xs space-y-3 hover:border-primary/40 transition-colors"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-black text-primary">{trf.transferNumber}</span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-black uppercase ${statusBadgeClasses(
                          trf.status,
                        )}`}
                      >
                        {trf.status.replace(/_/g, ' ')}
                      </span>
                      {trf.toStoreId === activeStoreId && trf.status === 'IN_TRANSIT' && (
                        <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-black text-white">
                          INCOMING TO THIS BRANCH
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-foreground">
                      <span>
                        {fromName} ({trf.fromStore.city})
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-primary" />
                      <span>
                        {toName} ({trf.toStore.city})
                      </span>
                    </div>
                    <p className="text-[13px] text-muted-foreground">
                      Dispatched: {trf.dispatchedAt ? new Date(trf.dispatchedAt).toLocaleString() : '—'}
                      {trf.dispatchedBy?.name ? ` by ${trf.dispatchedBy.name}` : ''}
                      {trf.courierOrDriverName ? ` · Courier: ${trf.courierOrDriverName}` : ''}
                      {trf.trackingOrVehicleRef ? ` (${trf.trackingOrVehicleRef})` : ''}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="font-mono text-sm font-black text-foreground">
                      Rs. {trf.totalCostValuation.toLocaleString()}
                    </p>
                    <p className="text-[13px] text-muted-foreground">
                      {totalUnits} unit{totalUnits === 1 ? '' : 's'} · {trf.items.length} SKU
                      {trf.items.length === 1 ? '' : 's'}
                      {totalSerials > 0 ? ` · ${totalSerials} IMEI(s)` : ''}
                    </p>
                  </div>
                </div>

                {/* Line Items Summary */}
                <div className="rounded-xl bg-muted/30 border border-border/70 p-3 space-y-2">
                  {trf.items.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-start justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-foreground">
                          {item.product.name}{' '}
                          <span className="font-mono text-xs text-muted-foreground">({item.product.sku})</span>
                        </p>
                        {item.dispatchedSerials.length > 0 && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <Smartphone className="h-3 w-3 text-amber-600 shrink-0" />
                            {item.dispatchedSerials.map((sn) => {
                              const verified = item.receivedSerials.includes(sn);
                              return (
                                <span
                                  key={sn}
                                  className={`rounded px-1.5 py-0.5 font-mono text-xs font-bold ${
                                    verified
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : trf.status === 'DISCREPANCY_HOLD'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {sn}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <div className="font-mono text-[13px] font-bold shrink-0 text-right">
                        <span>
                          Sent: {item.dispatchedQty} {item.product.unit}
                        </span>
                        {trf.status !== 'IN_TRANSIT' && trf.status !== 'CANCELLED' && (
                          <span className="ml-2 text-emerald-700">· Rcvd: {item.receivedQty}</span>
                        )}
                        {item.missingOrDamagedQty > 0 && (
                          <span className="ml-2 text-rose-600">· Missing: {item.missingOrDamagedQty}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {trf.discrepancyNotes && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-[13px] text-rose-900 dark:text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Discrepancy / Resolution Log:</strong> {trf.discrepancyNotes}
                    </div>
                  </div>
                )}

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setGatePassTransfer(trf)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted"
                  >
                    <Printer className="h-3.5 w-3.5 text-primary" />
                    <span>Print Gate Pass</span>
                  </button>

                  {canReceive && (
                    <button
                      type="button"
                      onClick={() => setReceiveTransfer(trf)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      <span>Verify &amp; Receive Shipment</span>
                    </button>
                  )}

                  {isOwnerOrAdmin && trf.status === 'DISCREPANCY_HOLD' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResolveTarget(trf);
                        setResolutionNotes('');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-amber-700"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Resolve Discrepancy</span>
                    </button>
                  )}

                  {canCancel && (
                    <button
                      type="button"
                      disabled={cancelMutation.isPending}
                      onClick={() => cancelMutation.mutate(trf.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Cancel &amp; Restore Stock</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Dispatch Modal */}
      {showDispatchModal && (
        <StockTransferDispatchModal
          stores={data.stores}
          defaultFromStoreId={activeStoreId}
          onClose={() => setShowDispatchModal(false)}
          onDispatched={(created) => {
            setShowDispatchModal(false);
            setGatePassTransfer(created);
            queryClient.invalidateQueries({ queryKey: ['stock-transfers'] });
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
            queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
          }}
        />
      )}

      {/* Receiving Verification Modal */}
      <StockTransferReceiveModal
        transfer={receiveTransfer}
        onClose={() => setReceiveTransfer(null)}
        onReceived={() => {
          setReceiveTransfer(null);
          queryClient.invalidateQueries({ queryKey: ['stock-transfers'] });
          queryClient.invalidateQueries({ queryKey: ['inventory'] });
          queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
        }}
      />

      {/* Printable Gate Pass / Transfer Challan Modal */}
      <TransferGatePassModal transfer={gatePassTransfer} onClose={() => setGatePassTransfer(null)} />

      {/* Owner Discrepancy Resolution Modal */}
      {resolveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-amber-600" />
              <h3 className="text-sm font-black text-foreground">
                Resolve Discrepancy · {resolveTarget.transferNumber}
              </h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Document your audit resolution (e.g., courier insurance claim filed, or missing unit recovered at source
              branch) to close this discrepancy hold.
            </p>
            <textarea
              rows={3}
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder="Enter resolution details..."
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!resolutionNotes.trim() || resolveMutation.isPending}
                onClick={() => resolveMutation.mutate({ id: resolveTarget.id, notes: resolutionNotes.trim() })}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {resolveMutation.isPending ? 'Saving...' : 'Mark Resolved & Complete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
