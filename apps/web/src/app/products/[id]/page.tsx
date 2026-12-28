'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Layers, Printer, Smartphone, Trash2, Wand2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { LabelPrintModal } from '@/components/labels/label-print-modal';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { useAuth } from '@/contexts/auth-context';
import { api } from '@/lib/api';
import { generateEan13Barcode, generateRetailSku } from '@/lib/barcode';
import { resources, type ProductSerialRecord, type ProductVariantRecord } from '@/lib/resources';

const productSchema = z.object({
  name: z.string().min(1, 'Item Name is required'),
  departmentId: z.string().min(1, 'Department is required'),
  collectionId: z.string().min(1, 'Collection is required'),
  subcategoryId: z.string().optional(),
  sku: z.string().min(1),
  barcode: z.string().optional(),
  costPrice: z.coerce.number().min(0),
  salePrice: z.coerce.number().gt(0, 'Retail Price must be greater than 0'),
  unit: z.string().min(1),
  stockAlertLevel: z.coerce.number().int().min(0),
  taxRate: z.coerce.number().min(0).max(100).optional(),
  pctCode: z.string().optional(),
  trackSerials: z.boolean().optional(),
  requiresSerial: z.boolean().optional(),
  serialLabel: z.enum(['IMEI', 'Serial Number']).optional(),
});
type ProductFormValues = z.infer<typeof productSchema>;

export default function ProductDetailPage({ params }: { params: { id: string } }) {
  const query = useQuery({
    queryKey: ['product', params.id],
    queryFn: () => api.get(`/products/${params.id}`).then((response) => response.data),
  });
  if (query.isLoading) return <PageContainer><LoadingState label="Loading product" /></PageContainer>;
  if (query.isError || !query.data) return <PageContainer><ErrorState description="This product record could not be loaded." /></PageContainer>;
  const product = query.data;
  const inventory = product.inventoryItems?.[0];
  return <ProductDetailContent product={product} inventory={inventory} productId={params.id} />;
}

type ProductDetail = {
  name: string;
  sku: string;
  barcode?: string | null;
  costPrice: string | number;
  salePrice: string | number;
  unit: string;
  stockAlertLevel: number;
  taxRate?: string | number | null;
  pctCode?: string | null;
  trackSerials?: boolean;
  requiresSerial?: boolean;
  serialLabel?: string | null;
  category?: { name: string } | null;
  departmentId?: string | null;
  collectionId?: string | null;
  subcategoryId?: string | null;
  inventoryItems?: { available: number; onHand: number }[];
  variants?: ProductVariantRecord[];
  serials?: ProductSerialRecord[];
};

