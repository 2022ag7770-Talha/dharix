'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Barcode,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  PackagePlus,
  Plus,
  Printer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import type { LabelQueueItem } from '@/components/labels/label-print-modal';
import {
  resources,
  type Product,
  type PurchaseOrderRecord,
  type SupplierRecord,
} from '@/lib/resources';

type GrnDraftRow = {
  key: string;
  poItemId?: string;
  productId: string;
  productName: string;
  sku: string;
  requiresSerial: boolean;
  serialLabel: string;
  currentStock: number;
  currentCost: number;
  maxReceivable?: number;
  quantityReceived: number;
  unitCost: number;
  sellingPriceUpdate: string;
  capturedSerials: string[];
  scanInput: string;
  pasteMode: boolean;
  pasteInput: string;
  rowError: string | null;
};

type GrnReceiveModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onGrnCompletedAndPrint?: (items: LabelQueueItem[], grnNumber: string) => void;
  initialPurchaseOrder?: PurchaseOrderRecord | null;
  suppliers: SupplierRecord[];
  products: Product[];
  stores?: Array<{ id: string; name: string; city: string }>;
  activeStoreId?: string;
};

export function GrnReceiveModal({
  isOpen,
  onClose,
  onGrnCompletedAndPrint,
  initialPurchaseOrder,
  suppliers,
  products,
  stores = [],
  activeStoreId,
}: GrnReceiveModalProps) {
  const queryClient = useQueryClient();
  const [supplierId, setSupplierId] = useState('');
  const [storeId, setStoreId] = useState('');
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<'CREDIT_PAYABLE' | 'PAID_CASH' | 'PAID_BANK' | 'PARTIAL'>(
    'CREDIT_PAYABLE',
  );
  const [amountPaid, setAmountPaid] = useState('');
  const [notes, setNotes] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [rows, setRows] = useState<GrnDraftRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const grnFileInputRef = useRef<HTMLInputElement | null>(null);
  const printAfterSubmitRef = useRef(false);
  const scanRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setSupplierInvoiceRef('');
    setPaymentStatus('CREDIT_PAYABLE');
    setAmountPaid('');
    setNotes('');
    setProductSearch('');

    if (initialPurchaseOrder) {
      setSupplierId(initialPurchaseOrder.supplierId);
      setStoreId(initialPurchaseOrder.storeId || activeStoreId || stores[0]?.id || '');
      const pendingRows: GrnDraftRow[] = initialPurchaseOrder.items
        .filter((i) => i.remainingQty > 0)
        .map((item) => {
          const catalogProd = products.find((p) => p.id === item.productId);
          return {
            key: `po-${item.id}`,
            poItemId: item.id,
            productId: item.productId,
            productName: item.product.name,
            sku: item.product.sku,
            requiresSerial: Boolean(item.product.requiresSerial || item.product.trackSerials || catalogProd?.requiresSerial),
            serialLabel: item.product.serialLabel || catalogProd?.serialLabel || 'IMEI',
            currentStock: catalogProd?.stockQuantity ?? 0,
            currentCost: Number(catalogProd?.costPrice ?? item.unitCost ?? 0),
            maxReceivable: item.remainingQty,
            quantityReceived: item.remainingQty,
            unitCost: Number(item.unitCost),
            sellingPriceUpdate: '',
            capturedSerials: [],
            scanInput: '',
            pasteMode: false,
            pasteInput: '',
            rowError: null,
          };
        });
      setRows(pendingRows);
    } else {
      setSupplierId(suppliers[0]?.id || '');
      setStoreId(activeStoreId || stores[0]?.id || '');
      setRows([]);
    }
  }, [isOpen, initialPurchaseOrder, activeStoreId, stores, suppliers, products]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const allBatchSerialsSet = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      for (const sn of r.capturedSerials) {
        set.add(sn.trim().toLowerCase());
      }
    }
    return set;
  }, [rows]);

  const activeRows = useMemo(() => rows.filter((r) => r.quantityReceived > 0), [rows]);

  const totalReceivedCost = useMemo(
    () => activeRows.reduce((sum, r) => sum + r.quantityReceived * r.unitCost, 0),
    [activeRows],
  );

  const effectivePaid = useMemo(() => {
    if (paymentStatus === 'PAID_CASH' || paymentStatus === 'PAID_BANK') return totalReceivedCost;
    if (paymentStatus === 'PARTIAL') return Math.min(totalReceivedCost, Math.max(0, Number(amountPaid || 0)));
    return 0;
  }, [paymentStatus, totalReceivedCost, amountPaid]);

  const unpaidPayableAdded = Math.max(0, totalReceivedCost - effectivePaid);

  const incompleteSerializedRows = useMemo(
    () =>
      activeRows.filter(
        (r) => r.requiresSerial && r.capturedSerials.length !== r.quantityReceived,
      ),
    [activeRows],
  );

  const filteredCatalog = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = products.filter((p) => !rows.some((r) => r.productId === p.id));
    if (!q) return list.slice(0, 8);
    return list
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [products, productSearch, rows]);

  const addProductRow = (prod: Product) => {
    const newKey = `direct-${prod.id}-${Date.now()}`;
    const isSerial = Boolean(prod.requiresSerial || prod.trackSerials);
    setRows((prev) => [
      ...prev,
      {
        key: newKey,
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        requiresSerial: isSerial,
        serialLabel: prod.serialLabel || 'IMEI',
        currentStock: prod.stockQuantity ?? 0,
        currentCost: Number(prod.costPrice ?? 0),
        quantityReceived: 1,
        unitCost: Number(prod.costPrice ?? 0),
        sellingPriceUpdate: '',
        capturedSerials: [],
        scanInput: '',
        pasteMode: false,
        pasteInput: '',
        rowError: null,
      },
    ]);
    setProductSearch('');
    if (isSerial) {
      setTimeout(() => scanRefs.current[newKey]?.focus(), 50);
    }
  };

  const handleDownloadGrnTemplate = () => {
    const wb = XLSX.utils.book_new();
    const sample1 = products.find((p) => p.requiresSerial || p.trackSerials) || products[0];
    const sample2 = products.find((p) => p.id !== sample1?.id) || products[0];
    const sheetRows = [
      {
        'SKU / Barcode*': sample1?.sku || 'TZN-IP16PM-256',
        'Qty Received*': sample1?.requiresSerial ? 2 : 10,
        'Unit Cost (Rs.)*': Number(sample1?.costPrice || 1000),
        'New Retail Price (Optional)': Number(sample1?.salePrice || 1200),
        'IMEIs / Serials (semicolon separated, Text)': sample1?.requiresSerial
          ? '356712890199101;356712890199102'
          : '',
      },
      ...(sample2 && sample2.id !== sample1?.id
        ? [
            {
              'SKU / Barcode*': sample2.sku,
              'Qty Received*': 15,
              'Unit Cost (Rs.)*': Number(sample2.costPrice || 500),
              'New Retail Price (Optional)': '',
              'IMEIs / Serials (semicolon separated, Text)': '',
            },
          ]
        : []),
    ];
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    for (let r = 1; r <= sheetRows.length; r++) {
      for (const col of ['A', 'E']) {
        const cell = ws[`${col}${r + 1}`];
        if (cell) {
          cell.t = 's';
          cell.z = '@';
        }
      }
    }
    ws['!cols'] = [{ wch: 22 }, { wch: 15 }, { wch: 18 }, { wch: 26 }, { wch: 44 }];
    XLSX.utils.book_append_sheet(wb, ws, 'GRN_Bulk_Receive');
    XLSX.writeFile(wb, 'Dharix_GRN_Bulk_Template.xlsx');
  };

  const handleGrnSpreadsheetUpload = async (file: File) => {
    setFormError(null);
    setImportNotice(null);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array', raw: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      if (!ws) {
        setFormError('No worksheet found in uploaded GRN sheet.');
        return;
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '', raw: false });
      if (rawRows.length === 0) {
        setFormError('GRN file contains no rows.');
        return;
      }

      const normKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
      const readCol = (obj: Record<string, unknown>, candidates: string[]) => {
        for (const [k, v] of Object.entries(obj)) {
          if (candidates.includes(normKey(k))) return String(v ?? '').trim();
        }
        return '';
      };

      const productLookup = new Map<string, Product>();
      for (const p of products) {
        productLookup.set(p.sku.trim().toLowerCase(), p);
        if (p.barcode) productLookup.set(p.barcode.trim().toLowerCase(), p);
        productLookup.set(p.name.trim().toLowerCase(), p);
      }

      const importedRows: GrnDraftRow[] = [];
      const unmatched: string[] = [];

      rawRows.forEach((raw, idx) => {
        const code = readCol(raw, ['skubarcode', 'sku', 'barcode', 'item', 'product', 'itemname']);
        const qtyRaw = readCol(raw, ['qtyreceived', 'qty', 'quantity', 'quantityreceived']);
        const costRaw = readCol(raw, ['unitcostrs', 'unitcost', 'cost', 'costprice']);
        const retailRaw = readCol(raw, ['newretailpriceoptional', 'newretailprice', 'retailprice', 'saleprice']);
        const serialsRaw = readCol(raw, ['imeisserialssemicolonseparatedtext', 'imeis', 'serials', 'capturedserials', 'imei']);

        const prod = productLookup.get(code.toLowerCase());
        if (!prod) {
          if (code) unmatched.push(`Row ${idx + 2}: "${code}"`);
          return;
        }
        const parsedSerials = serialsRaw
          ? serialsRaw
              .split(/[;,\r\n|]+/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
        const isSerial = Boolean(prod.requiresSerial || prod.trackSerials);
        const qty = Math.max(1, Math.floor(Number(qtyRaw.replace(/,/g, '')) || (parsedSerials.length || 1)));
        const unitCost = Math.max(0, Number(costRaw.replace(/,/g, '')) || Number(prod.costPrice ?? 0));

        importedRows.push({
          key: `import-${prod.id}-${Date.now()}-${idx}`,
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          requiresSerial: isSerial,
          serialLabel: prod.serialLabel || 'IMEI',
          currentStock: prod.stockQuantity ?? 0,
          currentCost: Number(prod.costPrice ?? 0),
          quantityReceived: isSerial && parsedSerials.length > 0 ? parsedSerials.length : qty,
          unitCost,
          sellingPriceUpdate: retailRaw ? String(Number(retailRaw.replace(/,/g, '')) || '') : '',
          capturedSerials: parsedSerials,
          scanInput: '',
          pasteMode: false,
          pasteInput: '',
          rowError: null,
        });
      });

      if (importedRows.length === 0) {
        setFormError(
          `No matching catalog products found in ${file.name}. Ensure SKU/Barcode matches your products list.`,
        );
        return;
      }

      setRows((prev) => {
        const existingIds = new Set(prev.map((r) => r.productId));
        return [...prev, ...importedRows.filter((r) => !existingIds.has(r.productId))];
      });
      setImportNotice(
        `Loaded ${importedRows.length} product line(s) from ${file.name}${unmatched.length > 0 ? ` (${unmatched.length} unmatched skipped)` : ''}.`,
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to parse GRN spreadsheet.');
    }
  };

  const updateRow = (key: string, updater: (row: GrnDraftRow) => GrnDraftRow) => {
    setRows((prev) => prev.map((r) => (r.key === key ? updater(r) : r)));
  };

  const handleScanEnter = (rowKey: string) => {
    const target = rows.find((r) => r.key === rowKey);
    if (!target) return;
    const raw = target.scanInput.trim();
    if (!raw) return;

    if (target.capturedSerials.length >= target.quantityReceived) {
      updateRow(rowKey, (r) => ({
        ...r,
        scanInput: '',
        rowError: `All ${r.quantityReceived} ${r.serialLabel}(s) already captured. Increase qty to scan more.`,
      }));
      return;
    }

    if (allBatchSerialsSet.has(raw.toLowerCase())) {
      updateRow(rowKey, (r) => ({
        ...r,
        scanInput: '',
        rowError: `Duplicate ${r.serialLabel} "${raw}" rejected.`,
      }));
      return;
    }

    updateRow(rowKey, (r) => ({
      ...r,
      capturedSerials: [...r.capturedSerials, raw],
      scanInput: '',
      rowError: null,
    }));
    setTimeout(() => scanRefs.current[rowKey]?.focus(), 10);
  };

  const handleBulkPasteImport = (rowKey: string) => {
    const target = rows.find((r) => r.key === rowKey);
    if (!target) return;
    const tokens = target.pasteInput
      .split(/[\n,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length === 0) return;

    const existingLower = new Set(allBatchSerialsSet);
    const added: string[] = [];
    const duplicates: string[] = [];
    const remainingSlots = Math.max(0, target.quantityReceived - target.capturedSerials.length);

    for (const token of tokens) {
      const lower = token.toLowerCase();
      if (existingLower.has(lower)) {
        duplicates.push(token);
        continue;
      }
      if (added.length >= remainingSlots) {
        break;
      }
      existingLower.add(lower);
      added.push(token);
    }

    const overflowCount = Math.max(0, tokens.length - duplicates.length - added.length);
    const notesParts: string[] = [];
    if (duplicates.length > 0) notesParts.push(`${duplicates.length} duplicate(s) skipped`);
    if (overflowCount > 0) notesParts.push(`${overflowCount} ignored (exceeds qty ${target.quantityReceived})`);

    updateRow(rowKey, (r) => ({
      ...r,
      capturedSerials: [...r.capturedSerials, ...added],
      pasteInput: '',
      pasteMode: false,
      rowError: notesParts.length > 0 ? notesParts.join(' · ') : null,
    }));
  };

  const submitMutation = useMutation({
    mutationFn: () =>
      resources.createFullGrn({
        supplierId,
        storeId: storeId || undefined,
        purchaseOrderId: initialPurchaseOrder?.id || undefined,
        supplierInvoiceRef: supplierInvoiceRef.trim() || undefined,
        paymentStatus,
        amountPaid: paymentStatus === 'PARTIAL' ? Number(amountPaid || 0) : undefined,
        notes: notes.trim() || undefined,
        items: activeRows.map((r) => ({
          poItemId: r.poItemId,
          productId: r.productId,
          quantityReceived: r.quantityReceived,
          unitCost: r.unitCost,
          sellingPriceUpdate:
            r.sellingPriceUpdate.trim() !== '' && Number(r.sellingPriceUpdate) > 0
              ? Number(r.sellingPriceUpdate)
              : undefined,
          capturedSerials: r.requiresSerial ? r.capturedSerials : undefined,
        })),
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-stats'] });
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['grns'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });

      const shouldPrint = printAfterSubmitRef.current;
      printAfterSubmitRef.current = false;

      if (shouldPrint && onGrnCompletedAndPrint) {
        const queueItems: LabelQueueItem[] = activeRows.map((r) => {
          const catalogProd = products.find((p) => p.id === r.productId);
          const resolvedPrice =
            r.sellingPriceUpdate.trim() !== '' && Number(r.sellingPriceUpdate) > 0
              ? Number(r.sellingPriceUpdate)
              : Number(catalogProd?.salePrice ?? r.unitCost);
          return {
            key: `grn-${created.id}-${r.productId}`,
            productId: r.productId,
            name: r.productName,
            sku: r.sku,
            barcode: catalogProd?.barcode ?? null,
            salePrice: resolvedPrice,
            unit: catalogProd?.unit ?? 'pcs',
            taxRate: Number(catalogProd?.taxRate ?? 0),
            requiresSerial: r.requiresSerial,
            serialLabel: r.serialLabel,
            capturedSerials: r.requiresSerial ? r.capturedSerials : [],
            mode: r.requiresSerial && r.capturedSerials.length > 0 ? 'SERIAL' : 'SKU',
            copies: r.quantityReceived,
          };
        });
        onClose();
        onGrnCompletedAndPrint(queueItems, created.grnNumber);
        return;
      }

      onClose();
    },
    onError: (err: { response?: { data?: { message?: string | string[] } } }) => {
      const msg = err?.response?.data?.message;
      setFormError(Array.isArray(msg) ? msg.join(', ') : msg || 'Failed to finalize GRN stock intake.');
    },
  });

  if (!isOpen) return null;

  const canSubmit =
    Boolean(supplierId) &&
    activeRows.length > 0 &&
    incompleteSerializedRows.length === 0 &&
    !submitMutation.isPending;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 bg-muted/30 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">
                {initialPurchaseOrder
                  ? `Receive Stock (GRN) against ${initialPurchaseOrder.poNumber}`
                  : 'Quick Stock Intake (Direct GRN)'}
              </h3>
              <p className="text-[13px] text-muted-foreground mt-0.5">
                Supports partial deliveries, Weighted Average Cost recalculation, and high-speed bulk IMEI/Serial scanning
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close GRN modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {formError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs font-semibold text-destructive flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Top Meta Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">
                Supplier *
              </label>
              <select
                value={supplierId}
                disabled={Boolean(initialPurchaseOrder)}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold disabled:opacity-70"
              >
                <option value="">Select supplier...</option>
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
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
                Supplier Invoice / DC Ref
              </label>
              <input
                type="text"
                value={supplierInvoiceRef}
                onChange={(e) => setSupplierInvoiceRef(e.target.value)}
                placeholder="e.g. AFMD-INV-9021"
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
              />
            </div>
          </div>

          {/* Direct Walk-in Product Picker + Bulk Excel/CSV GRN Upload */}
          {!initialPurchaseOrder && (
            <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-[13px] font-bold text-muted-foreground uppercase">
                  Add Products (One by One or Bulk Excel/CSV)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleDownloadGrnTemplate}
                    data-testid="grn-download-template-btn"
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-bold text-foreground hover:bg-muted transition-colors"
                  >
                    <Download className="h-3 w-3" />
                    <span>GRN Template (.xlsx)</span>
                  </button>
                  <input
                    ref={grnFileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleGrnSpreadsheetUpload(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => grnFileInputRef.current?.click()}
                    data-testid="grn-bulk-upload-btn"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/40 bg-emerald-600/10 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-600/20 transition-colors"
                  >
                    <Upload className="h-3 w-3" />
                    <span>Bulk Upload (.xlsx / .csv)</span>
                  </button>
                </div>
              </div>
              {importNotice && (
                <div className="rounded-lg border border-emerald-300 bg-[#ECFDF5] px-2.5 py-1.5 text-xs font-semibold text-[#059669] flex items-center gap-1.5">
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                  <span>{importNotice}</span>
                </div>
              )}
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search product name, SKU, or scan barcode to add one by one..."
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
              />
              {filteredCatalog.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {filteredCatalog.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addProductRow(prod)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[13px] font-semibold text-foreground hover:border-primary hover:bg-primary/5 transition-colors"
                    >
                      <Plus className="h-3 w-3 text-primary" />
                      <span>{prod.name}</span>
                      {(prod.requiresSerial || prod.trackSerials) && (
                        <span className="rounded bg-blue-500/10 px-1 text-xs font-bold text-blue-600 dark:text-blue-400">
                          {prod.serialLabel || 'IMEI'}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Received Items + Inline Bulk IMEI Panels */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                Line Items Received ({activeRows.length})
              </h4>
              {initialPurchaseOrder && (
                <span className="text-[13px] text-muted-foreground">
                  Reduce Qty to record a Partial Delivery — remaining units stay open on PO
                </span>
              )}
            </div>

            {rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                Select products above to start receiving stock into inventory.
              </div>
            ) : (
              rows.map((row) => {
                const newWac =
                  row.currentStock + row.quantityReceived > 0
                    ? (row.currentStock * row.currentCost + row.quantityReceived * row.unitCost) /
                      (row.currentStock + row.quantityReceived)
                    : row.unitCost;
                const serialsComplete = !row.requiresSerial || row.capturedSerials.length === row.quantityReceived;

                return (
                  <div
                    key={row.key}
                    className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                      row.requiresSerial && row.quantityReceived > 0 && !serialsComplete
                        ? 'border-amber-500/50 bg-amber-500/5'
                        : 'border-border bg-card'
                    }`}
                  >
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="flex-1 min-w-[200px]">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-foreground">{row.productName}</span>
                          {row.requiresSerial && (
                            <span className="inline-flex items-center gap-1 rounded bg-blue-500/10 px-1.5 py-0.5 text-xs font-bold text-blue-600 dark:text-blue-400">
                              <Barcode className="h-3 w-3" />
                              {row.serialLabel} Required
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-muted-foreground mt-0.5">
                          {row.sku} · Stock: {row.currentStock} · Prev Cost: Rs. {row.currentCost.toLocaleString()} →{' '}
                          <strong className="text-foreground">New WAC: Rs. {Math.round(newWac).toLocaleString()}</strong>
                        </p>
                      </div>

                      <div className="w-24">
                        <label className="mb-1 block text-xs font-bold text-muted-foreground">
                          Qty{row.maxReceivable !== undefined ? ` (/${row.maxReceivable})` : ''}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={row.maxReceivable}
                          value={row.quantityReceived}
                          onWheel={(e) => (e.target as HTMLInputElement).blur()}
                          onChange={(e) => {
                            const nextQty = Math.max(
                              0,
                              Math.min(row.maxReceivable ?? 9999, Math.floor(Number(e.target.value) || 0)),
                            );
                            updateRow(row.key, (r) => ({
                              ...r,
                              quantityReceived: nextQty,
                              capturedSerials: r.capturedSerials.slice(0, nextQty),
                              rowError: null,
                            }));
                          }}
                          className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-bold"
                        />
                      </div>

                      <div className="w-28">
                        <label className="mb-1 block text-xs font-bold text-muted-foreground">Unit Cost (Rs.)</label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.unitCost}
                          onWheel={(e) => (e.target as HTMLInputElement).blur()}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            updateRow(row.key, (r) => ({ ...r, unitCost: val }));
                          }}
                          className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono"
                        />
                      </div>

                      <div className="w-32">
                        <label className="mb-1 block text-xs font-bold text-muted-foreground">
                          New Retail Price
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.sellingPriceUpdate}
                          onWheel={(e) => (e.target as HTMLInputElement).blur()}
                          onChange={(e) => updateRow(row.key, (r) => ({ ...r, sellingPriceUpdate: e.target.value }))}
                          placeholder="Keep current"
                          className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono"
                        />
                      </div>

                      <div className="w-24 text-right">
                        <p className="text-xs text-muted-foreground font-semibold">Line Total</p>
                        <p className="text-xs font-black font-mono text-foreground">
                          Rs. {(row.quantityReceived * row.unitCost).toLocaleString()}
                        </p>
                      </div>

                      {!initialPurchaseOrder && (
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                          className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          title="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Inline Bulk IMEI / Serial Scanner Panel */}
                    {row.requiresSerial && row.quantityReceived > 0 && (
                      <div className="rounded-xl border border-border/80 bg-background/90 p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-black text-foreground">
                              Bulk Scan / Paste {row.serialLabel}s
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-black ${
                                serialsComplete
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {serialsComplete && <CheckCircle2 className="h-3 w-3" />}
                              Captured: {row.capturedSerials.length} / {row.quantityReceived}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => updateRow(row.key, (r) => ({ ...r, pasteMode: !r.pasteMode }))}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-xs font-bold text-primary hover:bg-muted"
                          >
                            <ClipboardList className="h-3 w-3" />
                            <span>{row.pasteMode ? 'Switch to Barcode Gun' : 'Bulk Paste Manifest'}</span>
                          </button>
                        </div>

                        {!row.pasteMode ? (
                          <div className="flex items-center gap-2">
                            <input
                              ref={(el) => {
                                scanRefs.current[row.key] = el;
                              }}
                              type="text"
                              value={row.scanInput}
                              disabled={serialsComplete}
                              onChange={(e) =>
                                updateRow(row.key, (r) => ({ ...r, scanInput: e.target.value, rowError: null }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleScanEnter(row.key);
                                }
                              }}
                              placeholder={
                                serialsComplete
                                  ? `All ${row.quantityReceived} ${row.serialLabel}(s) captured`
                                  : `Scan barcode or type ${row.serialLabel} and press Enter...`
                              }
                              className="flex-1 h-8 rounded-lg border border-border bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                            />
                            <button
                              type="button"
                              disabled={serialsComplete || !row.scanInput.trim()}
                              onClick={() => handleScanEnter(row.key)}
                              className="h-8 rounded-lg bg-primary px-3 text-[13px] font-bold text-primary-foreground disabled:opacity-40"
                            >
                              Add
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <textarea
                              rows={3}
                              value={row.pasteInput}
                              onChange={(e) => updateRow(row.key, (r) => ({ ...r, pasteInput: e.target.value }))}
                              placeholder={`Paste ${row.serialLabel} list from supplier manifest (one per line or comma-separated)...`}
                              className="w-full rounded-lg border border-border bg-card p-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/30"
                            />
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => handleBulkPasteImport(row.key)}
                                className="rounded-lg bg-primary px-3 py-1 text-[13px] font-bold text-primary-foreground"
                              >
                                Import {row.serialLabel} List
                              </button>
                            </div>
                          </div>
                        )}

                        {row.rowError && (
                          <p className="text-[13px] font-semibold text-destructive">{row.rowError}</p>
                        )}

                        {row.capturedSerials.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1 max-h-28 overflow-y-auto">
                            {row.capturedSerials.map((sn, idx) => (
                              <span
                                key={`${sn}-${idx}`}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[13px] font-mono font-semibold text-foreground"
                              >
                                <span>{sn}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRow(row.key, (r) => ({
                                      ...r,
                                      capturedSerials: r.capturedSerials.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  className="text-muted-foreground hover:text-destructive"
                                  aria-label={`Remove ${sn}`}
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Payment Settlement & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-border bg-muted/20 p-4">
            <div>
              <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">
                Payment Settlement
              </label>
              <select
                value={paymentStatus}
                onChange={(e) =>
                  setPaymentStatus(
                    e.target.value as 'CREDIT_PAYABLE' | 'PAID_CASH' | 'PAID_BANK' | 'PARTIAL',
                  )
                }
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
              >
                <option value="CREDIT_PAYABLE">Credit / Add to Supplier Payable</option>
                <option value="PARTIAL">Partial Payment + Credit Balance</option>
                <option value="PAID_CASH">Paid in Full (Cash)</option>
                <option value="PAID_BANK">Paid in Full (Bank / Raast)</option>
              </select>
            </div>

            {paymentStatus === 'PARTIAL' ? (
              <div>
                <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">
                  Amount Paid Now (Rs.)
                </label>
                <input
                  type="number"
                  min={0}
                  max={totalReceivedCost}
                  step="0.01"
                  value={amountPaid}
                  onWheel={(e) => (e.target as HTMLInputElement).blur()}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  placeholder="0"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold text-emerald-600 dark:text-emerald-400"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-[13px] font-bold text-muted-foreground uppercase">
                  Notes / Gate Pass
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional delivery remarks..."
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>
            )}

            <div className="rounded-xl border border-border bg-card px-3.5 py-2 flex flex-col justify-center">
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-muted-foreground">Total GRN Cost</span>
                <span className="font-mono font-black text-foreground">
                  Rs. {totalReceivedCost.toLocaleString()}
                </span>
              </div>
              <div className="flex items-center justify-between text-[13px] mt-0.5">
                <span className="text-muted-foreground">Added to Payable</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  Rs. {unpaidPayableAdded.toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-muted/20 shrink-0">
          <div className="text-xs">
            {incompleteSerializedRows.length > 0 ? (
              <span className="font-bold text-amber-600 dark:text-amber-400">
                Scan/paste all required IMEIs for {incompleteSerializedRows.length} item(s) before finalizing GRN
              </span>
            ) : (
              <span className="text-muted-foreground">
                Stock, Weighted Average Cost &amp; Supplier Ledger update atomically
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => {
                printAfterSubmitRef.current = false;
                submitMutation.mutate();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-4 py-2 text-xs font-bold text-primary hover:bg-primary/20 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <PackagePlus className="h-4 w-4" />
              <span>{submitMutation.isPending ? 'Finalizing...' : 'Finalize GRN'}</span>
            </button>
            {onGrnCompletedAndPrint && (
              <button
                type="button"
                disabled={!canSubmit}
                onClick={() => {
                  printAfterSubmitRef.current = true;
                  submitMutation.mutate();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Printer className="h-4 w-4" />
                <span>Finalize &amp; Print Batch Labels</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
