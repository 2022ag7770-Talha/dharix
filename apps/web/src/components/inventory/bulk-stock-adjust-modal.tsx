'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Boxes, Download, Plus, Trash2, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { resources, type InventoryItem } from '@/lib/resources';

type BulkAdjRow = {
  key: string;
  productId: string;
  productName: string;
  sku: string;
  currentOnHand: number;
  type: 'INCREASE' | 'DECREASE' | 'ADJUSTMENT';
  quantity: number;
  reason: string;
};

interface BulkStockAdjustModalProps {
  isOpen: boolean;
  onClose: () => void;
  inventory: InventoryItem[];
}

export function BulkStockAdjustModal({ isOpen, onClose, inventory }: BulkStockAdjustModalProps) {
  const queryClient = useQueryClient();
  const [defaultReason, setDefaultReason] = useState('Physical stock count reconciliation');
  const [rows, setRows] = useState<BulkAdjRow[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      resources.bulkInventoryAdjust({
        defaultReason: defaultReason.trim() || 'Bulk stock adjustment',
        items: rows.map((r) => ({
          productId: r.productId,
          type: r.type,
          quantity: r.quantity,
          reason: r.reason.trim() || undefined,
        })),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      setRows([]);
      setError(null);
      setNotice(null);
      onClose();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      setError(err?.response?.data?.message || 'Bulk stock adjustment failed.');
    },
  });

  if (!isOpen) return null;

  const filtered = inventory
    .filter((i) => !rows.some((r) => r.productId === i.product.id))
    .filter((i) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        i.product.name.toLowerCase().includes(q) ||
        i.product.sku.toLowerCase().includes(q)
      );
    })
    .slice(0, 8);

  const addItem = (item: InventoryItem) => {
    setError(null);
    setRows((prev) => [
      ...prev,
      {
        key: `adj-${item.product.id}-${Date.now()}`,
        productId: item.product.id,
        productName: item.product.name,
        sku: item.product.sku,
        currentOnHand: item.onHand,
        type: 'INCREASE',
        quantity: 1,
        reason: '',
      },
    ]);
  };

  const handleDownloadCsv = () => {
    const first = inventory[0];
    const headers = ['SKU*', 'Action (INCREASE/DECREASE/ADJUSTMENT)*', 'Quantity*', 'Reason'];
    const sample = [first?.product.sku || 'SKU-001', 'INCREASE', '5', 'Stock count correction'];
    const csv = '\uFEFF' + [headers.join(','), sample.join(',')].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Dharix_Bulk_Stock_Adjustment_Template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = async (file: File) => {
    setError(null);
    setNotice(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', raw: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      if (!ws) return;
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '', raw: false });
      const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
      const readCol = (obj: Record<string, unknown>, keys: string[]) => {
        for (const [k, v] of Object.entries(obj)) {
          if (keys.includes(norm(k))) return String(v ?? '').trim();
        }
        return '';
      };

      const map = new Map<string, InventoryItem>();
      for (const inv of inventory) {
        map.set(inv.product.sku.trim().toLowerCase(), inv);
      }

      const added: BulkAdjRow[] = [];
      rawRows.forEach((raw, idx) => {
        const sku = readCol(raw, ['sku', 'skubarcode', 'barcode']);
        const inv = map.get(sku.toLowerCase());
        if (!inv) return;
        const actionRaw = readCol(raw, ['actionincreasedecreaseadjustment', 'action', 'type']).toUpperCase();
        const type = (['INCREASE', 'DECREASE', 'ADJUSTMENT'].includes(actionRaw)
          ? actionRaw
          : 'INCREASE') as BulkAdjRow['type'];
        const qty = Math.max(1, Math.floor(Number(readCol(raw, ['quantity', 'qty'])) || 1));
        const reason = readCol(raw, ['reason', 'notes']);
        added.push({
          key: `adj-imp-${inv.product.id}-${Date.now()}-${idx}`,
          productId: inv.product.id,
          productName: inv.product.name,
          sku: inv.product.sku,
          currentOnHand: inv.onHand,
          type,
          quantity: qty,
          reason,
        });
      });

      if (added.length === 0) {
        setError('No matching SKUs found in the uploaded adjustment sheet.');
        return;
      }
      setRows((prev) => {
        const seen = new Set(prev.map((r) => r.productId));
        return [...prev, ...added.filter((r) => !seen.has(r.productId))];
      });
      setNotice(`Loaded ${added.length} adjustment line(s) from ${file.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse adjustment file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        data-testid="bulk-stock-adjust-modal"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Boxes className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-black text-foreground">Bulk Stock Adjustment (Multi-Item / CSV)</h2>
              <p className="text-xs text-muted-foreground">
                Adjust multiple products atomically in one batch — add manually or upload CSV/Excel.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-300 bg-[#FEF2F2] p-3 text-xs font-bold text-[#DC2626] flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-muted-foreground uppercase">Batch Reason</label>
            <input
              type="text"
              value={defaultReason}
              onChange={(e) => setDefaultReason(e.target.value)}
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
            />
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-muted-foreground">Add Products</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold hover:bg-muted"
                >
                  <Download className="h-3 w-3" />
                  <span>CSV Template</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFileUpload(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/40 bg-emerald-600/10 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-600/20"
                >
                  <Upload className="h-3 w-3" />
                  <span>Upload CSV / Excel</span>
                </button>
              </div>
            </div>
            {notice && (
              <div className="rounded-lg border border-emerald-300 bg-[#ECFDF5] px-2.5 py-1.5 text-xs font-semibold text-[#059669]">
                {notice}
              </div>
            )}
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product by name or SKU..."
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
            />
            {filtered.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {filtered.map((item) => (
                  <button
                    key={item.product.id}
                    type="button"
                    onClick={() => addItem(item)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold hover:border-primary"
                  >
                    <Plus className="h-3 w-3 text-primary" />
                    <span>{item.product.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">({item.onHand})</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            {rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                Add items above or upload a CSV/Excel sheet to apply bulk stock updates.
              </div>
            ) : (
              rows.map((row) => (
                <div key={row.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
                  <div className="flex-1 min-w-[160px]">
                    <div className="text-xs font-bold text-foreground">{row.productName}</div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      {row.sku} · On Hand: {row.currentOnHand}
                    </div>
                  </div>
                  <select
                    value={row.type}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) => (r.key === row.key ? { ...r, type: e.target.value as BulkAdjRow['type'] } : r)),
                      )
                    }
                    className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
                  >
                    <option value="INCREASE">+ Increase</option>
                    <option value="DECREASE">- Decrease</option>
                    <option value="ADJUSTMENT">= Set Exact Qty</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={row.quantity}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) => (r.key === row.key ? { ...r, quantity: Math.max(1, Number(e.target.value) || 1) } : r)),
                      )
                    }
                    className="w-20 h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                    className="h-8 w-8 flex items-center justify-center rounded-lg border border-red-200 text-[#DC2626] hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border px-5 py-3.5 bg-muted/20">
          <span className="text-xs font-semibold text-muted-foreground">{rows.length} product(s) queued</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-border px-4 py-2 text-xs font-bold">
              Cancel
            </button>
            <button
              type="button"
              disabled={rows.length === 0 || mutation.isPending}
              onClick={() => mutation.mutate()}
              data-testid="submit-bulk-adjust-btn"
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50"
            >
              {mutation.isPending ? 'Applying...' : `Apply ${rows.length} Adjustment(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