function ProductDetailContent({
  product,
  inventory,
  productId,
}: {
  product: ProductDetail;
  inventory?: { available: number; onHand: number };
  productId: string;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showLabelModal, setShowLabelModal] = useState(false);
  const [isGeneratingBarcode, setIsGeneratingBarcode] = useState(false);

  const hierarchyQuery = useQuery({
    queryKey: ['catalog-hierarchy'],
    queryFn: resources.catalogHierarchy,
  });

  const handleAutoGenerateBarcode = async () => {
    setIsGeneratingBarcode(true);
    try {
      const res = await resources.generateUniqueBarcode('EAN13');
      form.setValue('barcode', res.barcode, { shouldDirty: true });
    } catch {
      form.setValue('barcode', generateEan13Barcode(user?.activeBusinessId ?? undefined), { shouldDirty: true });
    } finally {
      setIsGeneratingBarcode(false);
    }
  };

  // Variant creation state
  const [varName, setVarName] = useState('');
  const [varSize, setVarSize] = useState('');
  const [varColor, setVarColor] = useState('');
  const [varPack, setVarPack] = useState('');
  const [varSku, setVarSku] = useState('');
  const [varPrice, setVarPrice] = useState('');
  const [varStock, setVarStock] = useState('10');

  // Serial / IMEI creation state
  const [serialInput, setSerialInput] = useState('');
  const [warrantyMonths, setWarrantyMonths] = useState('12');
  const [adjustStockOnSerial, setAdjustStockOnSerial] = useState(true);

  const mutation = useMutation({
    mutationFn: (values: ProductFormValues) =>
      api.patch(`/products/${productId}`, {
        ...values,
        subcategoryId: values.subcategoryId || undefined,
        requiresSerial: Boolean(values.requiresSerial),
        trackSerials: Boolean(values.requiresSerial),
        serialLabel: values.serialLabel ?? 'Serial Number',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['product', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
    },
  });

  const addVariantMutation = useMutation({
    mutationFn: () =>
      resources.addVariant(productId, {
        name: varName || [varSize, varColor, varPack].filter(Boolean).join(' / ') || 'Standard Variant',
        size: varSize || undefined,
        color: varColor || undefined,
        pack: varPack || undefined,
        sku: varSku || generateRetailSku(product.name),
        barcode: generateEan13Barcode(),
        salePrice: varPrice ? Number(varPrice) : Number(product.salePrice),
        stockQuantity: Number(varStock || 0),
      }),
    onSuccess: () => {
      setVarName('');
      setVarSize('');
      setVarColor('');
      setVarPack('');
      setVarSku('');
      setVarPrice('');
      queryClient.invalidateQueries({ queryKey: ['product', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });

  const removeVariantMutation = useMutation({
    mutationFn: (variantId: string) => resources.removeVariant(productId, variantId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['product', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });

  const addSerialsMutation = useMutation({
    mutationFn: () => {
      const list = serialInput
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      return resources.addSerials(productId, {
        serialNumbers: list,
        warrantyMonths: Number(warrantyMonths || 12),
        adjustStock: adjustStockOnSerial,
      });
    },
    onSuccess: () => {
      setSerialInput('');
      queryClient.invalidateQueries({ queryKey: ['product', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });

  const removeSerialMutation = useMutation({
    mutationFn: (serialId: string) => resources.removeSerial(productId, serialId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['product', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: product.name,
      departmentId: product.departmentId ?? '',
      collectionId: product.collectionId ?? '',
      subcategoryId: product.subcategoryId ?? '',
      sku: product.sku,
      barcode: product.barcode ?? '',
      costPrice: Number(product.costPrice),
      salePrice: Number(product.salePrice),
      unit: product.unit,
      stockAlertLevel: product.stockAlertLevel,
      taxRate: Number(product.taxRate ?? 0),
      pctCode: product.pctCode ?? '',
      trackSerials: Boolean(product.requiresSerial || product.trackSerials),
      requiresSerial: Boolean(product.requiresSerial || product.trackSerials),
      serialLabel: product.serialLabel === 'IMEI' ? 'IMEI' : 'Serial Number',
    },
  });

  const variants = product.variants ?? [];
  const serials = product.serials ?? [];
  const departments = hierarchyQuery.data?.departments ?? [];
  const watchedDeptId = form.watch('departmentId');
  const watchedColId = form.watch('collectionId');
  const activeDept = departments.find((d) => d.id === watchedDeptId) ?? null;
  const collections = activeDept?.collections ?? [];
  const activeCol = collections.find((c) => c.id === watchedColId) ?? null;
  const subcategories = activeCol?.subcategories ?? [];

  return (
    <PageContainer>
      <div className="mb-4">
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Product Catalog</span>
        </Link>
      </div>

      <PageHeader
        title={product.name}
        description="Manage product pricing, EAN-13 barcode, size/color variants, and unit-level IMEI/Serial numbers."
        eyebrow="Product Definition"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLabelModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Labels / Price Tag</span>
            </button>
            <button
              type="button"
              disabled={isGeneratingBarcode}
              onClick={async () => {
                if (!form.getValues('sku')) {
                  form.setValue('sku', generateRetailSku(form.getValues('name')));
                }
                await handleAutoGenerateBarcode();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-all disabled:opacity-50"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>{isGeneratingBarcode ? 'Generating...' : 'Auto-Generate Barcode'}</span>
            </button>
          </div>
        }
      />

      <section className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <p className="text-xs uppercase font-bold text-muted-foreground">SKU &amp; EAN-13 Barcode</p>
          <p className="mt-1 font-mono font-bold text-sm text-foreground">{product.sku}</p>
          <p className="mt-1 font-mono text-xs text-primary">{product.barcode || 'No barcode assigned'}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <p className="text-xs uppercase font-bold text-muted-foreground">Retail Sale Price</p>
          <p className="mt-1 text-2xl font-black text-foreground">Rs. {Number(product.salePrice).toLocaleString()}</p>
          <p className="mt-1 text-xs text-muted-foreground">Cost: Rs. {Number(product.costPrice).toLocaleString()}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <p className="text-xs uppercase font-bold text-muted-foreground">Available Stock</p>
          <p className="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {inventory?.available ?? 0} {product.unit}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Low-stock alert at {product.stockAlertLevel}</p>
        </div>
      </section>

      {/* Main Edit Form */}
      <form
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        className="mt-6 grid gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:grid-cols-3"
      >
        <label className="text-xs font-semibold text-muted-foreground">
          Item Name <span className="text-rose-600">*</span>
          <input
            {...form.register('name')}
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
          />
          {form.formState.errors.name && (
            <span className="text-xs text-rose-600">{form.formState.errors.name.message}</span>
          )}
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          Department <span className="text-rose-600">*</span>
          <select
            {...form.register('departmentId', {
              onChange: () => {
                form.setValue('collectionId', '');
                form.setValue('subcategoryId', '');
              },
            })}
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
          >
            <option value="">Select Department...</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          {form.formState.errors.departmentId && (
            <span className="text-xs text-rose-600">{form.formState.errors.departmentId.message}</span>
          )}
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          Collection <span className="text-rose-600">*</span>
          <select
            {...form.register('collectionId', {
              onChange: () => {
                form.setValue('subcategoryId', '');
              },
            })}
            disabled={!watchedDeptId}
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground disabled:opacity-60"
          >
            <option value="">Select Collection...</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {form.formState.errors.collectionId && (
            <span className="text-xs text-rose-600">{form.formState.errors.collectionId.message}</span>
          )}
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          Subcategory (Optional)
          <select
            {...form.register('subcategoryId')}
            disabled={!watchedColId}
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground disabled:opacity-60"
          >
            <option value="">Optional</option>
            {subcategories.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          SKU Code
          <input
            {...form.register('sku')}
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono text-foreground"
          />
        </label>
        <div className="text-xs font-semibold text-muted-foreground">
          <div className="flex items-center justify-between">
            <span>EAN-13 / Code-128 Barcode</span>
            <button
              type="button"
              disabled={isGeneratingBarcode}
              onClick={handleAutoGenerateBarcode}
              className="text-xs font-bold text-primary hover:underline disabled:opacity-50"
            >
              {isGeneratingBarcode ? 'Generating...' : 'Auto-Generate Barcode'}
            </button>
          </div>
          <input
            {...form.register('barcode')}
            placeholder="896..."
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono text-foreground"
          />
        </div>
        <label className="text-xs font-semibold text-muted-foreground">
          Cost Price (PKR)
          <input
            {...form.register('costPrice')}
            type="number"
            step="0.01"
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
          />
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          Sale Price (PKR)
          <input
            {...form.register('salePrice')}
            type="number"
            step="0.01"
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold text-muted-foreground">
            Unit
            <input
              {...form.register('unit')}
              className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
            />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">
            Low Alert
            <input
              {...form.register('stockAlertLevel')}
              type="number"
              className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
            />
          </label>
        </div>

        <label className="text-xs font-semibold text-muted-foreground">
          GST Tax Rate (%)
          <input
            {...form.register('taxRate')}
            type="number"
            step="0.1"
            min="0"
            max="100"
            placeholder="0"
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
          />
        </label>
        <label className="text-xs font-semibold text-muted-foreground">
          FBR PCT / HS Code
          <input
            {...form.register('pctCode')}
            placeholder="e.g. 1516.2010"
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono text-foreground"
          />
        </label>

        <label className="text-xs font-semibold text-muted-foreground">
          Serial / IMEI Label
          <select
            {...form.register('serialLabel')}
            className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
          >
            <option value="Serial Number">Serial Number</option>
            <option value="IMEI">IMEI</option>
          </select>
        </label>

        <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
            <input
              type="checkbox"
              {...form.register('requiresSerial')}
              className="h-4 w-4 rounded border-border text-primary"
            />
            <span>Require Mandatory Serial / IMEI Capture at POS Checkout</span>
          </label>
          <button
            disabled={mutation.isPending}
            className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90"
          >
            {mutation.isPending ? 'Saving...' : 'Save Product Changes'}
          </button>
        </div>
      </form>

      {/* Dual Grid: Variants Matrix + Serial/IMEI Registry */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* 1. Product Variants (Size / Color / Pack) */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-foreground">Product Variants (Size / Color / Pack)</h3>
              <p className="text-xs text-muted-foreground">Add apparel sizes, colors, or wholesale pack variants</p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              addVariantMutation.mutate();
            }}
            className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-border"
          >
            <input
              value={varSize}
              onChange={(e) => setVarSize(e.target.value)}
              placeholder="Size (e.g. L, XL, 1kg)"
              className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
            />
            <input
              value={varColor}
              onChange={(e) => setVarColor(e.target.value)}
              placeholder="Color / Flavor"
              className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
            />
            <input
              value={varPack}
              onChange={(e) => setVarPack(e.target.value)}
              placeholder="Pack (e.g. Box of 12)"
              className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
            />
            <input
              value={varSku}
              onChange={(e) => setVarSku(e.target.value)}
              placeholder="Variant SKU (auto)"
              className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-mono"
            />
            <input
              value={varPrice}
              onChange={(e) => setVarPrice(e.target.value)}
              type="number"
              placeholder={`Rs. ${product.salePrice}`}
              className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
            />
            <input
              value={varStock}
              onChange={(e) => setVarStock(e.target.value)}
              type="number"
              min="0"
              placeholder="Variant stock"
              title="Variant stock quantity"
              className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={addVariantMutation.isPending}
              className="col-span-2 sm:col-span-3 h-9 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground flex items-center justify-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Variant</span>
            </button>
          </form>

          <div className="divide-y divide-border">
            {variants.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">No variants configured for this item.</p>
            ) : (
              variants.map((v) => (
                <div key={v.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-foreground">{v.name}</p>
                    <p className="text-[13px] font-mono text-muted-foreground">
                      SKU: {v.sku} {v.barcode ? `· ${v.barcode}` : ''} · Price: Rs.{' '}
                      {Number(v.salePrice ?? product.salePrice).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeVariantMutation.mutate(v.id)}
                    className="text-destructive hover:bg-destructive/10 p-1.5 rounded-lg"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 2. Serial / IMEI Numbers Registry */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-foreground">Serial / IMEI Tracking Registry</h3>
              <p className="text-xs text-muted-foreground">
                Scan or enter 15-digit IMEIs / serial numbers for mobile phones, batteries, and electronics
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!serialInput.trim()) return;
              addSerialsMutation.mutate();
            }}
            className="space-y-2.5 pt-2 border-t border-border"
          >
            <div className="flex flex-wrap gap-2">
              <input
                value={serialInput}
                onChange={(e) => setSerialInput(e.target.value)}
                placeholder="Scan or paste IMEI / Serial(s), comma-separated..."
                className="h-9 flex-1 min-w-[200px] rounded-xl border border-border bg-background px-3 text-xs font-mono"
              />
              <input
                type="number"
                min="0"
                value={warrantyMonths}
                onChange={(e) => setWarrantyMonths(e.target.value)}
                title="Warranty Months"
                placeholder="12m"
                className="h-9 w-20 rounded-xl border border-border bg-background px-2.5 text-xs"
              />
              <button
                type="submit"
                disabled={addSerialsMutation.isPending}
                className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground"
              >
                {addSerialsMutation.isPending ? 'Adding...' : '+ Register IMEI'}
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-[13px] text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={adjustStockOnSerial}
                onChange={(e) => setAdjustStockOnSerial(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border"
              />
              <span>Automatically increment stock on-hand by registered IMEI count</span>
            </label>
          </form>

          <div className="max-h-56 overflow-y-auto divide-y divide-border pr-1">
            {serials.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">No serial/IMEI numbers registered yet.</p>
            ) : (
              serials.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-2 text-xs">
                  <div>
                    <p className="font-mono font-bold text-foreground">{s.serialNumber}</p>
                    <p className="text-xs text-muted-foreground">Warranty: {s.warrantyMonths} months</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge tone={s.status === 'IN_STOCK' ? 'success' : 'default'}>
                      {s.status}
                    </StatusBadge>
                    {s.status === 'IN_STOCK' && (
                      <button
                        type="button"
                        onClick={() => removeSerialMutation.mutate(s.id)}
                        className="text-destructive hover:bg-destructive/10 p-1 rounded"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <LabelPrintModal
        isOpen={showLabelModal}
        onClose={() => setShowLabelModal(false)}
        initialItems={[
          {
            key: `prod-detail-${productId}`,
            productId,
            name: product.name,
            sku: product.sku,
            barcode: product.barcode,
            salePrice: Number(product.salePrice),
            unit: product.unit,
            taxRate: Number(product.taxRate ?? 0),
            requiresSerial: Boolean(product.requiresSerial || product.trackSerials),
            serialLabel: product.serialLabel || 'IMEI',
            capturedSerials: serials
              .filter((s) => s.status === 'IN_STOCK' || s.status === 'RETURNED')
              .map((s) => s.serialNumber),
            mode: 'SKU',
            copies: Math.max(1, inventory?.available ?? 1),
          },
        ]}
        storeName={user?.activeStore?.name ?? user?.activeBusinessName ?? 'DHARIX RETAIL'}
        scopeId={user?.activeStore?.id ?? user?.activeBusinessId}
        title={`Print Labels — ${product.name}`}
      />
    </PageContainer>
  );
}
