'use client';

import { useMutation } from '@tanstack/react-query';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  Eye,
  EyeOff,
  PackageCheck,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { resources, type StockTransferRecord } from '@/lib/resources';

type ItemReceiveState = {
  receivedQty: number;
  receivedSerials: string[];
};

function maskImei(sn: string): string {
  if (sn.length <= 6) return sn;
  return `${'•'.repeat(Math.max(4, sn.length - 5))}${sn.slice(-5)}`;
}

export function StockTransferReceiveModal({
  transfer,
  onClose,
  onReceived,
}: {
  transfer: StockTransferRecord | null;
  onClose: () => void;
  onReceived: (updated: StockTransferRecord) => void;
}) {
  const [itemStates, setItemStates] = useState<Record<string, ItemReceiveState>>({});
  const [scanInput, setScanInput] = useState('');
  const [scanAlert, setScanAlert] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  const [showFullSerials, setShowFullSerials] = useState(true);
  const [discrepancyNotes, setDiscrepancyNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!transfer) return;
    const initial: Record<string, ItemReceiveState> = {};
    for (const item of transfer.items) {
      const isSerialized = item.dispatchedSerials.length > 0 || item.product.requiresSerial;
      initial[item.id] = {
        receivedQty: isSerialized ? 0 : item.dispatchedQty,
        receivedSerials: [],
      };
    }
    setItemStates(initial);
    setScanInput('');
    setScanAlert(null);
    setDiscrepancyNotes('');
    setSubmitError(null);
  }, [transfer]);

  const receiveMutation = useMutation({
    mutationFn: async () => {
      if (!transfer) throw new Error('No transfer selected');
      const itemsPayload = transfer.items.map((item) => {
        const st = itemStates[item.id] || { receivedQty: 0, receivedSerials: [] };
        const isSerialized = item.dispatchedSerials.length > 0;
        const rQty = isSerialized ? st.receivedSerials.length : st.receivedQty;
        const missing = Math.max(0, item.dispatchedQty - rQty);
        return {
          transferItemId: item.id,
          receivedQty: rQty,
          missingOrDamagedQty: missing,
          ...(isSerialized ? { receivedSerials: st.receivedSerials } : {}),
        };
      });
      return resources.receiveStockTransfer(transfer.id, {
        items: itemsPayload,
        discrepancyNotes: discrepancyNotes.trim() || undefined,
      });
    },
    onSuccess: (updated) => {
      onReceived(updated);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setSubmitError(msg || 'Failed to verify and receive shipment.');
    },
  });

  if (!transfer) return null;

  const hasSerializedItems = transfer.items.some((i) => i.dispatchedSerials.length > 0);

  const handleScanArrivingSerial = () => {
    const scanned = scanInput.trim();
    if (!scanned) return;
    setScanInput('');

    // Find which transfer item expects this serial
    const matchedItem = transfer.items.find((i) => i.dispatchedSerials.includes(scanned));
    if (!matchedItem) {
      setScanAlert({
        type: 'error',
        message: `Unexpected / Wrong IMEI: "${scanned}" is NOT part of shipment ${transfer.transferNumber}!`,
      });
      return;
    }

    const current = itemStates[matchedItem.id] || { receivedQty: 0, receivedSerials: [] };
    if (current.receivedSerials.includes(scanned)) {
      setScanAlert({
        type: 'success',
        message: `IMEI "${scanned}" was already scanned and verified for ${matchedItem.product.name}.`,
      });
      return;
    }

    const nextSerials = [...current.receivedSerials, scanned];
    setItemStates((prev) => ({
      ...prev,
      [matchedItem.id]: {
        receivedQty: nextSerials.length,
        receivedSerials: nextSerials,
      },
    }));
    setScanAlert({
      type: 'success',
      message: `Verified ${scanned} (${nextSerials.length}/${matchedItem.dispatchedSerials.length}) for ${matchedItem.product.name}.`,
    });
  };

  const toggleExpectedSerial = (itemId: string, serialNumber: string) => {
    setScanAlert(null);
    setItemStates((prev) => {
      const curr = prev[itemId] || { receivedQty: 0, receivedSerials: [] };
      const exists = curr.receivedSerials.includes(serialNumber);
      const nextSerials = exists
        ? curr.receivedSerials.filter((s) => s !== serialNumber)
        : [...curr.receivedSerials, serialNumber];
      return {
        ...prev,
        [itemId]: {
          receivedQty: nextSerials.length,
          receivedSerials: nextSerials,
        },
      };
    });
  };

  const checkAllSerialsForItem = (itemId: string, allSerials: string[]) => {
    setScanAlert(null);
    setItemStates((prev) => ({
      ...prev,
      [itemId]: {
        receivedQty: allSerials.length,
        receivedSerials: [...allSerials],
      },
    }));
  };

  let totalDispatched = 0;
  let totalReceived = 0;
  let totalMissing = 0;

  for (const item of transfer.items) {
    const st = itemStates[item.id] || { receivedQty: 0, receivedSerials: [] };
    const isSerialized = item.dispatchedSerials.length > 0;
    const rQty = isSerialized ? st.receivedSerials.length : st.receivedQty;
    totalDispatched += item.dispatchedQty;
    totalReceived += rQty;
    totalMissing += Math.max(0, item.dispatchedQty - rQty);
  }

  const hasDiscrepancy = totalMissing > 0;
  const fromName = transfer.fromStore.displayName || transfer.fromStore.name;
  const toName = transfer.toStore.displayName || transfer.toStore.name;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700">
              <PackageCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-black text-foreground">
                Verify &amp; Receive Shipment ·{' '}
                <span className="font-mono text-primary">{transfer.transferNumber}</span>
              </h2>
              <p className="text-[13px] text-muted-foreground">
                From <strong>{fromName}</strong> ({transfer.fromStore.city}) → To{' '}
                <strong>{toName}</strong> ({transfer.toStore.city})
                {transfer.courierOrDriverName ? ` · ${transfer.courierOrDriverName}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {submitError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Arriving Barcode Scanner Bar (for serialized items) */}
          {hasSerializedItems && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Barcode className="h-4 w-4 text-primary" />
                  <span className="text-xs font-black text-foreground">
                    Scan Arriving IMEI / Serial Barcodes to Check Off
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFullSerials((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                  {showFullSerials ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  <span>{showFullSerials ? 'Mask Expected IMEIs' : 'Show Full IMEIs'}</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleScanArrivingSerial();
                    }
                  }}
                  placeholder="Scan barcode sticker on box or type IMEI and press Enter..."
                  className="h-9 flex-1 rounded-xl border border-border bg-background px-3 font-mono text-xs font-bold"
                />
                <button
                  type="button"
                  onClick={handleScanArrivingSerial}
                  className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground"
                >
                  Verify IMEI
                </button>
              </div>
              {scanAlert && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-2 ${
                    scanAlert.type === 'error'
                      ? 'bg-rose-600 text-white'
                      : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                  }`}
                >
                  {scanAlert.type === 'error' ? (
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  )}
                  <span>{scanAlert.message}</span>
                </div>
              )}
            </div>
          )}

          {/* Shipment Line Items */}
          <div className="space-y-3">
            {transfer.items.map((item) => {
              const st = itemStates[item.id] || { receivedQty: 0, receivedSerials: [] };
              const isSerialized = item.dispatchedSerials.length > 0;
              const currentReceived = isSerialized ? st.receivedSerials.length : st.receivedQty;
              const missing = Math.max(0, item.dispatchedQty - currentReceived);
              const isComplete = missing === 0;

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    isComplete
                      ? 'border-emerald-300 bg-emerald-50/30 dark:bg-emerald-950/15'
                      : 'border-amber-300 bg-amber-50/30 dark:bg-amber-950/15'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-black text-foreground">{item.product.name}</p>
                        {isSerialized && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900">
                            <Smartphone className="h-3 w-3" />
                            <span>{item.product.serialLabel || 'IMEI'}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] font-mono text-muted-foreground">
                        SKU: {item.product.sku} · Dispatched: <strong>{item.dispatchedQty} {item.product.unit}</strong> · Unit Cost: Rs. {item.unitCost.toLocaleString()}
                      </p>
                    </div>

                    {isSerialized ? (
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-lg px-2.5 py-1 text-xs font-black ${
                            isComplete
                              ? 'bg-emerald-600 text-white'
                              : 'bg-amber-600 text-white'
                          }`}
                        >
                          Verified {currentReceived} / {item.dispatchedQty}
                        </span>
                        {!isComplete && (
                          <button
                            type="button"
                            onClick={() => checkAllSerialsForItem(item.id, item.dispatchedSerials)}
                            className="rounded-lg border border-border bg-card px-2.5 py-1 text-[13px] font-bold text-foreground hover:bg-muted"
                          >
                            Mark All Verified
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <label className="block text-xs font-bold uppercase text-muted-foreground">
                            Received Qty
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={item.dispatchedQty}
                            value={st.receivedQty}
                            onChange={(e) => {
                              const val = Math.min(
                                item.dispatchedQty,
                                Math.max(0, Math.floor(Number(e.target.value) || 0)),
                              );
                              setItemStates((prev) => ({
                                ...prev,
                                [item.id]: { ...st, receivedQty: val },
                              }));
                            }}
                            className="mt-0.5 h-8 w-24 rounded-lg border border-border bg-card px-2 text-center font-mono text-xs font-black"
                          />
                        </div>
                        {missing > 0 && (
                          <span className="rounded-lg bg-rose-100 border border-rose-300 px-2.5 py-1 text-[13px] font-bold text-rose-800">
                            Missing: {missing}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Expected Serial Checklist */}
                  {isSerialized && (
                    <div className="pt-2 border-t border-border/60">
                      <p className="text-xs font-bold uppercase text-muted-foreground mb-1.5">
                        Expected {item.product.serialLabel || 'IMEI'} Manifest (Scan above or click to verify):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {item.dispatchedSerials.map((sn) => {
                          const verified = st.receivedSerials.includes(sn);
                          return (
                            <button
                              key={sn}
                              type="button"
                              onClick={() => toggleExpectedSerial(item.id, sn)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[13px] font-bold transition-all ${
                                verified
                                  ? 'border-emerald-500 bg-emerald-600 text-white'
                                  : 'border-amber-400 bg-card text-amber-900 dark:text-amber-200 hover:border-primary'
                              }`}
                            >
                              {verified ? (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              ) : (
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                              )}
                              <span>{showFullSerials ? sn : maskImei(sn)}</span>
                              <span className="text-xs uppercase opacity-90">
                                {verified ? 'Verified' : 'Pending'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Discrepancy Warning & Notes */}
          {hasDiscrepancy && (
            <div className="rounded-xl border-2 border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-4 space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-black text-rose-900 dark:text-rose-200">
                    Shortage Detected ({totalMissing} unit{totalMissing === 1 ? '' : 's'} missing or unverified)
                  </p>
                  <p className="text-[13px] text-rose-800 dark:text-rose-300">
                    Confirming receipt now will add the {totalReceived} verified unit(s) into {toName} stock, place this
                    transfer in <strong>DISCREPANCY_HOLD</strong>, mark missing IMEIs as{' '}
                    <strong>DISCREPANCY_MISSING</strong>, and notify the Company Owner for investigation.
                  </p>
                </div>
              </div>
              <textarea
                rows={2}
                value={discrepancyNotes}
                onChange={(e) => setDiscrepancyNotes(e.target.value)}
                placeholder="Describe missing boxes, courier damage, or seal tamper notes for the Company Owner..."
                className="w-full rounded-xl border border-rose-300 bg-white dark:bg-background px-3 py-2 text-xs"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5 bg-muted/20">
          <div className="text-xs text-muted-foreground">
            Receiving <strong className="text-foreground">{totalReceived}</strong> of{' '}
            <strong className="text-foreground">{totalDispatched}</strong> dispatched unit(s)
            {hasDiscrepancy ? (
              <span className="ml-2 font-bold text-rose-700">· {totalMissing} Missing (Discrepancy Hold)</span>
            ) : (
              <span className="ml-2 font-bold text-emerald-700">· 100% Matched (Completed)</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold text-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={receiveMutation.isPending}
              onClick={() => receiveMutation.mutate()}
              className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white shadow-sm disabled:opacity-50 ${
                hasDiscrepancy ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <PackageCheck className="h-4 w-4" />
              <span>
                {receiveMutation.isPending
                  ? 'Finalizing...'
                  : hasDiscrepancy
                    ? 'Confirm Receipt with Discrepancy Hold'
                    : 'Confirm Complete Receipt & Unlock Stock'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
