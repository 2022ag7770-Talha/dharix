'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  Package,
  Plus,
  Trash2,
  Search,
  Users,
  Phone,
  Mail,
  Boxes,
  ArrowUpRight,
  ArrowDownRight,
  Barcode,
  BookOpen,
  Cpu,
  CreditCard,
  DollarSign,
  FileSpreadsheet,
  Gift,
  MessageCircle,
  PackagePlus,
  Printer,
  Truck,
  Wand2
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { GiftCardsTab } from '@/components/customers/gift-cards-tab';
import { KhataCollectModal } from '@/components/customers/khata-collect-modal';
import { KhataLedgerDrawer } from '@/components/customers/khata-ledger-drawer';
import { LoyaltyPromosTab } from '@/components/customers/loyalty-promos-tab';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { BulkStockAdjustModal } from '@/components/inventory/bulk-stock-adjust-modal';
import { SerialInspectorModal } from '@/components/inventory/serial-inspector-modal';
import { StockTransfersTab } from '@/components/inventory/stock-transfers-tab';
import { LabelPrintModal, type LabelQueueItem } from '@/components/labels/label-print-modal';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { SectionHeader } from '@/components/layout/section-header';
import { ClearSampleDataButton } from '@/components/products/clear-sample-data-button';
import { ExcelImportModal } from '@/components/products/excel-import-modal';
import { StatusBadge } from '@/components/status-badge';
import { GrnReceiveModal } from '@/components/suppliers/grn-receive-modal';
import { useAuth } from '@/contexts/auth-context';
import { api } from '@/lib/api';
import { generateEan13Barcode, generateRetailSku } from '@/lib/barcode';
import type { LabelFormatId } from '@/lib/label-settings';
import { resources, type Customer, type Product } from '@/lib/resources';
import { cn } from '@/lib/utils';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

// ==========================================
// PRODUCTS OPERATIONAL PAGE
// ==========================================

function CreateProductForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [barcode, setBarcode] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [taxRate, setTaxRate] = useState('0');
  const [initialStock, setInitialStock] = useState('0');
  const [stockAlertLevel, setStockAlertLevel] = useState('5');
  const [unit, setUnit] = useState('pcs');
  const [requiresSerial, setRequiresSerial] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isGeneratingBarcode, setIsGeneratingBarcode] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Inline quick-create states for Department / Collection / Subcategory
  const [inlineCreateType, setInlineCreateType] = useState<'DEPT' | 'COL' | 'SUB' | null>(null);
  const [inlineCreateName, setInlineCreateName] = useState('');

  const handleAutoGenerateBarcode = async () => {
    setIsGeneratingBarcode(true);
    try {
      const res = await resources.generateUniqueBarcode('EAN13');
      setBarcode(res.barcode);
    } catch {
      setBarcode(generateEan13Barcode());
    } finally {
      setIsGeneratingBarcode(false);
    }
  };

  const hierarchyQuery = useQuery({
    queryKey: ['catalog-hierarchy'],
    queryFn: resources.catalogHierarchy,
    enabled: isOpen,
  });

  const taxRulesQuery = useQuery({
    queryKey: ['product-form-tax-rules'],
    queryFn: resources.taxRules,
    enabled: isOpen,
  });

  const departments = hierarchyQuery.data?.departments ?? [];
  const selectedDepartment = departments.find((d) => d.id === departmentId) ?? null;
  const collections = selectedDepartment?.collections ?? [];
  const selectedCollection = collections.find((c) => c.id === collectionId) ?? null;
  const subcategories = selectedCollection?.subcategories ?? [];

  const inlineCreateMutation = useMutation({
    mutationFn: async () => {
      const trimmed = inlineCreateName.trim();
      if (!trimmed) throw new Error('Enter a name');
      if (inlineCreateType === 'DEPT') {
        return { type: 'DEPT' as const, record: await resources.createDepartment({ name: trimmed }) };
      }
      if (inlineCreateType === 'COL') {
        if (!departmentId) throw new Error('Select a Department first');
        return { type: 'COL' as const, record: await resources.createCollection({ departmentId, name: trimmed }) };
      }
      if (!departmentId) throw new Error('Select a Department first');
      return {
        type: 'SUB' as const,
        record: await resources.createSubcategory({
          departmentId,
          collectionId: collectionId || undefined,
          name: trimmed,
        }),
      };
    },
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['catalog-hierarchy'] });
      if (res.type === 'DEPT') {
        setDepartmentId(res.record.id);
        setCollectionId('');
        setSubcategoryId('');
      } else if (res.type === 'COL') {
        setCollectionId(res.record.id);
        setSubcategoryId('');
      } else {
        setSubcategoryId(res.record.id);
      }
      setInlineCreateName('');
      setInlineCreateType(null);
      setFieldErrors((prev) => ({ ...prev, departmentId: '', collectionId: '' }));
    },
  });

  const mutation = useMutation({
    mutationFn: async () =>
      api.post('/products', {
        name: name.trim(),
        departmentId,
        collectionId,
        subcategoryId: subcategoryId || undefined,
        sku: sku.trim() || undefined,
        barcode: barcode.trim() || undefined,
        costPrice: Number(costPrice || 0),
        salePrice: Number(price),
        taxRate: Number(taxRate || 0),
        initialStock: Number(initialStock || 0),
        stockAlertLevel: Number(stockAlertLevel || 0),
        unit: unit || 'pcs',
        requiresSerial,
        trackSerials: requiresSerial,
      }),
    onSuccess: () => {
      setName('');
      setSku('');
      setPrice('');
      setCostPrice('');
      setBarcode('');
      setDepartmentId('');
      setCollectionId('');
      setSubcategoryId('');
      setTaxRate('0');
      setInitialStock('0');
      setStockAlertLevel('5');
      setUnit('pcs');
      setRequiresSerial(false);
      setFieldErrors({});
      setIsOpen(false);
      onDone();
    },
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Item Name is required';
    if (!departmentId) errs.departmentId = 'Department is required';
    if (!collectionId) errs.collectionId = 'Collection is required';
    const numericPrice = Number(price);
    if (!price || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      errs.price = 'Retail Price must be greater than Rs. 0';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    mutation.mutate();
  };

  return (
    <div className="mb-6 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Package className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-bold text-foreground text-sm">Add New Item Definition</h3>
            <p className="text-xs text-muted-foreground">
              Compulsory fields (<span className="text-rose-600 font-bold">*</span>): Item Name, Department, Collection, and Retail Price (Rs.)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isOpen && (
            <button
              type="button"
              disabled={isGeneratingBarcode}
              onClick={async () => {
                if (!sku.trim()) setSku(generateRetailSku(name));
                await handleAutoGenerateBarcode();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition-all disabled:opacity-50"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>{isGeneratingBarcode ? 'Generating...' : 'Auto-Generate Barcode'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{isOpen ? 'Close Form' : 'New Product'}</span>
          </button>
        </div>
      </div>

      {isOpen && (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="mt-4 pt-4 border-t border-border space-y-4"
        >
          {/* Inline Quick-Create Drawer for Department / Collection / Subcategory */}
          {inlineCreateType && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-primary">
                Quick Add {inlineCreateType === 'DEPT' ? 'Department' : inlineCreateType === 'COL' ? `Collection under ${selectedDepartment?.name || ''}` : `Subcategory under ${selectedCollection?.name || ''}`}:
              </span>
              <input
                value={inlineCreateName}
                onChange={(e) => setInlineCreateName(e.target.value)}
                placeholder={inlineCreateType === 'DEPT' ? 'e.g. iPhones' : inlineCreateType === 'COL' ? 'e.g. 17 Series' : 'e.g. Pro Max'}
                className="h-8 flex-1 min-w-[180px] rounded-lg border border-border bg-background px-2.5 text-xs"
              />
              <button
                type="button"
                disabled={inlineCreateMutation.isPending || !inlineCreateName.trim()}
                onClick={() => inlineCreateMutation.mutate()}
                className="h-8 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"
              >
                {inlineCreateMutation.isPending ? 'Adding...' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setInlineCreateType(null);
                  setInlineCreateName('');
                }}
                className="h-8 rounded-lg border border-border px-2.5 text-xs text-muted-foreground hover:bg-muted"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Row 1: Compulsory 4 Fields */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-start">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="mb-1 block text-xs font-bold text-foreground">
                Item Name <span className="text-rose-600">*</span>
              </label>
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: '' }));
                }}
                placeholder="e.g. iPhone 17 Pro Max 256GB"
                className={`w-full h-9 rounded-xl border bg-background px-3 text-xs focus:ring-2 focus:ring-primary/20 ${
                  fieldErrors.name ? 'border-rose-500' : 'border-border focus:border-primary'
                }`}
              />
              {fieldErrors.name && <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.name}</p>}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-bold text-foreground">
                  Department <span className="text-rose-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setInlineCreateType('DEPT');
                    setInlineCreateName('');
                  }}
                  className="text-xs font-bold text-primary hover:underline"
                >
                  + New
                </button>
              </div>
              <select
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setCollectionId('');
                  setSubcategoryId('');
                  if (fieldErrors.departmentId) setFieldErrors((p) => ({ ...p, departmentId: '' }));
                }}
                className={`w-full h-9 rounded-xl border bg-background px-3 text-xs focus:ring-2 focus:ring-primary/20 ${
                  fieldErrors.departmentId ? 'border-rose-500' : 'border-border focus:border-primary'
                }`}
              >
                <option value="">Select Department...</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
              {fieldErrors.departmentId && (
                <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.departmentId}</p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-bold text-foreground">
                  Collection / Series <span className="text-rose-600">*</span>
                </label>
                <button
                  type="button"
                  disabled={!departmentId}
                  onClick={() => {
                    setInlineCreateType('COL');
                    setInlineCreateName('');
                  }}
                  className="text-xs font-bold text-primary hover:underline disabled:opacity-40"
                >
                  + New
                </button>
              </div>
              <select
                value={collectionId}
                disabled={!departmentId}
                onChange={(e) => {
                  setCollectionId(e.target.value);
                  setSubcategoryId('');
                  if (fieldErrors.collectionId) setFieldErrors((p) => ({ ...p, collectionId: '' }));
                }}
                className={`w-full h-9 rounded-xl border bg-background px-3 text-xs focus:ring-2 focus:ring-primary/20 disabled:opacity-60 ${
                  fieldErrors.collectionId ? 'border-rose-500' : 'border-border focus:border-primary'
                }`}
              >
                <option value="">{departmentId ? 'Select Collection...' : 'Pick Department first'}</option>
                {collections.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.name}
                  </option>
                ))}
              </select>
              {fieldErrors.collectionId && (
                <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.collectionId}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-foreground">
                Retail Price (Rs.) <span className="text-rose-600">*</span>
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={price}
                onChange={(e) => {
                  setPrice(e.target.value);
                  if (fieldErrors.price) setFieldErrors((p) => ({ ...p, price: '' }));
                }}
                placeholder="Rs. 0.00"
                className={`w-full h-9 rounded-xl border bg-background px-3 text-xs font-mono font-bold focus:ring-2 focus:ring-primary/20 ${
                  fieldErrors.price ? 'border-rose-500' : 'border-border focus:border-primary'
                }`}
              />
              {fieldErrors.price && <p className="mt-1 text-xs font-semibold text-rose-600">{fieldErrors.price}</p>}
            </div>
          </div>

          {/* Row 2: Optional Fields */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-muted-foreground">Subcategory (Optional)</label>
                <button
                  type="button"
                  disabled={!departmentId}
                  onClick={() => {
                    setInlineCreateType('SUB');
                    setInlineCreateName('');
                  }}
                  className="text-xs font-bold text-primary hover:underline disabled:opacity-40"
                >
                  + New
                </button>
              </div>
              <select
                value={subcategoryId}
                disabled={!collectionId}
                onChange={(e) => setSubcategoryId(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs disabled:opacity-60"
              >
                <option value="">None / Optional</option>
                {subcategories.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-muted-foreground">SKU (Auto if blank)</label>
                <button
                  type="button"
                  onClick={() => setSku(generateRetailSku(name))}
                  className="text-xs font-bold text-primary hover:underline"
                >
                  Auto SKU
                </button>
              </div>
              <input
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Auto-generated if blank"
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-muted-foreground">Barcode (Auto if blank)</label>
                <button
                  type="button"
                  disabled={isGeneratingBarcode}
                  onClick={handleAutoGenerateBarcode}
                  className="text-xs font-bold text-primary hover:underline disabled:opacity-50"
                >
                  Generate
                </button>
              </div>
              <input
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="896..."
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">Cost Price (Rs.)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="0.00"
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-muted-foreground">Tax / GST Slab</label>
              <select
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
              >
                {(taxRulesQuery.data ?? []).length > 0 ? (
                  (taxRulesQuery.data ?? []).map((rule) => (
                    <option key={rule.id} value={String(rule.rate)}>
                      {rule.name} ({Number(rule.rate)}%)
                    </option>
                  ))
                ) : (
                  <>
                    <option value="0">0% (Exempt)</option>
                    <option value="5">5% GST</option>
                    <option value="15">15% GST</option>
                    <option value="18">18% Standard GST</option>
                  </>
                )}
              </select>
            </div>
          </div>

          {/* Row 3: Stock, Alert, Unit, Serial Toggle & Save */}
          <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-24">
                <label className="mb-1 block text-[13px] font-semibold text-muted-foreground">Initial Stock</label>
                <input
                  type="number"
                  min="0"
                  value={initialStock}
                  onChange={(e) => setInitialStock(e.target.value)}
                  className="w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-mono"
                />
              </div>
              <div className="w-24">
                <label className="mb-1 block text-[13px] font-semibold text-muted-foreground">Low Alert</label>
                <input
                  type="number"
                  min="0"
                  value={stockAlertLevel}
                  onChange={(e) => setStockAlertLevel(e.target.value)}
                  className="w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-mono"
                />
              </div>
              <div className="w-24">
                <label className="mb-1 block text-[13px] font-semibold text-muted-foreground">Unit</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full h-9 rounded-xl border border-border bg-background px-2 text-xs"
                >
                  <option value="pcs">pcs</option>
                  <option value="pack">pack</option>
                  <option value="kg">kg</option>
                  <option value="litre">litre</option>
                  <option value="box">box</option>
                </select>
              </div>
              <label className="inline-flex h-9 items-center gap-2 text-xs font-semibold text-foreground cursor-pointer px-1">
                <input
                  type="checkbox"
                  checked={requiresSerial}
                  onChange={(e) => setRequiresSerial(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                <span>Requires IMEI / Serial Number</span>
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-muted-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                disabled={mutation.isPending}
                className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-60"
              >
                {mutation.isPending ? 'Saving...' : 'Save Item'}
              </button>
            </div>
          </div>

          {mutation.isError ? (
            <p className="text-xs font-semibold text-destructive">
              {(mutation.error as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
                ? Array.isArray((mutation.error as { response?: { data?: { message?: string | string[] } } }).response?.data?.message)
                  ? ((mutation.error as { response?: { data?: { message?: string[] } } }).response?.data?.message ?? []).join(', ')
                  : String((mutation.error as { response?: { data?: { message?: string } } }).response?.data?.message)
                : 'Could not save this product.'}
            </p>
          ) : null}
        </form>
      )}
    </div>
  );
}

function productToLabelQueueItem(product: Product, copies = 1): LabelQueueItem {
  return {
    key: `prod-${product.id}-${Date.now()}`,
    productId: product.id,
    name: product.name,
    sku: product.sku,
    barcode: product.barcode,
    salePrice: Number(product.salePrice),
    unit: product.unit,
    taxRate: Number(product.taxRate ?? 0),
    requiresSerial: Boolean(product.requiresSerial || product.trackSerials),
    serialLabel: product.serialLabel || 'IMEI',
    capturedSerials: (product.serials ?? [])
      .filter((s) => s.status === 'IN_STOCK' || s.status === 'RETURNED')
      .map((s) => s.serialNumber),
    mode: 'SKU',
    copies: Math.max(1, copies),
  };
}

export function ProductsOperationalPage() {
  const { user } = useAuth();
  const isSalesperson = user?.storeRole === 'SALESPERSON';
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [excelImportOpen, setExcelImportOpen] = useState(false);
  const [labelQueue, setLabelQueue] = useState<LabelQueueItem[] | null>(null);
  const [labelFormatOverride, setLabelFormatOverride] = useState<LabelFormatId | undefined>(undefined);
  const query = useQuery({ queryKey: ['products', page, search, user?.activeStoreId], queryFn: () => resources.products(search || undefined, page) });

  if (query.isLoading) return <PageContainer><LoadingState label="Loading product catalog..." /></PageContainer>;
  if (query.isError) return <PageContainer><ErrorState description="Products could not be loaded. Please ensure you are logged in." /></PageContainer>;

  const products = query.data?.items ?? [];

  return (
    <PageContainer>
      <PageHeader
        title="Item Definition (Products & Catalog)"
        description="3-level catalog hierarchy (Department › Collection › Subcategory), Excel bulk import, barcodes, and IMEI tracking."
        eyebrow="Item Definition"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!isSalesperson && (
              <button
                type="button"
                onClick={() => setExcelImportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/40 bg-emerald-600/10 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-600/20 transition-all"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>Import Excel / CSV</span>
              </button>
            )}
            {!isSalesperson && (
              <ClearSampleDataButton
                variant="compact"
                onCleared={() => queryClient.invalidateQueries({ queryKey: ['products'] })}
              />
            )}
            {products.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setLabelFormatOverride(undefined);
                  setLabelQueue([productToLabelQueueItem(products[0], 4)]);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-all"
              >
                <Barcode className="h-4 w-4" />
                <span>Print Barcode Labels</span>
              </button>
            )}
          </div>
        }
      />

      <div className="mt-6">
        {!isSalesperson && (
          <CreateProductForm onDone={() => queryClient.invalidateQueries({ queryKey: ['products'] })} />
        )}

        {/* Filter bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[260px] flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search products by name, barcode, or SKU..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-border bg-background text-xs focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>
          <div className="text-xs text-muted-foreground">
            Total products: <span className="font-bold text-foreground">{query.data?.total ?? products.length}</span>
          </div>
        </div>

        {/* Products Table */}
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
          {products.length ? (
            <table className="min-w-full text-left text-sm">
              <thead className="bg-muted/50 text-muted-foreground uppercase tracking-wider text-xs font-bold border-b border-border">
                <tr>
                  <th className="px-5 py-3.5">Product Name</th>
                  <th className="px-5 py-3.5">SKU &amp; Barcode</th>
                  <th className="px-5 py-3.5">Department › Collection</th>
                  {!isSalesperson && <th className="px-5 py-3.5">Cost Price</th>}
                  <th className="px-5 py-3.5">Sale Price</th>
                  <th className="px-5 py-3.5">Stock</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {products.map((product) => (
                  <tr key={product.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-5 py-3.5 font-bold text-foreground">
                      <div className="flex flex-col">
                        <Link href={`/products/${product.id}`} className="hover:text-primary transition-colors">
                          {product.name}
                        </Link>
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {product.trackSerials && (
                            <span className="px-1.5 py-0.2 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-bold">
                              IMEI/Serial ({product.serials?.length ?? 0})
                            </span>
                          )}
                          {(product.variants?.length ?? 0) > 0 && (
                            <span className="px-1.5 py-0.2 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-bold">
                              {product.variants?.length} Variants
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-muted-foreground">
                      <div>{product.sku}</div>
                      {product.barcode && <div className="text-xs text-primary">{product.barcode}</div>}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {product.department ? (
                        <div className="flex flex-wrap items-center gap-1 text-[13px]">
                          <span className="font-bold text-foreground">{product.department.name}</span>
                          {product.collection && (
                            <>
                              <span>›</span>
                              <span className="text-primary font-semibold">{product.collection.name}</span>
                            </>
                          )}
                          {product.subcategory && (
                            <>
                              <span>›</span>
                              <span>{product.subcategory.name}</span>
                            </>
                          )}
                        </div>
                      ) : (
                        <span>{product.category?.name ?? 'General'}</span>
                      )}
                    </td>
                    {!isSalesperson && (
                      <td className="px-5 py-3.5 text-muted-foreground">
                        Rs. {Number(product.costPrice ?? 0).toLocaleString()}
                      </td>
                    )}
                    <td className="px-5 py-3.5 font-bold text-foreground">
                      Rs. {Number(product.salePrice).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 font-mono font-semibold text-foreground">
                      {product.stockQuantity} {product.unit}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={product.stockQuantity > product.stockAlertLevel ? 'success' : 'destructive'}>
                        {product.stockQuantity > product.stockAlertLevel ? 'In Stock' : 'Low Stock'}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setLabelFormatOverride('shelf-80x35');
                            setLabelQueue([productToLabelQueueItem(product, 1)]);
                          }}
                          className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline"
                          title="Print Shelf Price Tag or Barcode Sticker"
                        >
                          <Printer className="h-3 w-3" />
                          <span>Print Price Tag</span>
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Archive "${product.name}"?`)) {
                              api.delete(`/products/${product.id}`).then(() =>
                                queryClient.invalidateQueries({ queryKey: ['products'] })
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[13px] font-semibold text-destructive hover:underline"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Archive</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="px-4 py-12 text-center">
              <EmptyState
                title="No products found"
                description="Click 'New Product' above to add your first item to the catalog."
              />
            </div>
          )}
        </div>

        <Pager
          page={query.data?.page ?? 1}
          totalPages={query.data?.totalPages ?? 1}
          onChange={setPage}
        />
      </div>

      {excelImportOpen && (
        <ExcelImportModal
          existingProducts={products}
          onClose={() => setExcelImportOpen(false)}
          onImported={() => {
            queryClient.invalidateQueries({ queryKey: ['products'] });
            queryClient.invalidateQueries({ queryKey: ['catalog-hierarchy'] });
          }}
        />
      )}

      <LabelPrintModal
        isOpen={Boolean(labelQueue)}
        onClose={() => setLabelQueue(null)}
        initialItems={labelQueue ?? []}
        initialFormat={labelFormatOverride}
        catalogProducts={products}
        storeName={user?.activeStore?.name ?? user?.activeBusinessName ?? 'DHARIX RETAIL'}
        scopeId={user?.activeStore?.id ?? user?.activeBusinessId}
      />
    </PageContainer>
  );
}

// ==========================================
// CUSTOMERS OPERATIONAL PAGE
// ==========================================

function CreateCustomerForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  const mutation = useMutation({
    mutationFn: async () =>
      api.post('/customers', {
        name,
        phone: phone || undefined,
        email: email || undefined,
      }),
    onSuccess: () => {
      setName('');
      setPhone('');
      setEmail('');
      setIsOpen(false);
      onDone();
    },
  });

  return (
    <div className="mb-6 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-bold text-foreground text-sm">Add Customer Account</h3>
            <p className="text-xs text-muted-foreground">Track purchases, customer credit ledger (khata), and balances</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{isOpen ? 'Close Form' : 'New Customer'}</span>
        </button>
      </div>

      {isOpen && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate();
          }}
          className="mt-4 pt-4 border-t border-border grid gap-3 sm:grid-cols-3 items-end"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Full Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Tariq Mehmood"
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Phone Number</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0300-1234567"
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">Email (Optional)</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tariq@gmail.com"
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-medium text-muted-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              disabled={mutation.isPending}
              className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-60"
            >
              {mutation.isPending ? 'Saving...' : 'Save Customer'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function CustomersOperationalPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeCustomersTab, setActiveCustomersTab] = useState<'khata' | 'loyalty' | 'gift-cards'>('khata');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'debtors' | 'over_limit'>('all');
  const [ledgerCustomer, setLedgerCustomer] = useState<Customer | null>(null);
  const [collectCustomer, setCollectCustomer] = useState<Customer | null>(null);

  const query = useQuery({
    queryKey: ['customers', page, search, filter],
    queryFn: () => resources.customers(search || undefined, page, filter),
  });
  const summaryQuery = useQuery({
    queryKey: ['khata-summary'],
    queryFn: resources.khataSummary,
  });
  const businessesQuery = useQuery({
    queryKey: ['businesses-for-khata'],
    queryFn: resources.businesses,
  });

  if (query.isLoading) return <PageContainer><LoadingState label="Loading customers & Khata ledger..." /></PageContainer>;
  if (query.isError) return <PageContainer><ErrorState description="Customers could not be loaded." /></PageContainer>;

  const customers = query.data?.items ?? [];
  const summary = summaryQuery.data;
  const activeBusiness = businessesQuery.data?.[0];
  const storeName = user?.activeStore?.name ?? activeBusiness?.name ?? user?.activeBusinessName ?? 'DHARIX RETAIL';

  return (
    <PageContainer>
      <PageHeader
        title="A-01 Customer Khata &amp; Credit Ledger (Udhaar)"
        description="Track customer udhaar balances, enforce credit limits, collect partial payments, print statements, and send WhatsApp reminders."
        eyebrow="A-01 Khata Ledger"
        actions={
          <ExportToolbar
            reportTitle="Customer Khata & Credit Balances Report"
            filePrefix="Customer_Khata_Ledger_Report"
            dateRangeLabel={`Filter: ${filter.toUpperCase()}`}
            columns={[
              { key: 'name', label: 'Customer Name' },
              { key: 'phone', label: 'Phone / WhatsApp' },
              { key: 'type', label: 'Type' },
              { key: 'creditLimit', label: 'Credit Limit (Rs.)', align: 'right' },
              { key: 'currentBalance', label: 'Net Due Balance (Rs.)', align: 'right' },
              { key: 'lastPayment', label: 'Last Payment Date' },
            ]}
            rows={customers.map((c) => ({
              name: c.name,
              phone: c.phone || c.whatsappNumber || '—',
              type: c.customerType || 'REGULAR',
              creditLimit: Number(c.creditLimit ?? 0),
              currentBalance: Number(c.currentBalance ?? c.outstandingBalance ?? 0),
              lastPayment: c.lastPaymentDate ? new Date(c.lastPaymentDate).toLocaleDateString() : '—',
            }))}
            summaryKpis={[
              { label: 'Total Khata Receivable', value: `Rs. ${Number(summary?.totalKhataReceivable ?? 0).toLocaleString()}` },
              { label: 'Customers with Due', value: String(summary?.debtorsCount ?? 0) },
              { label: 'Collected Today', value: `Rs. ${Number(summary?.collectedToday ?? 0).toLocaleString()}` },
            ]}
          />
        }
      />

      {/* Sub-Tabs inside /customers (Unified Floating Pill Track) */}
      <div className="mt-5 dharix-tab-track">
        <button
          type="button"
          onClick={() => setActiveCustomersTab('khata')}
          className={cn(
            'inline-flex items-center gap-2',
            activeCustomersTab === 'khata' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Customer Khata Ledger</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveCustomersTab('loyalty')}
          className={cn(
            'inline-flex items-center gap-2',
            activeCustomersTab === 'loyalty' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <Award className="h-3.5 w-3.5" />
          <span>Loyalty &amp; Promo Coupons</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveCustomersTab('gift-cards')}
          className={cn(
            'inline-flex items-center gap-2',
            activeCustomersTab === 'gift-cards' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <Gift className="h-3.5 w-3.5" />
          <span>Store Gift Cards &amp; Vouchers</span>
        </button>
      </div>

      {activeCustomersTab === 'loyalty' ? (
        <div className="mt-6">
          <LoyaltyPromosTab />
        </div>
      ) : activeCustomersTab === 'gift-cards' ? (
        <div className="mt-6">
          <GiftCardsTab />
        </div>
      ) : (
      <>
      {/* 3 Khata KPI Summary Cards */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-4 space-y-1">
          <div className="flex items-center justify-between text-destructive">
            <span className="text-[13px] font-bold uppercase tracking-wider">Total Khata Receivable</span>
            <DollarSign className="h-4 w-4" />
          </div>
          <p className="text-2xl font-black font-mono text-destructive">
            Rs. {Number(summary?.totalKhataReceivable ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">Total unpaid udhaar across active accounts</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[13px] font-bold uppercase tracking-wider">Customers with Due Balance</span>
            <Users className="h-4 w-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600 dark:text-amber-400">
            {summary?.debtorsCount ?? 0}
            {(summary?.overLimitCount ?? 0) > 0 && (
              <span className="ml-2 text-xs font-bold text-destructive">
                ({summary?.overLimitCount} over limit)
              </span>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            Out of {summary?.totalCustomers ?? query.data?.total ?? customers.length} total accounts
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-1">
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
            <span className="text-[13px] font-bold uppercase tracking-wider">Collected Today</span>
            <CreditCard className="h-4 w-4" />
          </div>
          <p className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
            Rs. {Number(summary?.collectedToday ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">Khata repayments received today (all channels)</p>
        </div>
      </div>

      <div className="mt-6">
        <CreateCustomerForm
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            queryClient.invalidateQueries({ queryKey: ['khata-summary'] });
          }}
        />

        {/* Customer Search Bar + Filter Toggles */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[260px] flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search customers by name or phone (e.g. 03001234567)..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-border bg-background text-xs focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Customers' },
                { id: 'debtors', label: `Khata Debtors (${summary?.debtorsCount ?? 0})` },
                { id: 'over_limit', label: `Over Credit Limit (${summary?.overLimitCount ?? 0})` },
              ] as Array<{ id: 'all' | 'debtors' | 'over_limit'; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setFilter(f.id);
                  setPage(1);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                  filter === f.id
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'border border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Customer Cards Grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {customers.length ? (
            customers.map((customer) => {
              const balance = Number(customer.currentBalance ?? customer.outstandingBalance ?? 0);
              const limit =
                customer.creditLimit !== null && customer.creditLimit !== undefined
                  ? Number(customer.creditLimit)
                  : 0;
              const isOverLimit = limit > 0 && balance > limit;
              const pct = limit > 0 ? Math.min(100, Math.max(0, Math.round((balance / limit) * 100))) : 0;

              return (
                <article
                  key={customer.id}
                  className={cn(
                    'flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-sm transition-all hover:shadow-md',
                    isOverLimit ? 'border-destructive/50' : 'border-border hover:border-primary/40',
                  )}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setLedgerCustomer(customer)}
                        className="text-left font-bold text-foreground text-sm hover:text-primary transition-colors"
                      >
                        {customer.name}
                      </button>
                      <StatusBadge tone={isOverLimit ? 'destructive' : balance > 0 ? 'warning' : 'success'}>
                        {isOverLimit ? 'Over Limit' : balance > 0 ? 'Khata Due' : 'Settled'}
                      </StatusBadge>
                    </div>

                    <div className="mt-2.5 space-y-1 text-xs text-muted-foreground">
                      {customer.phone && (
                        <p className="flex items-center gap-1.5 font-mono">
                          <Phone className="h-3 w-3 text-muted-foreground" />
                          <span>{customer.phone}</span>
                        </p>
                      )}
                      {customer.email && (
                        <p className="flex items-center gap-1.5">
                          <Mail className="h-3 w-3 text-muted-foreground" />
                          <span className="truncate">{customer.email}</span>
                        </p>
                      )}
                      {(customer.loyaltyPointsBalance ?? 0) > 0 && (
                        <p className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-400/30 px-2 py-0.5 text-xs font-black text-amber-800 dark:text-amber-300 mt-1">
                          <Award className="h-3 w-3" />
                          <span>
                            {customer.loyaltyTier || 'BRONZE'} · {(customer.loyaltyPointsBalance ?? 0).toLocaleString()} pts
                          </span>
                        </p>
                      )}
                    </div>

                    {limit > 0 && (
                      <div className="mt-3 space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-muted-foreground flex items-center gap-1">
                            {isOverLimit && <AlertTriangle className="h-3 w-3 text-destructive" />}
                            Credit Limit
                          </span>
                          <span className={isOverLimit ? 'text-destructive' : 'text-foreground'}>
                            Rs. {Math.max(0, balance).toLocaleString()} / Rs. {limit.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn(
                              'h-full',
                              isOverLimit ? 'bg-destructive' : pct > 80 ? 'bg-amber-500' : 'bg-primary',
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-border flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs uppercase font-bold text-muted-foreground">Net Due</p>
                      <p className={cn('text-sm font-black font-mono', balance > 0 ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400')}>
                        Rs. {balance.toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCollectCustomer(customer)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-[13px] font-bold text-white hover:bg-emerald-700 transition-colors"
                      >
                        <CreditCard className="h-3 w-3" />
                        <span>Collect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLedgerCustomer(customer)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-muted text-[13px] font-bold text-foreground hover:bg-primary hover:text-primary-foreground transition-colors"
                      >
                        <BookOpen className="h-3 w-3" />
                        <span>Ledger</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          ) : (
            <div className="col-span-full rounded-2xl border border-dashed border-border p-12 text-center">
              <EmptyState
                title="No matching customers"
                description="Add a customer or switch filter pills to view Khata accounts."
              />
            </div>
          )}
        </div>

        <Pager
          page={query.data?.page ?? 1}
          totalPages={query.data?.totalPages ?? 1}
          onChange={setPage}
        />
      </div>
      </>
      )}

      {/* Customer Khata Ledger & Statement Drawer */}
      <KhataLedgerDrawer
        customer={ledgerCustomer}
        onClose={() => setLedgerCustomer(null)}
        onCollectPayment={(cust) => {
          setCollectCustomer(cust);
        }}
        storeName={storeName}
        storePhone={activeBusiness?.phone}
        storeAddress={activeBusiness?.address}
        scopeId={user?.activeStore?.id ?? user?.activeBusinessId}
      />

      {/* Receive Khata Payment Modal (Partial/Full Collection + Thermal Voucher + WhatsApp) */}
      <KhataCollectModal
        isOpen={Boolean(collectCustomer)}
        onClose={() => setCollectCustomer(null)}
        initialCustomer={collectCustomer}
        customersList={customers}
        storeName={storeName}
        storePhone={activeBusiness?.phone}
        scopeId={user?.activeStore?.id ?? user?.activeBusinessId}
      />
    </PageContainer>
  );
}

// ==========================================
// CUSTOMER LEDGER DETAIL PAGE
// ==========================================

export function CustomerLedgerPage({ customerId }: { customerId: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['customer-ledger', customerId],
    queryFn: () => api.get(`/customers/${customerId}`).then((res) => res.data),
  });

  const [ledgerPage, setLedgerPage] = useState(1);
  const ledgerQuery = useQuery({
    queryKey: ['customer-ledger-entries', customerId, ledgerPage],
    queryFn: () => resources.ledger(customerId, ledgerPage),
  });

  type CustomerFormValues = { name: string; phone?: string; email?: string; address?: string };
  const customerForm = useForm<CustomerFormValues>({
    resolver: zodResolver(
      z.object({
        name: z.string().min(2),
        phone: z.string().optional(),
        email: z.string().email().optional().or(z.literal('')),
        address: z.string().optional(),
      })
    ),
  });

  const customerMutation = useMutation({
    mutationFn: (values: CustomerFormValues) => api.patch(`/customers/${customerId}`, values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customer-ledger', customerId] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
  });

  type LedgerFormValues = { type: 'payment' | 'credit' | 'adjustment'; amount: number; notes?: string };
  const ledgerForm = useForm<LedgerFormValues>({
    resolver: zodResolver(
      z.object({
        type: z.enum(['payment', 'credit', 'adjustment']),
        amount: z.coerce.number().positive(),
        notes: z.string().optional(),
      })
    ),
  });

  const ledgerMutation = useMutation({
    mutationFn: (values: LedgerFormValues) =>
      api.post('/customers/ledger', { ...values, customerId }),
    onSuccess: () => {
      ledgerForm.reset();
      queryClient.invalidateQueries({ queryKey: ['customer-ledger', customerId] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
  });

  if (query.isLoading) return <PageContainer><LoadingState label="Loading customer ledger..." /></PageContainer>;
  if (query.isError || !query.data) return <PageContainer><ErrorState description="Customer record could not be loaded." /></PageContainer>;

  if (!customerForm.getValues('name')) {
    customerForm.reset({
      name: query.data.name,
      phone: query.data.phone ?? '',
      email: query.data.email ?? '',
      address: query.data.address ?? '',
    });
  }

  const balance = Number(query.data.outstandingBalance || 0);

  return (
    <PageContainer>
      <PageHeader
        title={query.data.name}
        description="Customer profile, credit balance, and complete khata ledger history."
        eyebrow="Khata Account"
      />

      <section className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        {/* Main Ledger Section */}
        <div className="space-y-6">
          {/* Balance card */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-xs uppercase font-bold text-muted-foreground">Current Balance</p>
              <p className={cn('text-3xl font-black mt-1', balance > 0 ? 'text-destructive' : 'text-emerald-500')}>
                Rs. {balance.toLocaleString()}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {balance > 0 ? 'Outstanding customer debt' : 'No balance due'}
              </p>
            </div>
            <StatusBadge tone={balance > 0 ? 'destructive' : 'success'}>
              {balance > 0 ? 'Udhaar Due' : 'Clear'}
            </StatusBadge>
          </div>

          {/* Record payment / credit entry form */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h4 className="font-bold text-foreground text-sm mb-3">Record Ledger Transaction</h4>
            <form
              onSubmit={ledgerForm.handleSubmit((values) => ledgerMutation.mutate(values))}
              className="flex flex-wrap gap-3"
            >
              <select
                {...ledgerForm.register('type')}
                className="h-10 rounded-xl border border-border bg-background px-3 text-xs"
              >
                <option value="payment">Payment Received (-)</option>
                <option value="credit">Credit / Udhaar (+)</option>
                <option value="adjustment">Balance Adjustment</option>
              </select>
              <input
                {...ledgerForm.register('amount')}
                type="number"
                min="0.01"
                step="0.01"
                placeholder="Amount (PKR)"
                className="h-10 w-36 rounded-xl border border-border bg-background px-3 text-xs"
              />
              <input
                {...ledgerForm.register('notes')}
                placeholder="Note / Reference (e.g. Cash received, Invoice #102)"
                className="h-10 flex-1 min-w-[200px] rounded-xl border border-border bg-background px-3 text-xs"
              />
              <button
                disabled={ledgerMutation.isPending}
                className="h-10 rounded-xl bg-primary px-5 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-60"
              >
                {ledgerMutation.isPending ? 'Saving...' : 'Record Entry'}
              </button>
            </form>
          </div>

          {/* Ledger History Table */}
          <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <h4 className="font-bold text-foreground text-sm mb-4">Transaction History</h4>
            <div className="divide-y divide-border">
              {(ledgerQuery.data?.items ?? []).length ? (
                ledgerQuery.data?.items.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-bold capitalize text-foreground">{entry.type}</p>
                      <p className="text-muted-foreground mt-0.5">
                        {entry.notes || 'Ledger transaction'} · {new Date(entry.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span className={cn('text-sm font-bold', entry.type === 'payment' ? 'text-emerald-500' : 'text-foreground')}>
                      {entry.type === 'payment' ? '-' : '+'}Rs. {Number(entry.amount).toLocaleString()}
                    </span>
                  </div>
                ))
              ) : (
                <p className="py-6 text-center text-xs text-muted-foreground">No ledger entries recorded yet.</p>
              )}
            </div>
            <Pager
              page={ledgerQuery.data?.page ?? 1}
              totalPages={ledgerQuery.data?.totalPages ?? 1}
              onChange={setLedgerPage}
            />
          </div>
        </div>

        {/* Customer Profile Sidebar */}
        <aside className="rounded-2xl border border-border bg-card p-6 shadow-sm h-fit">
          <SectionHeader title="Customer Profile" description="Edit customer contact details." />
          <form
            onSubmit={customerForm.handleSubmit((values) => customerMutation.mutate(values))}
            className="mt-4 space-y-3"
          >
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Name</label>
              <input
                {...customerForm.register('name')}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Phone</label>
              <input
                {...customerForm.register('phone')}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Email</label>
              <input
                {...customerForm.register('email')}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground block mb-1">Address</label>
              <input
                {...customerForm.register('address')}
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
              />
            </div>
            <button
              disabled={customerMutation.isPending}
              className="w-full h-9 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 mt-2"
            >
              {customerMutation.isPending ? 'Saving...' : 'Update Details'}
            </button>
          </form>
        </aside>
      </section>
    </PageContainer>
  );
}

// ==========================================
// INVENTORY OPERATIONAL PAGE
// ==========================================

export function InventoryOperationalPage() {
  const { user } = useAuth();
  const isSalesperson = user?.storeRole === 'SALESPERSON';
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['inventory'], queryFn: resources.inventory });
  const suppliersQuery = useQuery({
    queryKey: ['suppliers-for-inventory'],
    queryFn: () => resources.suppliers(),
    enabled: !isSalesperson,
  });
  const storesQuery = useQuery({
    queryKey: ['stores-for-inventory'],
    queryFn: resources.stores,
    enabled: !isSalesperson,
  });
  const transfersSummaryQuery = useQuery({
    queryKey: ['stock-transfers', 'summary-badge'],
    queryFn: () => resources.stockTransfers({ direction: 'incoming' }),
    enabled: !isSalesperson,
  });
  const [activeInventoryTab, setActiveInventoryTab] = useState<'stock' | 'transfers'>('stock');
  const [showBulkAdjustModal, setShowBulkAdjustModal] = useState(false);
  const [stockFilter, setStockFilter] = useState<'all' | 'low-stock'>('all');
  const [draftPoBanner, setDraftPoBanner] = useState<string | null>(null);
  const [editingThresholdItem, setEditingThresholdItem] = useState<{
    id: string;
    name: string;
    lowStockThreshold: string;
    preferredReorderQty: string;
  } | null>(null);
  const [movementPage, setMovementPage] = useState(1);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('filter') === 'low-stock') {
        setStockFilter('low-stock');
        setActiveInventoryTab('stock');
      }
    }
  }, []);

  const createDraftPoMutation = useMutation({
    mutationFn: (productIds: string[]) => resources.createDraftPoFromLowStock({ productIds }),
    onSuccess: (res) => {
      const poNums = res.purchaseOrders.map((p) => p.poNumber).join(', ');
      setDraftPoBanner(`Created ${res.createdCount} Draft Purchase Order(s): ${poNums}. Ready for approval in Suppliers & POs.`);
      setSelectedInventoryIds([]);
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setDraftPoBanner(msg || 'Could not generate Draft PO.');
    },
  });

  const updateThresholdMutation = useMutation({
    mutationFn: (payload: { id: string; lowStockThreshold: number; preferredReorderQty: number }) =>
      resources.updateInventoryThresholds(payload.id, {
        lowStockThreshold: payload.lowStockThreshold,
        preferredReorderQty: payload.preferredReorderQty,
      }),
    onSuccess: () => {
      setEditingThresholdItem(null);
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [type, setType] = useState<'INCREASE' | 'DECREASE'>('INCREASE');
  const [supplierId, setSupplierId] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [reason, setReason] = useState('Stock shipment');
  const [showQuickGrnModal, setShowQuickGrnModal] = useState(false);
  const [inspectSerialProduct, setInspectSerialProduct] = useState<{ id: string; name: string } | null>(null);
  const [selectedInventoryIds, setSelectedInventoryIds] = useState<string[]>([]);
  const [inventoryLabelQueue, setInventoryLabelQueue] = useState<LabelQueueItem[] | null>(null);
  const [inventoryLabelTitle, setInventoryLabelTitle] = useState('Print Inventory Barcode Labels');

  const movements = useQuery({
    queryKey: ['inventory-movements', movementPage],
    queryFn: () => resources.movements(movementPage),
    enabled: !isSalesperson,
  });

  const mutation = useMutation({
    mutationFn: () =>
      api.post('/inventory/movements', {
        productId,
        type,
        quantity: Number(quantity),
        reason: reason || 'Manual adjustment',
        ...(type === 'INCREASE' && supplierId ? { supplierId } : {}),
        ...(type === 'INCREASE' && unitCost !== '' ? { unitCost: Number(unitCost) } : {}),
        ...(type === 'INCREASE' && supplierId && paidAmount !== '' ? { paidAmount: Number(paidAmount) } : {}),
      }),
    onSuccess: () => {
      setQuantity('');
      setPaidAmount('');
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-stats'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
  });

  if (query.isLoading) return <PageContainer><LoadingState label="Loading stock records..." /></PageContainer>;
  if (query.isError) return <PageContainer><ErrorState description="Inventory could not be loaded." /></PageContainer>;

  const inventory = query.data ?? [];
  const suppliers = suppliersQuery.data ?? [];
  const selectedInventory = inventory.find((item) => item.product.id === productId);
  const computedGrnTotal =
    type === 'INCREASE' && Number(quantity) > 0 && Number(unitCost || selectedInventory?.product.costPrice || 0) > 0
      ? Number(quantity) * Number(unitCost || selectedInventory?.product.costPrice || 0)
      : 0;
  const computedPayableAdded = Math.max(0, computedGrnTotal - Number(paidAmount || 0));

  return (
    <PageContainer>
      <PageHeader
        title="GRN & Live Inventory (Goods Received Note)"
        description="Real-time stock on hand, inward supplier shipments (GRN), and traceable movements."
        eyebrow="GRN & Stock Control"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportToolbar
              reportTitle="System Stock & Live Inventory Valuation Report"
              filePrefix="System_Stock_Report"
              primarySheetName="Stock_Summary"
              dateRangeLabel={`Active Store · ${inventory.length} SKUs`}
              columns={[
                { key: 'sku', label: 'SKU', format: 'text' },
                { key: 'barcode', label: 'Barcode', format: 'text' },
                { key: 'name', label: 'Item Name', format: 'text' },
                { key: 'department', label: 'Department', format: 'text' },
                { key: 'collection', label: 'Collection', format: 'text' },
                { key: 'subcategory', label: 'Subcategory', format: 'text' },
                { key: 'onHand', label: 'On-Hand Qty', align: 'right', format: 'integer', sumTotal: true },
                { key: 'inTransit', label: 'In-Transit Qty', align: 'right', format: 'integer', sumTotal: true },
                { key: 'lowStockThreshold', label: 'Low-Stock Threshold', align: 'right', format: 'integer', sumTotal: false },
                ...(!isSalesperson ? [{ key: 'costPrice', label: 'Cost Price (Rs.)', align: 'right' as const, format: 'currency' as const, sumTotal: false }] : []),
                { key: 'salePrice', label: 'Retail Price (Rs.)', align: 'right', format: 'currency', sumTotal: false },
                ...(!isSalesperson ? [{ key: 'stockValuation', label: 'Stock Value (Rs.)', align: 'right' as const, format: 'currency' as const, sumTotal: true }] : []),
              ]}
              rows={inventory.map((i) => ({
                sku: i.product.sku,
                barcode: i.product.barcode || '—',
                name: i.product.name,
                department: i.product.department?.name || i.product.category?.name || 'General',
                collection: i.product.collection?.name || '—',
                subcategory: (i.product as unknown as { subcategory?: { name?: string } }).subcategory?.name || '—',
                onHand: i.onHand,
                inTransit: Number((i as unknown as { inTransitInQty?: number }).inTransitInQty ?? 0),
                lowStockThreshold: Number(i.lowStockThreshold ?? 5),
                ...(!isSalesperson ? { costPrice: Number(i.product.costPrice ?? 0) } : {}),
                salePrice: Number(i.product.salePrice ?? 0),
                ...(!isSalesperson ? { stockValuation: i.onHand * Number(i.product.costPrice ?? 0) } : {}),
              }))}
              extraSheets={[
                {
                  name: 'InStock_IMEIs_Serials',
                  columns: [
                    { key: 'productName', label: 'Product', format: 'text' },
                    { key: 'sku', label: 'SKU', format: 'text' },
                    { key: 'serialNumber', label: 'Serial / IMEI', format: 'text' },
                    { key: 'branch', label: 'Branch', format: 'text' },
                    { key: 'status', label: 'Status', format: 'text' },
                    { key: 'supplierRef', label: 'Supplier / GRN Ref', format: 'text' },
                  ],
                  rows: inventory.flatMap((i) =>
                    (i.product.serials ?? [])
                      .filter((s) => s.status === 'IN_STOCK' || s.status === 'RETURNED')
                      .map((s) => ({
                        productName: i.product.name,
                        sku: i.product.sku,
                        serialNumber: String(s.serialNumber),
                        branch: user?.activeStore?.displayName || user?.activeStore?.name || 'Main Branch',
                        status: s.status,
                        supplierRef:
                          (s as unknown as { grn?: { grnNumber?: string }; supplier?: { name?: string } }).grn?.grnNumber ||
                          (s as unknown as { supplier?: { name?: string } }).supplier?.name ||
                          'Opening / Direct Stock',
                      })),
                  ),
                },
              ]}
              summaryKpis={[
                { label: 'Total Active SKUs', value: String(inventory.length) },
                {
                  label: 'Total Units On Hand',
                  value: inventory.reduce((acc, i) => acc + i.onHand, 0).toLocaleString(),
                },
                ...(!isSalesperson
                  ? [
                      {
                        label: 'Total Stock Cost Valuation',
                        value: `Rs. ${inventory
                          .reduce((acc, i) => acc + i.onHand * Number(i.product.costPrice ?? 0), 0)
                          .toLocaleString()}`,
                      },
                    ]
                  : []),
              ]}
            />
            {!isSalesperson && (
              <>
                <button
                  type="button"
                  onClick={() => setShowQuickGrnModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all active:scale-95"
                >
                  <PackagePlus className="h-4 w-4" />
                  <span>+ Quick Stock Intake (GRN)</span>
                </button>
                <Link
                  href="/suppliers"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted transition-all"
                >
                  <Truck className="h-4 w-4 text-primary" />
                  <span>Suppliers &amp; POs →</span>
                </Link>
              </>
            )}
          </div>
        }
      />

      <div className="mt-5 dharix-tab-track">
        <button
          type="button"
          onClick={() => setActiveInventoryTab('stock')}
          className={cn(
            'inline-flex items-center gap-2',
            activeInventoryTab === 'stock' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <Boxes className="h-3.5 w-3.5" />
          <span>Live Branch Stock</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveInventoryTab('transfers')}
          className={cn(
            'inline-flex items-center gap-2',
            activeInventoryTab === 'transfers' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <Truck className="h-3.5 w-3.5" />
          <span>Stock Transfers</span>
          {(transfersSummaryQuery.data?.incomingInTransitCount ?? 0) > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#D97706] px-1.5 text-xs font-black text-white">
              {transfersSummaryQuery.data?.incomingInTransitCount}
            </span>
          )}
        </button>
      </div>

      {activeInventoryTab === 'transfers' ? (
        <div className="mt-6">
          <StockTransfersTab />
        </div>
      ) : (
      <div className="mt-6 space-y-6">
        {/* Adjustment & Inward GRN Form (Manager / Owner Only) */}
        {!isSalesperson && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Boxes className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-bold text-foreground text-sm">Stock Adjustment &amp; Inward GRN Receipt</h3>
                <p className="text-xs text-muted-foreground">
                  Record incoming supplier deliveries (auto-posted to Supplier Payable Ledger) or stock shrinkage
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {supplierId && computedGrnTotal > 0 && (
                <div className="px-3 py-1 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[13px] font-bold text-amber-700 dark:text-amber-400">
                  GRN Bill: Rs. {computedGrnTotal.toLocaleString()} · Payable Added: Rs. {computedPayableAdded.toLocaleString()}
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowBulkAdjustModal(true)}
                data-testid="open-bulk-adjust-btn"
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition-all"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Bulk Adjust (Multi-Item / CSV)</span>
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              mutation.mutate();
            }}
            className="space-y-3 pt-3 border-t border-border"
          >
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <label className="mb-1 block text-xs font-semibold text-muted-foreground">Product</label>
                <select
                  required
                  value={productId}
                  onChange={(e) => {
                    setProductId(e.target.value);
                    const matched = inventory.find((i) => i.product.id === e.target.value);
                    if (matched?.product.costPrice !== undefined) {
                      setUnitCost(String(matched.product.costPrice));
                    }
                  }}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                >
                  <option value="">Select product to adjust</option>
                  {inventory.map((item) => (
                    <option key={item.product.id} value={item.product.id}>
                      {item.product.name} (Current: {item.onHand})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-40">
                <label className="mb-1 block text-xs font-semibold text-muted-foreground">Action</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as 'INCREASE' | 'DECREASE')}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                >
                  <option value="INCREASE">+ Inward GRN / Add</option>
                  <option value="DECREASE">- Remove / Shrinkage</option>
                </select>
              </div>
              <div className="w-28">
                <label className="mb-1 block text-xs font-semibold text-muted-foreground">Quantity</label>
                <input
                  required
                  type="number"
                  min="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="0"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>
              <div className="flex-1 min-w-[160px]">
                <label className="mb-1 block text-xs font-semibold text-muted-foreground">Reason / Gate Pass</label>
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. New delivery from supplier"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>
            </div>

            {type === 'INCREASE' && (
              <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-dashed border-border">
                {!isSalesperson && (
                  <>
                    <div className="flex-1 min-w-[220px]">
                      <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                        Supplier / Vendor (Optional — links to Payable Ledger)
                      </label>
                      <select
                        value={supplierId}
                        onChange={(e) => setSupplierId(e.target.value)}
                        className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                      >
                        <option value="">No supplier (Internal stock adjustment)</option>
                        {suppliers.map((sup) => (
                          <option key={sup.id} value={sup.id}>
                            {sup.name} — Payable: Rs. {Number(sup.outstandingBalance).toLocaleString()}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="w-36">
                      <label className="mb-1 block text-xs font-semibold text-muted-foreground">Unit Cost (Rs.)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={unitCost}
                        onChange={(e) => setUnitCost(e.target.value)}
                        placeholder="Cost price"
                        className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                      />
                    </div>
                    {supplierId && (
                      <div className="w-40">
                        <label className="mb-1 block text-xs font-semibold text-muted-foreground">Cash Paid Now (Rs.)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={paidAmount}
                          onChange={(e) => setPaidAmount(e.target.value)}
                          placeholder="0 (All Credit)"
                          className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                        />
                      </div>
                    )}
                  </>
                )}
                <button
                  disabled={mutation.isPending || !productId || !quantity}
                  className="h-9 rounded-xl bg-primary px-5 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
                >
                  {mutation.isPending ? 'Updating...' : supplierId && !isSalesperson ? 'Receive GRN & Post Ledger' : 'Apply Adjustment'}
                </button>
              </div>
            )}

            {type === 'DECREASE' && (
              <div className="flex justify-end">
                <button
                  disabled={mutation.isPending || !productId || !quantity}
                  className="h-9 rounded-xl bg-primary px-5 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
                >
                  {mutation.isPending ? 'Updating...' : 'Apply Stock Reduction'}
                </button>
              </div>
            )}
          </form>
        </div>
        )}

        {/* Low-Stock Filter, 1-Click Draft PO & Bulk Label Toolbar */}
        {draftPoBanner && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <span>{draftPoBanner}</span>
            <div className="flex items-center gap-2">
              <Link href="/suppliers" className="underline text-primary">
                Open Suppliers &amp; POs →
              </Link>
              <button type="button" onClick={() => setDraftPoBanner(null)} className="text-[13px] opacity-75 hover:opacity-100">
                Dismiss
              </button>
            </div>
          </div>
        )}

        {inventory.length > 0 && (() => {
          const lowStockItems = inventory.filter(
            (i) => i.onHand <= (i.lowStockThreshold ?? i.product.stockAlertLevel ?? 5),
          );
          const visibleInventory = stockFilter === 'low-stock' ? lowStockItems : inventory;
          const lowStockWaText = [
            `⚠️ *LOW-STOCK REORDER LIST — ${user?.activeStore?.displayName || user?.activeStore?.name || 'DHARIX STORE'}*`,
            `📅 Date: ${new Date().toLocaleDateString()}`,
            `────────────────────`,
            ...lowStockItems.map(
              (i, idx) =>
                `${idx + 1}. ${i.product.name} (${i.product.sku}) — On Hand: ${i.onHand} (Min: ${
                  i.lowStockThreshold ?? i.product.stockAlertLevel ?? 5
                }) · Reorder: ${i.preferredReorderQty ?? 10} ${i.product.unit || 'pcs'}`,
            ),
          ].join('\n');

          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5 shadow-2xs">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setStockFilter('all')}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-[13px] font-bold',
                      stockFilter === 'all'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted/50 text-muted-foreground hover:text-foreground',
                    )}
                  >
                    All Stock ({inventory.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockFilter('low-stock')}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[13px] font-bold',
                      stockFilter === 'low-stock'
                        ? 'bg-amber-600 text-white'
                        : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-400/40',
                    )}
                  >
                    <AlertTriangle className="h-3 w-3" />
                    <span>Low &amp; Out-of-Stock ({lowStockItems.length})</span>
                  </button>
                  <label className="inline-flex items-center gap-1.5 font-bold text-foreground cursor-pointer ml-1">
                    <input
                      type="checkbox"
                      checked={
                        selectedInventoryIds.length === visibleInventory.length && visibleInventory.length > 0
                      }
                      onChange={(e) =>
                        setSelectedInventoryIds(e.target.checked ? visibleInventory.map((i) => i.id) : [])
                      }
                      className="h-4 w-4 rounded border-border text-primary"
                    />
                    <span className="text-[13px]">
                      {selectedInventoryIds.length > 0 ? `${selectedInventoryIds.length} selected` : 'Select all'}
                    </span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isSalesperson && lowStockItems.length > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={createDraftPoMutation.isPending}
                        onClick={() => {
                          const targetItems =
                            selectedInventoryIds.length > 0
                              ? inventory.filter((i) => selectedInventoryIds.includes(i.id))
                              : lowStockItems;
                          createDraftPoMutation.mutate(targetItems.map((i) => i.product.id));
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-amber-700 disabled:opacity-50"
                      >
                        <PackagePlus className="h-3.5 w-3.5" />
                        <span>
                          {createDraftPoMutation.isPending
                            ? 'Creating Draft PO...'
                            : `Create Draft PO (${
                                selectedInventoryIds.length > 0 ? selectedInventoryIds.length : lowStockItems.length
                              })`}
                        </span>
                      </button>
                      <a
                        href={buildWhatsAppUrl('', lowStockWaText)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>WhatsApp Low Stock</span>
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={selectedInventoryIds.length === 0}
                    onClick={() => {
                      const chosen = inventory.filter((i) => selectedInventoryIds.includes(i.id));
                      setInventoryLabelTitle(`Bulk Inventory Labels (${chosen.length} products)`);
                      setInventoryLabelQueue(
                        chosen.map((i) => productToLabelQueueItem(i.product, Math.max(1, i.onHand))),
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print Labels ({selectedInventoryIds.length})</span>
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visibleInventory.length ? (
                  visibleInventory.map((item) => {
                    const threshold = item.lowStockThreshold ?? item.product.stockAlertLevel ?? 5;
                    const reorderQty = item.preferredReorderQty ?? 10;
                    const isLow = item.onHand <= threshold;
                    const isSerialized = Boolean(item.product.requiresSerial || item.product.trackSerials);
                    const isSelected = selectedInventoryIds.includes(item.id);
                    return (
                      <article
                        key={item.id}
                        className={cn(
                          'flex items-center justify-between gap-3 rounded-2xl border bg-card p-5 shadow-sm transition-all',
                          isSelected
                            ? 'border-primary ring-1 ring-primary/20'
                            : isLow
                              ? 'border-amber-400/70 hover:border-amber-500'
                              : 'border-border hover:border-primary/40',
                        )}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              setSelectedInventoryIds((prev) =>
                                e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                              );
                            }}
                            aria-label={`Select ${item.product.name} for label printing or Draft PO`}
                            className="mt-1 h-4 w-4 shrink-0 rounded border-border text-primary cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-foreground text-sm truncate">{item.product.name}</p>
                            <p className="text-xs font-mono text-muted-foreground mt-0.5 truncate">
                              {item.product.sku} · {item.product.unit || 'units'}
                            </p>
                            {!isSalesperson && item.product.costPrice !== null && item.product.costPrice !== undefined && (
                              <p className="text-xs font-mono text-muted-foreground mt-0.5">
                                WAC Cost: Rs. {Number(item.product.costPrice).toLocaleString()}
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Threshold: <strong>{threshold}</strong> · Reorder Qty: <strong>{reorderQty}</strong>
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setInventoryLabelTitle(`Print Label — ${item.product.name}`);
                                  setInventoryLabelQueue([
                                    productToLabelQueueItem(item.product, Math.max(1, item.onHand)),
                                  ]);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs font-bold text-foreground hover:border-primary/40 hover:text-primary transition-colors"
                                title="Print barcode label or shelf tag"
                              >
                                <Printer className="h-3 w-3" />
                                <span>Print Label</span>
                              </button>
                              {!isSalesperson && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingThresholdItem({
                                      id: item.id,
                                      name: item.product.name,
                                      lowStockThreshold: String(threshold),
                                      preferredReorderQty: String(reorderQty),
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs font-bold text-muted-foreground hover:text-primary"
                                >
                                  <span>Set Reorder</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {isSerialized ? (
                            <button
                              type="button"
                              onClick={() =>
                                setInspectSerialProduct({ id: item.product.id, name: item.product.name })
                              }
                              className="group inline-flex flex-col items-end rounded-xl border border-primary/30 bg-primary/5 px-3 py-1.5 hover:bg-primary/15 transition-colors"
                              title="Inspect tracked IMEIs / Serial Numbers"
                            >
                              <span className={cn('text-xl font-black leading-none', isLow ? 'text-destructive' : 'text-foreground')}>
                                {item.onHand} <span className="text-xs font-bold">{item.product.unit || 'pcs'}</span>
                              </span>
                              <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-primary group-hover:underline">
                                <Cpu className="h-3 w-3" />
                                <span>Inspect {item.product.serialLabel || 'IMEI'}s</span>
                              </span>
                            </button>
                          ) : (
                            <>
                              <p className={cn('text-2xl font-black', isLow ? 'text-destructive' : 'text-foreground')}>
                                {item.onHand}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {item.onHand <= 0 ? '🚨 Out of stock' : isLow ? '⚠️ Below threshold' : 'In stock'}
                              </p>
                            </>
                          )}
                          {(item.inTransitInQty ?? 0) > 0 && (
                            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-blue-100 border border-blue-300 px-2 py-0.5 text-xs font-black text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                              <Truck className="h-2.5 w-2.5" />
                              <span>In-Transit In: +{item.inTransitInQty}</span>
                            </span>
                          )}
                        </div>
                      </article>
                    );
                  })
                ) : (
                  <div className="col-span-full rounded-2xl border border-dashed border-border p-12 text-center">
                    <EmptyState
                      title={stockFilter === 'low-stock' ? 'No low-stock items!' : 'No inventory recorded'}
                      description={
                        stockFilter === 'low-stock'
                          ? 'All branch products are currently above their reorder threshold.'
                          : 'Products added in the catalog will appear here with live stock levels.'
                      }
                    />
                  </div>
                )}
              </div>

              {editingThresholdItem && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
                  <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
                    <h3 className="text-sm font-black text-foreground">
                      Branch Reorder Rule · {editingThresholdItem.name}
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold uppercase text-muted-foreground">
                          Low-Stock Threshold
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={editingThresholdItem.lowStockThreshold}
                          onChange={(e) =>
                            setEditingThresholdItem((prev) =>
                              prev ? { ...prev, lowStockThreshold: e.target.value } : null,
                            )
                          }
                          className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold uppercase text-muted-foreground">
                          Preferred Reorder Qty
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={editingThresholdItem.preferredReorderQty}
                          onChange={(e) =>
                            setEditingThresholdItem((prev) =>
                              prev ? { ...prev, preferredReorderQty: e.target.value } : null,
                            )
                          }
                          className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm font-bold"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingThresholdItem(null)}
                        className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={updateThresholdMutation.isPending}
                        onClick={() =>
                          updateThresholdMutation.mutate({
                            id: editingThresholdItem.id,
                            lowStockThreshold: Math.max(0, Number(editingThresholdItem.lowStockThreshold) || 0),
                            preferredReorderQty: Math.max(1, Number(editingThresholdItem.preferredReorderQty) || 10),
                          })
                        }
                        className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
                      >
                        {updateThresholdMutation.isPending ? 'Saving...' : 'Save Rule'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          );
        })()}

        {/* Stock Movement Audit Trail (Manager / Owner Only) */}
        {!isSalesperson && (
        <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <SectionHeader
            title="Audit Movement History"
            description="Traceable ledger of all stock increases and point-of-sale deductions."
          />
          <div className="mt-4 divide-y divide-border">
            {(movements.data?.items ?? []).map((movement) => (
              <div key={movement.id} className="flex items-center justify-between py-3 text-xs">
                <div>
                  <p className="font-bold text-foreground">{movement.inventory.product.name}</p>
                  <p className="text-muted-foreground mt-0.5">
                    {movement.reason || movement.type}
                    {movement.createdBy?.name ? ` · By ${movement.createdBy.name}` : ''}
                    {' · '}
                    {new Date(movement.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 font-bold">
                  {movement.type === 'ADJUSTMENT' && movement.quantity === 0 ? (
                    <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                      Quarantined (Not Restocked)
                    </span>
                  ) : movement.type === 'RETURN' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <ArrowUpRight className="h-4 w-4" />+{movement.quantity} (Return)
                    </span>
                  ) : movement.type === 'INCREASE' ? (
                    <span className="inline-flex items-center text-emerald-500">
                      <ArrowUpRight className="h-4 w-4" />+{movement.quantity}
                    </span>
                  ) : (
                    <span className="inline-flex items-center text-destructive">
                      <ArrowDownRight className="h-4 w-4" />-{movement.quantity}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Pager
            page={movements.data?.page ?? 1}
            totalPages={movements.data?.totalPages ?? 1}
            onChange={setMovementPage}
          />
        </section>
        )}
      </div>
      )}

      {/* Serial / IMEI Stock Inspector Modal */}
      <SerialInspectorModal
        productId={inspectSerialProduct?.id ?? null}
        productName={inspectSerialProduct?.name}
        onClose={() => setInspectSerialProduct(null)}
      />

      {/* Bulk Stock Adjustment (Multi-Item / CSV) Modal */}
      {!isSalesperson && (
        <BulkStockAdjustModal
          isOpen={showBulkAdjustModal}
          onClose={() => setShowBulkAdjustModal(false)}
          inventory={inventory}
        />
      )}

      {/* Quick Stock Intake (Direct GRN + Bulk IMEI Scanner) Modal */}
      {!isSalesperson && (
        <GrnReceiveModal
          isOpen={showQuickGrnModal}
          onClose={() => setShowQuickGrnModal(false)}
          onGrnCompletedAndPrint={(items, grnNumber) => {
            setInventoryLabelTitle(`Batch Labels — ${grnNumber}`);
            setInventoryLabelQueue(items);
          }}
          suppliers={suppliers}
          products={inventory.map((i) => i.product)}
          stores={storesQuery.data?.stores ?? user?.stores ?? []}
          activeStoreId={user?.activeStore?.id}
        />
      )}

      {/* Inventory Label & Shelf-Tag Print Studio Modal */}
      <LabelPrintModal
        isOpen={Boolean(inventoryLabelQueue)}
        onClose={() => setInventoryLabelQueue(null)}
        initialItems={inventoryLabelQueue ?? []}
        catalogProducts={inventory.map((i) => i.product)}
        storeName={user?.activeStore?.name ?? user?.activeBusinessName ?? 'DHARIX RETAIL'}
        scopeId={user?.activeStore?.id ?? user?.activeBusinessId}
        title={inventoryLabelTitle}
      />
    </PageContainer>
  );
}

// ==========================================
// SHARED PAGER COMPONENT
// ==========================================

function Pager({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="mt-5 flex items-center justify-between text-xs text-muted-foreground">
      <span>
        Page <span className="font-bold text-foreground">{page}</span> of{' '}
        <span className="font-bold text-foreground">{Math.max(1, totalPages)}</span>
      </span>
      <div className="flex gap-2">
        <button
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-1.5 font-medium transition-colors hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Previous
        </button>
        <button
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-1.5 font-medium transition-colors hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Next
        </button>
      </div>
    </div>
  );
}
