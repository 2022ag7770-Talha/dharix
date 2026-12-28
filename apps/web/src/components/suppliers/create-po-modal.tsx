'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Plus, Printer, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  resources,
  type Product,
  type PurchaseOrderRecord,
  type SupplierRecord,
} from '@/lib/resources';

type PoLineDraft = {
  productId: string;
  productName: string;
  sku: string;
  orderedQty: number;
  unitCost: number;
};

type CreatePoModalProps = {
  isOpen: boolean;
  onClose: () => void;
  suppliers: SupplierRecord[];
  products: Product[];
  stores?: Array<{ id: string; name: string; city: string }>;
  activeStoreId?: string;
};

export function CreatePoModal({
  isOpen,
  onClose,
  suppliers,
  products,
  stores = [],
  activeStoreId,
}: CreatePoModalProps) {
  const queryClient = useQueryClient();
  const [supplierId, setSupplierId] = useState('');
  const [storeId, setStoreId] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [shippingCost, setShippingCost] = useState('0');
  const [taxAmount, setTaxAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<PoLineDraft[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSupplierId(suppliers[0]?.id || '');
    setStoreId(activeStoreId || stores[0]?.id || '');
    const defaultDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    setExpectedDeliveryDate(defaultDate);
    setShippingCost('0');
    setTaxAmount('0');
    setNotes('');
    setSearch('');
    setLines([]);
    setFormError(null);
  }, [isOpen, suppliers, stores, activeStoreId]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const available = products.filter((p) => !lines.some((l) => l.productId === p.id));
    if (!q) return available.slice(0, 8);
    return available
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [products, search, lines]);

  const subtotal = useMemo(() => lines.reduce((sum, l) => sum + l.orderedQty * l.unitCost, 0), [lines]);
  const totalAmount = subtotal + Math.max(0, Number(shippingCost || 0)) + Math.max(0, Number(taxAmount || 0));

  const createMutation = useMutation({
    mutationFn: (status: 'DRAFT' | 'ORDERED') =>
      resources.createPurchaseOrder({
        supplierId,
        storeId: storeId || undefined,
        status,
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        shippingCost: Math.max(0, Number(shippingCost || 0)),
        taxAmount: Math.max(0, Number(taxAmount || 0)),
        notes: notes.trim() || undefined,
        items: lines.map((l) => ({
          productId: l.productId,
          orderedQty: l.orderedQty,
          unitCost: l.unitCost,
        })),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-stats'] });
      onClose();
    },
    onError: (err: { response?: { data?: { message?: string | string[] } } }) => {
      const msg = err?.response?.data?.message;
      setFormError(Array.isArray(msg) ? msg.join(', ') : msg || 'Failed to create Purchase Order.');
    },
  });

  if (!isOpen) return null;

  const canSave = Boolean(supplierId) && lines.length > 0 && !createMutation.isPending;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 bg-muted/30 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Create Supplier Purchase Order</h3>
              <p className="text-[13px] text-muted-foreground mt-0.5">
                Draft or issue a formal Purchase Order to your supplier for branch replenishment
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {formError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">Supplier *</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
              >
                <option value="">Select supplier...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">
                Destination Branch
              </label>
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
              >
                {stores.length === 0 && <option value="">Active Store Branch</option>}
                {stores.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.city})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">
                Expected Delivery Date
              </label>
              <input
                type="date"
                value={expectedDeliveryDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
              />
            </div>
          </div>

          {/* Quick SKU / Product Picker */}
          <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
            <label className="block text-[13px] font-bold text-muted-foreground uppercase">
              Add Products to Purchase Order
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product by name or SKU..."
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
            />
            <div className="flex flex-wrap gap-1.5">
              {filteredProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setLines((prev) => [
                      ...prev,
                      {
                        productId: p.id,
                        productName: p.name,
                        sku: p.sku,
                        orderedQty: 5,
                        unitCost: Number(p.costPrice ?? 0),
                      },
                    ]);
                    setSearch('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[13px] font-semibold text-foreground hover:border-primary hover:bg-primary/5"
                >
                  <Plus className="h-3 w-3 text-primary" />
                  <span>{p.name}</span>
                  <span className="text-xs font-mono text-muted-foreground">
                    (Rs. {Number(p.costPrice ?? 0).toLocaleString()})
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Line Items */}
          {lines.length > 0 && (
            <div className="rounded-xl border border-border overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-xs font-bold uppercase text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-2 px-3">Product</th>
                    <th className="py-2 px-2 w-24">Ordered Qty</th>
                    <th className="py-2 px-2 w-32">Unit Cost (Rs.)</th>
                    <th className="py-2 px-3 text-right">Line Total</th>
                    <th className="py-2 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {lines.map((line, idx) => (
                    <tr key={line.productId}>
                      <td className="py-2 px-3">
                        <p className="font-bold text-foreground">{line.productName}</p>
                        <p className="text-xs font-mono text-muted-foreground">{line.sku}</p>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={1}
                          value={line.orderedQty}
                          onWheel={(e) => (e.target as HTMLInputElement).blur()}
                          onChange={(e) => {
                            const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, orderedQty: val } : l)),
                            );
                          }}
                          className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={line.unitCost}
                          onWheel={(e) => (e.target as HTMLInputElement).blur()}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, unitCost: val } : l)),
                            );
                          }}
                          className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-foreground">
                        Rs. {(line.orderedQty * line.unitCost).toLocaleString()}
                      </td>
                      <td className="py-2 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Extra costs & notes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">
                Shipping / Freight (Rs.)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={shippingCost}
                onWheel={(e) => (e.target as HTMLInputElement).blur()}
                onChange={(e) => setShippingCost(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">Tax (Rs.)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={taxAmount}
                onWheel={(e) => (e.target as HTMLInputElement).blur()}
                onChange={(e) => setTaxAmount(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
              />
            </div>
            <div className="rounded-xl border border-border bg-muted/30 px-3.5 py-2 flex flex-col justify-center">
              <span className="text-xs font-bold uppercase text-muted-foreground">PO Grand Total</span>
              <span className="text-base font-black font-mono text-foreground">
                Rs. {totalAmount.toLocaleString()}
              </span>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">Order Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery instructions or supplier terms..."
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
            />
          </div>
        </div>

        <div className="border-t border-border px-5 py-3.5 flex flex-wrap items-center justify-end gap-2 bg-muted/20 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={() => createMutation.mutate('DRAFT')}
            className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-45"
          >
            Save as Draft
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={() => createMutation.mutate('ORDERED')}
            className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-45"
          >
            {createMutation.isPending ? 'Creating...' : 'Mark as Ordered'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PoPrintSheetModal({
  po,
  onClose,
}: {
  po: PurchaseOrderRecord | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!po) return undefined;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [po, onClose]);

  if (!po) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3 print:hidden">
          <span className="text-xs font-black text-foreground">Purchase Order Summary — {po.poNumber}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 bg-white text-slate-900">
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-600">Purchase Order</p>
              <h2 className="text-xl font-black text-slate-950 font-mono">{po.poNumber}</h2>
              <p className="text-xs text-slate-600 mt-1">
                Order Date: {new Date(po.orderDate).toLocaleDateString()}
                {po.expectedDeliveryDate
                  ? ` · Expected: ${new Date(po.expectedDeliveryDate).toLocaleDateString()}`
                  : ''}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-block rounded-full border border-slate-300 px-2.5 py-0.5 text-xs font-black uppercase">
                {po.status.replace('_', ' ')}
              </span>
              <p className="text-xs font-bold text-slate-900 mt-2">
                Deliver To: {po.store ? `${po.store.name} (${po.store.city})` : 'Main Branch'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-xs font-bold uppercase text-slate-600">Vendor / Supplier</p>
              <p className="font-bold text-slate-950 mt-0.5">{po.supplier.name}</p>
              {po.supplier.contactPerson && <p className="text-slate-600">Attn: {po.supplier.contactPerson}</p>}
              {po.supplier.phone && <p className="text-slate-600">Tel: {po.supplier.phone}</p>}
            </div>
            <div className="text-right">
              <p className="text-xs font-bold uppercase text-slate-600">Issued By</p>
              <p className="font-bold text-slate-950 mt-0.5">{po.createdBy?.name || 'Store Management'}</p>
            </div>
          </div>

          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-y border-slate-300 bg-slate-50 text-xs font-bold uppercase text-slate-600">
                <th className="py-2 px-2">Item / SKU</th>
                <th className="py-2 px-2 text-center">Ordered</th>
                <th className="py-2 px-2 text-center">Received</th>
                <th className="py-2 px-2 text-right">Unit Cost</th>
                <th className="py-2 px-2 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {po.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2 px-2">
                    <p className="font-bold text-slate-900">{item.product.name}</p>
                    <p className="text-xs font-mono text-slate-600">{item.product.sku}</p>
                  </td>
                  <td className="py-2 px-2 text-center font-bold">{item.orderedQty}</td>
                  <td className="py-2 px-2 text-center text-slate-600">{item.receivedQty}</td>
                  <td className="py-2 px-2 text-right font-mono">Rs. {item.unitCost.toLocaleString()}</td>
                  <td className="py-2 px-2 text-right font-mono font-bold">
                    Rs. {item.lineTotal.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="ml-auto w-64 space-y-1 text-xs border-t border-slate-200 pt-3">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span className="font-mono font-semibold">Rs. {po.subtotal.toLocaleString()}</span>
            </div>
            {po.shippingCost > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Shipping</span>
                <span className="font-mono font-semibold">Rs. {po.shippingCost.toLocaleString()}</span>
              </div>
            )}
            {po.taxAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Tax</span>
                <span className="font-mono font-semibold">Rs. {po.taxAmount.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-black">
              <span>Grand Total</span>
              <span className="font-mono">Rs. {po.totalAmount.toLocaleString()}</span>
            </div>
          </div>

          {po.notes && (
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 border border-slate-200">
              <strong>Notes:</strong> {po.notes}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
