'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Barcode,
  Download,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { escapePrintHtml, openBrandedPrintDocument } from '@/components/export/export-toolbar';
import { useAuth } from '@/contexts/auth-context';
import {
  resources,
  type Product,
  type RtvRecord,
  type SupplierRecord,
} from '@/lib/resources';

type RtvDraftRow = {
  key: string;
  productId: string;
  productName: string;
  sku: string;
  requiresSerial: boolean;
  serialLabel: string;
  availableStock: number;
  quantityReturned: number;
  unitCost: number;
  condition: 'DEFECTIVE' | 'RESELLABLE_EXCESS' | 'EXPIRED' | 'DAMAGED';
  returnedSerials: string[];
  availableSerialOptions: string[];
  serialInput: string;
};

interface RtvReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  suppliers: SupplierRecord[];
  products: Product[];
  stores?: Array<{ id: string; name: string; city: string }>;
  activeStoreId?: string;
}

export function printRtvDebitNote(rtv: RtvRecord, storeName?: string, storeAddress?: string, storePhone?: string) {
  const rowsHtml = rtv.items
    .map(
      (item, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>
          <strong>${escapePrintHtml(item.product.name)}</strong><br/>
          <span style="font-size:10px;color:#475569;font-family:monospace;">SKU: ${escapePrintHtml(item.product.sku)}</span>
          ${
            item.returnedSerials && item.returnedSerials.length > 0
              ? `<div style="font-size:10px;color:#1D4ED8;font-family:monospace;margin-top:2px;">IMEI/Serials: ${escapePrintHtml(item.returnedSerials.join(', '))}</div>`
              : ''
          }
        </td>
        <td style="text-align:center;">${escapePrintHtml(item.condition.replace(/_/g, ' '))}</td>
        <td style="text-align:right;font-family:monospace;">${item.quantityReturned}</td>
        <td style="text-align:right;font-family:monospace;">Rs. ${Number(item.unitCost).toLocaleString()}</td>
        <td style="text-align:right;font-family:monospace;font-weight:700;">Rs. ${Number(item.lineTotal).toLocaleString()}</td>
      </tr>
    `,
    )
    .join('');

  const bodyHtml = `
    <div style="display:flex;justify-content:space-between;gap:16px;margin-bottom:16px;padding:12px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;">
      <div>
        <div style="font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;">Return To Vendor (Supplier)</div>
        <div style="font-size:15px;font-weight:800;color:#0f172a;margin-top:2px;">${escapePrintHtml(rtv.supplier.name)}</div>
        ${rtv.supplier.phone ? `<div style="font-size:12px;color:#334155;">Phone: ${escapePrintHtml(rtv.supplier.phone)}</div>` : ''}
        ${rtv.supplier.address ? `<div style="font-size:12px;color:#334155;">${escapePrintHtml(rtv.supplier.address)}</div>` : ''}
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;font-weight:700;color:#dc2626;text-transform:uppercase;">RTV Debit Note #</div>
        <div style="font-size:16px;font-weight:900;font-family:monospace;color:#0b1e3b;">${escapePrintHtml(rtv.rtvNumber)}</div>
        <div style="font-size:12px;color:#334155;">Date: ${new Date(rtv.returnedAt).toLocaleString()}</div>
        <div style="font-size:12px;color:#334155;">Reason: <strong>${escapePrintHtml(rtv.reason.replace(/_/g, ' '))}</strong></div>
        <div style="font-size:12px;color:#334155;">Settlement: <strong>${escapePrintHtml(rtv.settlementType.replace(/_/g, ' '))}</strong></div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:40px;text-align:center;">#</th>
          <th>Product / SKU / Returned IMEIs</th>
          <th style="width:120px;text-align:center;">Condition</th>
          <th style="width:70px;text-align:right;">Qty</th>
          <th style="width:110px;text-align:right;">Unit Cost</th>
          <th style="width:120px;text-align:right;">Debit Total</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot>
        <tr style="background:#eff6ff;">
          <td colspan="5" style="text-align:right;font-weight:800;font-size:13px;">TOTAL DEBIT NOTE VALUE (PKR):</td>
          <td style="text-align:right;font-weight:900;font-size:14px;font-family:monospace;color:#0b1e3b;">Rs. ${Number(rtv.totalDebitAmount).toLocaleString()}</td>
        </tr>
      </tfoot>
    </table>

    ${rtv.notes ? `<p style="margin-top:12px;font-size:12px;color:#334155;"><strong>Notes:</strong> ${escapePrintHtml(rtv.notes)}</p>` : ''}

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:44px;">
      <div style="border-top:1px solid #94a3b8;padding-top:6px;font-size:11px;color:#475569;text-align:center;">
        Prepared &amp; Dispatched By (${escapePrintHtml(rtv.returnedBy?.name || 'Store Manager')})
      </div>
      <div style="border-top:1px solid #94a3b8;padding-top:6px;font-size:11px;color:#475569;text-align:center;">
        Vendor / Driver Acknowledgment Signature &amp; Stamp
      </div>
    </div>
  `;

  openBrandedPrintDocument({
    title: `RTV Debit Note — ${rtv.rtvNumber}`,
    subtitle: `Supplier Return Voucher · ${rtv.supplier.name}`,
    storeName: storeName || rtv.store?.name || 'Dharix Retail Store',
    branchLine: storeAddress || storePhone ? [storeAddress, storePhone].filter(Boolean).join(' · ') : undefined,
    paper: 'A4_PORTRAIT',
    metaLeft: [
      { label: 'RTV Debit Note #', value: rtv.rtvNumber },
      { label: 'Supplier', value: rtv.supplier.name },
      { label: 'Reason', value: rtv.reason.replace(/_/g, ' ') },
    ],
    metaRight: [
      { label: 'Return Date', value: new Date(rtv.returnedAt).toLocaleString() },
      { label: 'Settlement', value: rtv.settlementType.replace(/_/g, ' ') },
      { label: 'Total Debit', value: `Rs. ${Number(rtv.totalDebitAmount).toLocaleString()}` },
    ],
    bodyHtml,
    footerNote: `RTV Debit Note ${rtv.rtvNumber} · Generated by Dharix Retail ERP`,
  });
}

export function RtvReturnModal({
  isOpen,
  onClose,
  suppliers,
  products,
  stores = [],
  activeStoreId,
}: RtvReturnModalProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [supplierId, setSupplierId] = useState('');
  const [storeId, setStoreId] = useState('');
  const [reason, setReason] = useState('DEFECTIVE');
  const [settlementType, setSettlementType] = useState('DEBIT_PAYABLE');
  const [notes, setNotes] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [rows, setRows] = useState<RtvDraftRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [printAfterSubmit, setPrintAfterSubmit] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSupplierId(suppliers[0]?.id || '');
    setStoreId(activeStoreId || stores[0]?.id || '');
    setReason('DEFECTIVE');
    setSettlementType('DEBIT_PAYABLE');
    setNotes('');
    setProductSearch('');
    setRows([]);
    setFormError(null);
    setImportNotice(null);
  }, [isOpen, suppliers, stores, activeStoreId]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const eligible = products.filter((p) => (p.stockQuantity ?? 0) > 0 && !rows.some((r) => r.productId === p.id));
    if (!q) return eligible.slice(0, 8);
    return eligible
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [products, productSearch, rows]);

  const addProductLine = async (prod: Product) => {
    setFormError(null);
    const isSerial = Boolean(prod.requiresSerial || prod.trackSerials);
    let serialOptions: string[] = [];
    if (isSerial) {
      try {
        const inspector = await resources.productSerialsInspector(prod.id);
        serialOptions = inspector.serials
          .filter((s) => ['IN_STOCK', 'RETURNED', 'DEFECTIVE'].includes(s.status))
          .map((s) => s.serialNumber);
      } catch {
        serialOptions = [];
      }
    }
    setRows((prev) => [
      ...prev,
      {
        key: `rtv-${prod.id}-${Date.now()}`,
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        requiresSerial: isSerial,
        serialLabel: prod.serialLabel || 'IMEI',
        availableStock: prod.stockQuantity ?? 0,
        quantityReturned: 1,
        unitCost: Number(prod.costPrice ?? 0),
        condition: 'DEFECTIVE',
        returnedSerials: isSerial && serialOptions.length > 0 ? [serialOptions[0]] : [],
        availableSerialOptions: serialOptions,
        serialInput: '',
      },
    ]);
  };

  const handleDownloadRtvCsvTemplate = () => {
    const first = products.find((p) => (p.stockQuantity ?? 0) > 0) || products[0];
    const headers = ['SKU / Barcode*', 'Qty Returned*', 'Unit Cost (Rs.)', 'Condition (DEFECTIVE/RESELLABLE_EXCESS/EXPIRED/DAMAGED)', 'Returned IMEIs (semicolon separated)'];
    const sample = [first?.sku || 'SKU-001', '1', String(Number(first?.costPrice || 500)), 'DEFECTIVE', ''];
    const csv = '\uFEFF' + [headers.join(','), sample.join(',')].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Dharix_RTV_Bulk_Template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleBulkRtvUpload = async (file: File) => {
    setFormError(null);
    setImportNotice(null);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array', raw: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      if (!ws) return;
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '', raw: false });
      const normKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
      const readCol = (obj: Record<string, unknown>, candidates: string[]) => {
        for (const [k, v] of Object.entries(obj)) {
          if (candidates.includes(normKey(k))) return String(v ?? '').trim();
        }
        return '';
      };

      const lookup = new Map<string, Product>();
      for (const p of products) {
        lookup.set(p.sku.trim().toLowerCase(), p);
        if (p.barcode) lookup.set(p.barcode.trim().toLowerCase(), p);
      }

      const added: RtvDraftRow[] = [];
      for (let i = 0; i < rawRows.length; i++) {
        const raw = rawRows[i];
        const code = readCol(raw, ['skubarcode', 'sku', 'barcode']);
        const prod = lookup.get(code.toLowerCase());
        if (!prod) continue;
        const qtyRaw = readCol(raw, ['qtyreturned', 'qty', 'quantity']);
        const costRaw = readCol(raw, ['unitcostrs', 'unitcost', 'cost']);
        const condRaw = readCol(raw, ['conditiondefectiveresellableexcessexpireddamaged', 'condition']).toUpperCase();
        const serialsRaw = readCol(raw, ['returnedimeissemicolonseparated', 'imeis', 'serials', 'returnedserials']);
        const serials = serialsRaw ? serialsRaw.split(/[;,\r\n|]+/).map((s) => s.trim()).filter(Boolean) : [];
        const isSerial = Boolean(prod.requiresSerial || prod.trackSerials);
        const qty = Math.max(1, Math.min(prod.stockQuantity || 1, Math.floor(Number(qtyRaw) || serials.length || 1)));
        const validCond = (['DEFECTIVE', 'RESELLABLE_EXCESS', 'EXPIRED', 'DAMAGED'].includes(condRaw)
          ? condRaw
          : 'DEFECTIVE') as RtvDraftRow['condition'];

        added.push({
          key: `rtv-imp-${prod.id}-${Date.now()}-${i}`,
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          requiresSerial: isSerial,
          serialLabel: prod.serialLabel || 'IMEI',
          availableStock: prod.stockQuantity ?? 0,
          quantityReturned: isSerial && serials.length > 0 ? serials.length : qty,
          unitCost: Math.max(0, Number(costRaw.replace(/,/g, '')) || Number(prod.costPrice ?? 0)),
          condition: validCond,
          returnedSerials: serials,
          availableSerialOptions: serials,
          serialInput: '',
        });
      }

      if (added.length === 0) {
        setFormError(`No matching products found in ${file.name}.`);
        return;
      }
      setRows((prev) => {
        const seen = new Set(prev.map((r) => r.productId));
        return [...prev, ...added.filter((r) => !seen.has(r.productId))];
      });
      setImportNotice(`Loaded ${added.length} RTV return line(s) from ${file.name}.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to parse RTV file.');
    }
  };

  const totalDebit = useMemo(
    () => rows.reduce((sum, r) => sum + r.quantityReturned * r.unitCost, 0),
    [rows],
  );

  const submitMutation = useMutation({
    mutationFn: () =>
      resources.createRtv({
        supplierId,
        storeId: storeId || undefined,
        reason,
        settlementType,
        notes: notes.trim() || undefined,
        items: rows.map((r) => ({
          productId: r.productId,
          quantityReturned: r.quantityReturned,
          unitCost: r.unitCost,
          condition: r.condition,
          returnedSerials: r.requiresSerial ? r.returnedSerials : undefined,
        })),
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['rtvs'] });
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      void queryClient.invalidateQueries({ queryKey: ['supplier-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      if (printAfterSubmit) {
        printRtvDebitNote(
          created,
          user?.activeStore?.displayName || user?.activeStore?.name,
          user?.activeStore?.address || '',
          user?.activeStore?.phone || '',
        );
      }
      onClose();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      setFormError(err?.response?.data?.message || 'Failed to record RTV return.');
    },
  });

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        data-testid="rtv-return-modal"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-400">
              <RotateCcw className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-black text-foreground">Return to Vendor (RTV / Debit Note)</h2>
              <p className="text-xs text-muted-foreground">
                Return defective or excess stock one-by-one or in bulk (CSV/Excel), decrement inventory &amp; print A4 Debit Note.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {formError && (
            <div className="rounded-xl border border-red-300 bg-[#FEF2F2] p-3 text-xs font-bold text-[#DC2626] flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-muted-foreground">Supplier *</label>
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
              <label className="mb-1 block text-xs font-bold uppercase text-muted-foreground">Return Reason</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
              >
                <option value="DEFECTIVE">Defective / Dead on Arrival</option>
                <option value="DAMAGED_IN_TRANSIT">Damaged in Transit</option>
                <option value="EXCESS_STOCK">Unsold / Excess Stock</option>
                <option value="EXPIRED">Near Expiry / Expired</option>
                <option value="WRONG_ITEM">Wrong Item Delivered</option>
                <option value="WARRANTY_RETURN">Vendor Warranty Claim</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-muted-foreground">Settlement</label>
              <select
                value={settlementType}
                onChange={(e) => setSettlementType(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
              >
                <option value="DEBIT_PAYABLE">Debit Supplier Payable Balance</option>
                <option value="CASH_REFUND">Cash Refund Received</option>
                <option value="BANK_REFUND">Bank / Raast Refund</option>
                <option value="REPLACEMENT_PENDING">Replacement Stock Pending</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-muted-foreground">
                Select Items to Return (Single or Bulk CSV/Excel)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadRtvCsvTemplate}
                  data-testid="rtv-download-template-btn"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold hover:bg-muted"
                >
                  <Download className="h-3 w-3" />
                  <span>RTV CSV Template</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleBulkRtvUpload(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="rtv-bulk-upload-btn"
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-600/40 bg-blue-600/10 px-2.5 py-1 text-xs font-bold text-[#1D4ED8] hover:bg-blue-600/20"
                >
                  <Upload className="h-3 w-3" />
                  <span>Bulk Upload (.csv / .xlsx)</span>
                </button>
              </div>
            </div>

            {importNotice && (
              <div className="rounded-lg border border-emerald-300 bg-[#ECFDF5] px-2.5 py-1.5 text-xs font-semibold text-[#059669]">
                {importNotice}
              </div>
            )}

            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder="Search in-stock item by name, SKU, or barcode..."
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
            />

            {filteredProducts.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => void addProductLine(p)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold hover:border-primary hover:bg-primary/5"
                  >
                    <Plus className="h-3 w-3 text-primary" />
                    <span>{p.name}</span>
                    <span className="text-[11px] font-mono text-muted-foreground">({p.stockQuantity})</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            {rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                Add one or more products above (or upload a bulk CSV/Excel file) to build your RTV Debit Note.
              </div>
            ) : (
              rows.map((row) => (
                <div key={row.key} className="rounded-xl border border-border bg-card p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[200px]">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-foreground">{row.productName}</span>
                        {row.requiresSerial && (
                          <span className="inline-flex items-center gap-1 rounded bg-blue-500/10 px-1.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                            <Barcode className="h-3 w-3" /> {row.serialLabel} Required
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-muted-foreground">
                        {row.sku} · On Hand: {row.availableStock}
                      </p>
                    </div>

                    <div className="w-20">
                      <label className="mb-1 block text-[11px] font-bold text-muted-foreground">Qty</label>
                      <input
                        type="number"
                        min={1}
                        max={row.availableStock}
                        value={row.quantityReturned}
                        onChange={(e) => {
                          const qty = Math.max(1, Math.min(row.availableStock, Number(e.target.value) || 1));
                          setRows((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, quantityReturned: qty } : r)),
                          );
                        }}
                        className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-bold"
                      />
                    </div>

                    <div className="w-28">
                      <label className="mb-1 block text-[11px] font-bold text-muted-foreground">Unit Cost (Rs.)</label>
                      <input
                        type="number"
                        min={0}
                        value={row.unitCost}
                        onChange={(e) => {
                          const cost = Math.max(0, Number(e.target.value) || 0);
                          setRows((prev) => prev.map((r) => (r.key === row.key ? { ...r, unitCost: cost } : r)));
                        }}
                        className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-bold"
                      />
                    </div>

                    <div className="w-40">
                      <label className="mb-1 block text-[11px] font-bold text-muted-foreground">Condition</label>
                      <select
                        value={row.condition}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r) =>
                              r.key === row.key
                                ? { ...r, condition: e.target.value as RtvDraftRow['condition'] }
                                : r,
                            ),
                          )
                        }
                        className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs"
                      >
                        <option value="DEFECTIVE">Defective</option>
                        <option value="DAMAGED">Damaged</option>
                        <option value="RESELLABLE_EXCESS">Excess (Resellable)</option>
                        <option value="EXPIRED">Expired</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                      className="h-8 w-8 flex items-center justify-center rounded-lg border border-red-200 text-[#DC2626] hover:bg-red-50"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {row.requiresSerial && (
                    <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#1D4ED8]">
                          Select {row.quantityReturned} {row.serialLabel}(s) to return ({row.returnedSerials.length}/{row.quantityReturned}):
                        </span>
                      </div>
                      {row.availableSerialOptions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {row.availableSerialOptions.map((sn) => {
                            const selected = row.returnedSerials.includes(sn);
                            return (
                              <button
                                key={sn}
                                type="button"
                                onClick={() =>
                                  setRows((prev) =>
                                    prev.map((r) => {
                                      if (r.key !== row.key) return r;
                                      const exists = r.returnedSerials.includes(sn);
                                      const next = exists
                                        ? r.returnedSerials.filter((x) => x !== sn)
                                        : [...r.returnedSerials, sn];
                                      return {
                                        ...r,
                                        returnedSerials: next,
                                        quantityReturned: Math.max(1, next.length || r.quantityReturned),
                                      };
                                    }),
                                  )
                                }
                                className={`rounded-md border px-2 py-0.5 text-xs font-mono font-bold transition-colors ${
                                  selected
                                    ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                                    : 'border-border bg-card text-foreground hover:border-[#1D4ED8]'
                                }`}
                              >
                                {sn}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-muted-foreground">Return Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Returned via TCS / vendor van, damaged outer seal..."
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5 bg-muted/20">
          <div className="flex items-center gap-4">
            <div>
              <div className="text-[11px] font-bold uppercase text-muted-foreground">Total Debit Note Value</div>
              <div className="text-lg font-black font-mono text-foreground">Rs. {totalDebit.toLocaleString()}</div>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={printAfterSubmit}
                onChange={(e) => setPrintAfterSubmit(e.target.checked)}
                className="rounded border-border"
              />
              <Printer className="h-3.5 w-3.5 text-primary" />
              <span>Auto-Print A4 Debit Note</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-xs font-bold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!supplierId || rows.length === 0 || submitMutation.isPending}
              onClick={() => submitMutation.mutate()}
              data-testid="submit-rtv-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{submitMutation.isPending ? 'Posting RTV...' : 'Post RTV & Update Stock'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
