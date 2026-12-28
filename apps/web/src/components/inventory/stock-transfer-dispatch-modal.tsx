'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Barcode,
  Check,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import {
  resources,
  type BranchCatalogTransferItem,
  type StockTransferRecord,
  type StockTransferStoreMeta,
} from '@/lib/resources';

interface TransferDraftLine {
  product: BranchCatalogTransferItem;
  dispatchedQty: number;
  selectedSerials: string[];
}

export function StockTransferDispatchModal({
  stores,
  defaultFromStoreId,
  onClose,
  onDispatched,
}: {
  stores: StockTransferStoreMeta[];
  defaultFromStoreId: string;
  onClose: () => void;
  onDispatched: (transfer: StockTransferRecord) => void;
}) {
  const { user } = useAuth();
  const isStoreManager = user?.storeRole === 'STORE_MANAGER' && !user?.isSuperAdmin;

  const [fromStoreId, setFromStoreId] = useState(defaultFromStoreId || stores[0]?.id || '');
  const destinationOptions = stores.filter((s) => s.id !== fromStoreId);
  const [toStoreId, setToStoreId] = useState(destinationOptions[0]?.id || '');
  const [courier, setCourier] = useState('');
  const [trackingRef, setTrackingRef] = useState('');
  const [notes, setNotes] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [lines, setLines] = useState<TransferDraftLine[]>([]);
  const [activeSerialLineProductId, setActiveSerialLineProductId] = useState<string | null>(null);
  const [serialScanInput, setSerialScanInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['branch-transfer-catalog', fromStoreId],
    queryFn: () => resources.branchTransferCatalog(fromStoreId),
    enabled: Boolean(fromStoreId),
  });

  const catalog = catalogQuery.data ?? [];
  const filteredCatalog = catalog.filter((item) => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return item.availableStock > 0;
    return (
      item.name.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q) ||
      (item.barcode || '').toLowerCase().includes(q) ||
      (item.departmentName || '').toLowerCase().includes(q) ||
      (item.collectionName || '').toLowerCase().includes(q)
    );
  });

  const addProductLine = (prod: BranchCatalogTransferItem) => {
    setFormError(null);
    if (prod.availableStock <= 0) {
      setFormError(`"${prod.name}" has 0 available stock in the source branch.`);
      return;
    }
    setLines((prev) => {
      const existing = prev.find((l) => l.product.id === prod.id);
      if (existing) {
        if (existing.dispatchedQty >= prod.availableStock) return prev;
        return prev.map((l) =>
          l.product.id === prod.id ? { ...l, dispatchedQty: l.dispatchedQty + 1 } : l,
        );
      }
      return [...prev, { product: prod, dispatchedQty: 1, selectedSerials: [] }];
    });
    if (prod.requiresSerial) {
      setActiveSerialLineProductId(prod.id);
    }
  };

  const toggleSerialForLine = (productId: string, serialNumber: string) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.product.id !== productId) return l;
        const exists = l.selectedSerials.includes(serialNumber);
        if (exists) {
          return { ...l, selectedSerials: l.selectedSerials.filter((s) => s !== serialNumber) };
        }
        if (l.selectedSerials.length >= l.dispatchedQty) {
          return l;
        }
        return { ...l, selectedSerials: [...l.selectedSerials, serialNumber] };
      }),
    );
  };

  const handleScanSerialInPicker = (line: TransferDraftLine) => {
    const val = serialScanInput.trim();
    if (!val) return;
    setSerialScanInput('');
    if (line.selectedSerials.includes(val)) return;
    if (line.selectedSerials.length >= line.dispatchedQty) {
      setFormError(`Already selected ${line.dispatchedQty}/${line.dispatchedQty} ${line.product.serialLabel}(s). Increase quantity first.`);
      return;
    }
    setFormError(null);
    setLines((prev) =>
      prev.map((l) =>
        l.product.id === line.product.id
          ? { ...l, selectedSerials: [...l.selectedSerials, val] }
          : l,
      ),
    );
  };

  const missingSerialLines = lines.filter(
    (l) => l.product.requiresSerial && l.selectedSerials.length !== l.dispatchedQty,
  );
  const totalValuation = lines.reduce((acc, l) => acc + l.dispatchedQty * l.product.costPrice, 0);

  const dispatchMutation = useMutation({
    mutationFn: () =>
      resources.createStockTransfer({
        fromStoreId,
        toStoreId,
        courierOrDriverName: courier.trim() || undefined,
        trackingOrVehicleRef: trackingRef.trim() || undefined,
        notes: notes.trim() || undefined,
        dispatchImmediately: true,
        items: lines.map((l) => ({
          productId: l.product.id,
          dispatchedQty: l.dispatchedQty,
          ...(l.product.requiresSerial ? { dispatchedSerials: l.selectedSerials } : {}),
        })),
      }),
    onSuccess: (created) => {
      onDispatched(created);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFormError(msg || 'Failed to dispatch inter-branch transfer.');
    },
  });

  const activeSerialLine = lines.find((l) => l.product.id === activeSerialLineProductId) ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Truck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-black text-foreground">New Inter-Branch Stock Transfer &amp; Dispatch</h2>
              <p className="text-[13px] text-muted-foreground">
                Deducts source stock, locks serialized IMEIs as IN_TRANSIT, and generates a Printable Gate Pass.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {formError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Branch & Courier Header */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-border bg-muted/20 p-4">
            <div>
              <label className="text-xs font-bold uppercase text-muted-foreground">Source Branch *</label>
              <select
                value={fromStoreId}
                disabled={isStoreManager}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setFromStoreId(nextFrom);
                  setLines([]);
                  setActiveSerialLineProductId(null);
                  const alt = stores.find((s) => s.id !== nextFrom);
                  if (alt && toStoreId === nextFrom) setToStoreId(alt.id);
                }}
                className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs font-bold disabled:opacity-70"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.city})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold uppercase text-muted-foreground">Destination Branch *</label>
              <select
                value={toStoreId}
                onChange={(e) => setToStoreId(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs font-bold"
              >
                {destinationOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.city})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold uppercase text-muted-foreground">Courier / Rider Name</label>
              <input
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
                placeholder="e.g. TCS / Company Rider"
                className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold uppercase text-muted-foreground">Tracking / Slip #</label>
              <input
                value={trackingRef}
                onChange={(e) => setTrackingRef(e.target.value)}
                placeholder="e.g. TCS-PK-88412"
                className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Source Catalog Picker */}
            <div className="lg:col-span-5 rounded-xl border border-border bg-background p-3.5 space-y-3">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-2.5" />
                <input
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search SKU, barcode, or item name..."
                  className="h-8 w-full rounded-lg border border-border bg-card pl-8 pr-3 text-xs"
                />
              </div>

              <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                {catalogQuery.isLoading ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">Loading source branch stock...</p>
                ) : filteredCatalog.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">No stocked products found in this branch.</p>
                ) : (
                  filteredCatalog.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addProductLine(prod)}
                      className="w-full text-left rounded-xl border border-border bg-card p-2.5 hover:border-primary/50 transition-all flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{prod.name}</p>
                        <p className="text-xs text-muted-foreground font-mono">
                          {prod.sku} · Avail: <strong className="text-emerald-700">{prod.availableStock} {prod.unit}</strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {prod.requiresSerial && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-900">
                            IMEI
                          </span>
                        )}
                        <Plus className="h-4 w-4 text-primary" />
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Dispatch Manifest Lines */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                  Dispatch Manifest ({lines.length} item{lines.length === 1 ? '' : 's'})
                </p>
                <span className="font-mono text-xs font-bold text-foreground">
                  Valuation: Rs. {totalValuation.toLocaleString()}
                </span>
              </div>

              {lines.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
                  Click items on the left to add them to this transfer shipment.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {lines.map((line) => {
                    const serialMissing =
                      line.product.requiresSerial && line.selectedSerials.length !== line.dispatchedQty;
                    return (
                      <div
                        key={line.product.id}
                        className={`rounded-xl border p-3 space-y-2 ${
                          serialMissing ? 'border-amber-400 bg-amber-50/40 dark:bg-amber-950/20' : 'border-border bg-background'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground">{line.product.name}</p>
                            <p className="text-xs font-mono text-muted-foreground">
                              Avail: {line.product.availableStock} {line.product.unit} · Cost Rs. {line.product.costPrice.toLocaleString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              max={line.product.availableStock}
                              value={line.dispatchedQty}
                              onChange={(e) => {
                                const qty = Math.min(
                                  line.product.availableStock,
                                  Math.max(1, Math.floor(Number(e.target.value) || 1)),
                                );
                                setLines((prev) =>
                                  prev.map((l) =>
                                    l.product.id === line.product.id
                                      ? { ...l, dispatchedQty: qty, selectedSerials: l.selectedSerials.slice(0, qty) }
                                      : l,
                                  ),
                                );
                              }}
                              className="h-8 w-20 rounded-lg border border-border bg-card px-2 text-center font-mono text-xs font-bold"
                            />
                            {line.product.requiresSerial && (
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveSerialLineProductId(
                                    activeSerialLineProductId === line.product.id ? null : line.product.id,
                                  )
                                }
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] font-bold ${
                                  serialMissing
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                }`}
                              >
                                <Smartphone className="h-3.5 w-3.5" />
                                <span>
                                  IMEIs ({line.selectedSerials.length}/{line.dispatchedQty})
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setLines((prev) => prev.filter((l) => l.product.id !== line.product.id));
                                if (activeSerialLineProductId === line.product.id) setActiveSerialLineProductId(null);
                              }}
                              className="rounded-lg p-1.5 text-muted-foreground hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Inline Scan / Pick In-Stock IMEIs Panel */}
                        {activeSerialLine?.product.id === line.product.id && (
                          <div className="rounded-lg border border-border bg-card p-3 space-y-2.5">
                            <div className="flex items-center gap-2">
                              <Barcode className="h-4 w-4 text-primary shrink-0" />
                              <input
                                autoFocus
                                value={serialScanInput}
                                onChange={(e) => setSerialScanInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleScanSerialInPicker(line);
                                  }
                                }}
                                placeholder={`Scan or type ${line.product.serialLabel} and press Enter...`}
                                className="h-8 flex-1 rounded-lg border border-border bg-background px-2.5 font-mono text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => handleScanSerialInPicker(line)}
                                className="h-8 rounded-lg bg-primary px-3 text-[13px] font-bold text-primary-foreground"
                              >
                                Add
                              </button>
                            </div>

                            {line.product.availableSerials.length > 0 && (
                              <div>
                                <p className="text-xs font-bold uppercase text-muted-foreground mb-1">
                                  In-Stock {line.product.serialLabel}s at Source Branch (Click to pick):
                                </p>
                                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                                  {line.product.availableSerials.map((sn) => {
                                    const checked = line.selectedSerials.includes(sn);
                                    return (
                                      <button
                                        key={sn}
                                        type="button"
                                        onClick={() => toggleSerialForLine(line.product.id, sn)}
                                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs font-bold transition-all ${
                                          checked
                                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800'
                                            : 'border-border bg-background text-foreground hover:border-primary/50'
                                        }`}
                                      >
                                        {checked && <Check className="h-3 w-3" />}
                                        <span>{sn}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {line.selectedSerials.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-1 border-t border-border">
                                {line.selectedSerials.map((sn) => (
                                  <span
                                    key={sn}
                                    className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-primary"
                                  >
                                    <span>{sn}</span>
                                    <button
                                      type="button"
                                      onClick={() => toggleSerialForLine(line.product.id, sn)}
                                      className="hover:text-rose-600"
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="text-xs font-bold uppercase text-muted-foreground">Dispatch Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional instructions for destination store manager..."
                  className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5 bg-muted/20">
          <div className="text-xs text-muted-foreground">
            {missingSerialLines.length > 0 ? (
              <span className="font-bold text-amber-700">
                Select exact IMEI/Serial numbers for {missingSerialLines.length} serialized item(s) before dispatch.
              </span>
            ) : (
              <span>Atomic dispatch deducts source stock &amp; locks IMEIs as IN_TRANSIT.</span>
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
              disabled={
                lines.length === 0 ||
                !toStoreId ||
                missingSerialLines.length > 0 ||
                dispatchMutation.isPending
              }
              onClick={() => dispatchMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <span>{dispatchMutation.isPending ? 'Dispatching...' : 'Mark as Dispatched (In-Transit)'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
