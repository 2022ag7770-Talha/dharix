'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Barcode,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  DollarSign,
  FileText,
  PackagePlus,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AccessNotGrantedBanner } from '@/components/auth/permission-guard';
import { ExportToolbar, escapePrintHtml, openBrandedPrintDocument } from '@/components/export/export-toolbar';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { LabelPrintModal, type LabelQueueItem } from '@/components/labels/label-print-modal';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { CreatePoModal, PoPrintSheetModal } from '@/components/suppliers/create-po-modal';
import { GrnReceiveModal } from '@/components/suppliers/grn-receive-modal';
import { printRtvDebitNote, RtvReturnModal } from '@/components/suppliers/rtv-return-modal';
import { useAuth } from '@/contexts/auth-context';
import {
  resources,
  type GrnRecord,
  type PurchaseOrderRecord,
  type SupplierRecord,
} from '@/lib/resources';

type SuppliersSubTab = 'directory' | 'purchase-orders' | 'grns' | 'rtvs';

export default function SuppliersPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSalesperson = user?.storeRole === 'SALESPERSON';

  const [activeTab, setActiveTab] = useState<SuppliersSubTab>('directory');
  const [search, setSearch] = useState('');
  const [filterHasBalance, setFilterHasBalance] = useState(false);

  // Modals state
  const [showAddSupplierModal, setShowAddSupplierModal] = useState(false);
  const [showCreatePoModal, setShowCreatePoModal] = useState(false);
  const [showGrnModal, setShowGrnModal] = useState(false);
  const [showRtvModal, setShowRtvModal] = useState(false);
  const [poForGrn, setPoForGrn] = useState<PurchaseOrderRecord | null>(null);
  const [poForPrint, setPoForPrint] = useState<PurchaseOrderRecord | null>(null);
  const [labelPrintQueue, setLabelPrintQueue] = useState<LabelQueueItem[] | null>(null);
  const [labelPrintTitle, setLabelPrintTitle] = useState('Print Batch Labels');
  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedSupplierForPay, setSelectedSupplierForPay] = useState<SupplierRecord | null>(null);

  // Add Supplier form state
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newContactPerson, setNewContactPerson] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newNtnStrn, setNewNtnStrn] = useState('');
  const [newPaymentTermsDays, setNewPaymentTermsDays] = useState('0');
  const [newOpeningBalance, setNewOpeningBalance] = useState('');

  // Payment form state
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('CASH');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Queries (disabled for SALESPERSON)
  const suppliersQuery = useQuery({
    queryKey: ['suppliers', search, filterHasBalance],
    queryFn: () => resources.suppliers(search, filterHasBalance),
    enabled: !isSalesperson,
  });

  const statsQuery = useQuery({
    queryKey: ['supplier-stats'],
    queryFn: resources.supplierStats,
    enabled: !isSalesperson,
  });

  const purchaseOrdersQuery = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: () => resources.purchaseOrders(),
    enabled: !isSalesperson,
  });

  const grnsQuery = useQuery({
    queryKey: ['grns'],
    queryFn: resources.grns,
    enabled: !isSalesperson,
  });

  const rtvsQuery = useQuery({
    queryKey: ['rtvs'],
    queryFn: resources.rtvs,
    enabled: !isSalesperson,
  });

  const productsQuery = useQuery({
    queryKey: ['all-products-for-procurement'],
    queryFn: () => resources.products(undefined, 1),
    enabled: !isSalesperson,
  });

  const storesQuery = useQuery({
    queryKey: ['stores-for-procurement'],
    queryFn: resources.stores,
    enabled: !isSalesperson,
  });

  // Mutations
  const createSupplierMutation = useMutation({
    mutationFn: () =>
      resources.createSupplier({
        name: newSupplierName.trim(),
        companyName: newCompanyName.trim() || undefined,
        contactPerson: newContactPerson.trim() || undefined,
        phone: newPhone.trim() || undefined,
        email: newEmail.trim() || undefined,
        address: newAddress.trim() || undefined,
        ntnStrn: newNtnStrn.trim() || undefined,
        paymentTermsDays: Math.max(0, Math.floor(Number(newPaymentTermsDays || 0))),
        openingBalance: Math.max(0, Number(newOpeningBalance || 0)),
      }),
    onSuccess: () => {
      setShowAddSupplierModal(false);
      setNewSupplierName('');
      setNewCompanyName('');
      setNewContactPerson('');
      setNewPhone('');
      setNewEmail('');
      setNewAddress('');
      setNewNtnStrn('');
      setNewPaymentTermsDays('0');
      setNewOpeningBalance('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-stats'] });
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      setFormError(err?.response?.data?.message || 'Failed to create supplier.');
    },
  });

  const updatePoStatusMutation = useMutation({
    mutationFn: ({ poId, status }: { poId: string; status: 'DRAFT' | 'ORDERED' | 'CANCELLED' }) =>
      resources.updatePurchaseOrderStatus(poId, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-stats'] });
    },
  });

  const paySupplierMutation = useMutation({
    mutationFn: () => {
      if (!selectedSupplierForPay) throw new Error('No supplier selected');
      return resources.recordSupplierPayment({
        supplierId: selectedSupplierForPay.id,
        amount: Number(payAmount),
        paymentMethod: payMethod,
        reference: payReference.trim() || undefined,
        notes: payNotes.trim() || undefined,
        recordAsExpense: true,
      });
    },
    onSuccess: () => {
      setShowPayModal(false);
      setSelectedSupplierForPay(null);
      setPayAmount('');
      setPayReference('');
      setPayNotes('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-stats'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      setFormError(err?.response?.data?.message || 'Failed to record supplier payment.');
    },
  });

  if (isSalesperson) {
    return (
      <PageContainer>
        <AccessNotGrantedBanner message="Access not granted for this user. Contact the Store Owner or Manager to request permission." />
      </PageContainer>
    );
  }

  if (suppliersQuery.isLoading && !suppliersQuery.data) {
    return (
      <PageContainer>
        <LoadingState label="Loading suppliers, purchase orders, and GRN ledger..." />
      </PageContainer>
    );
  }

  if (suppliersQuery.isError) {
    return (
      <PageContainer>
        <ErrorState title="Could not load suppliers" description="Check network connection and try again." />
      </PageContainer>
    );
  }

  const suppliers = suppliersQuery.data ?? [];
  const stats = statsQuery.data;
  const purchaseOrders = purchaseOrdersQuery.data ?? [];
  const grns = grnsQuery.data ?? [];
  const products = productsQuery.data?.items ?? [];
  const stores = storesQuery.data?.stores ?? user?.stores ?? [];

  const openGrnBatchLabels = (grn: GrnRecord) => {
    const queueItems: LabelQueueItem[] = grn.items.map((item) => {
      const catalogProd = products.find((p) => p.id === item.productId);
      const isSerial = Boolean(item.product.requiresSerial || (item.capturedSerials?.length ?? 0) > 0);
      const resolvedPrice =
        item.sellingPriceUpdate !== null && item.sellingPriceUpdate !== undefined && item.sellingPriceUpdate > 0
          ? item.sellingPriceUpdate
          : Number(item.product.salePrice ?? catalogProd?.salePrice ?? item.unitCost);

      return {
        key: `grn-${grn.id}-${item.id}`,
        productId: item.productId,
        name: item.product.name,
        sku: item.product.sku,
        barcode: item.product.barcode ?? catalogProd?.barcode ?? null,
        salePrice: resolvedPrice,
        unit: item.product.unit ?? catalogProd?.unit ?? 'pcs',
        taxRate: Number(item.product.taxRate ?? catalogProd?.taxRate ?? 0),
        requiresSerial: isSerial,
        serialLabel: item.product.serialLabel ?? catalogProd?.serialLabel ?? 'IMEI',
        capturedSerials: item.capturedSerials ?? [],
        mode: isSerial && (item.capturedSerials?.length ?? 0) > 0 ? 'SERIAL' : 'SKU',
        copies: item.quantityReceived,
      };
    });
    setLabelPrintTitle(`Batch Labels — ${grn.grnNumber} (${grn.supplier.name})`);
    setLabelPrintQueue(queueItems);
  };

  const poStatusBadge = (status: string) => {
    switch (status) {
      case 'ORDERED':
        return 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20';
      case 'PARTIALLY_RECEIVED':
        return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20';
      case 'RECEIVED':
        return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20';
      case 'CANCELLED':
        return 'bg-destructive/10 text-destructive border-destructive/20';
      default:
        return 'bg-muted text-muted-foreground border-border';
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Suppliers, Purchase Orders &amp; GRN Ledger"
        description="Manage wholesale vendors, issue Purchase Orders, receive stock with Bulk IMEI scanning, and track supplier payables."
        eyebrow="Procurement &amp; Payables"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportToolbar
              reportTitle="Purchase Orders, GRNs & Supplier Payables"
              filePrefix="Purchase_History_Report"
              dateRangeLabel={`${purchaseOrders.length} POs · ${grns.length} GRNs`}
              columns={[
                { key: 'grnNumber', label: 'GRN #' },
                { key: 'receivedAt', label: 'Received Date' },
                { key: 'supplier', label: 'Supplier' },
                { key: 'invoiceRef', label: 'Vendor Invoice Ref' },
                { key: 'itemsCount', label: 'Line Items', align: 'center' },
                { key: 'totalCost', label: 'Total Cost (Rs.)', align: 'right' },
                { key: 'amountPaid', label: 'Paid (Rs.)', align: 'right' },
                { key: 'paymentStatus', label: 'Payment Status' },
                { key: 'imeis', label: 'Captured IMEIs / Serials' },
              ]}
              rows={grns.map((g) => ({
                grnNumber: g.grnNumber,
                receivedAt: new Date(g.receivedAt).toLocaleDateString(),
                supplier: g.supplier.name,
                invoiceRef: g.supplierInvoiceRef || '—',
                itemsCount: g.items.length,
                totalCost: Number(g.totalReceivedCost ?? 0),
                amountPaid: Number(g.amountPaid ?? 0),
                paymentStatus: g.paymentStatus,
                imeis: g.items.flatMap((i) => i.capturedSerials ?? []).join(', ') || '—',
              }))}
              extraSheets={[
                {
                  name: 'Purchase_Orders',
                  columns: [
                    { key: 'poNumber', label: 'PO #' },
                    { key: 'orderDate', label: 'Order Date' },
                    { key: 'supplier', label: 'Supplier' },
                    { key: 'status', label: 'Status' },
                    { key: 'totalAmount', label: 'Total (Rs.)', align: 'right' },
                  ],
                  rows: purchaseOrders.map((po) => ({
                    poNumber: po.poNumber,
                    orderDate: new Date(po.orderDate).toLocaleDateString(),
                    supplier: po.supplier.name,
                    status: po.status,
                    totalAmount: Number(po.totalAmount ?? 0),
                  })),
                },
                {
                  name: 'Supplier_Balances',
                  columns: [
                    { key: 'name', label: 'Supplier Name' },
                    { key: 'phone', label: 'Phone' },
                    { key: 'payableBalance', label: 'Payable Balance (Rs.)', align: 'right' },
                  ],
                  rows: suppliers.map((s) => ({
                    name: s.name,
                    phone: s.phone || '—',
                    payableBalance: Number(s.payableBalance ?? 0),
                  })),
                },
              ]}
              summaryKpis={[
                { label: 'Total Suppliers', value: String(suppliers.length) },
                { label: 'Purchase Orders', value: String(purchaseOrders.length) },
                { label: 'GRN Receipts', value: String(grns.length) },
                {
                  label: 'Total Payable (Rs.)',
                  value: `Rs. ${Number(stats?.totalPayables ?? 0).toLocaleString()}`,
                },
              ]}
            />
            <button
              type="button"
              onClick={() => {
                setPoForGrn(null);
                setShowGrnModal(true);
              }}
              data-testid="open-grn-modal-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all active:scale-95"
            >
              <PackagePlus className="h-4 w-4" />
              <span>Receive Stock (GRN)</span>
            </button>
            <button
              type="button"
              onClick={() => setShowRtvModal(true)}
              data-testid="open-rtv-modal-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 transition-all active:scale-95"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Return to Vendor (RTV)</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreatePoModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-all active:scale-95"
            >
              <FileText className="h-4 w-4" />
              <span>New Purchase Order</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setShowAddSupplierModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted transition-all active:scale-95"
            >
              <Plus className="h-4 w-4" />
              <span>Add Supplier</span>
            </button>
          </div>
        }
      />

      {/* 4 Summary KPI Cards */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-4 space-y-1">
          <div className="flex items-center justify-between text-destructive">
            <span className="text-[13px] font-bold uppercase tracking-wider">Total Payables Due</span>
            <DollarSign className="h-4 w-4" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-destructive font-mono">
            Rs. {Number(stats?.totalPayables ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">Unpaid credit owed to suppliers</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[13px] font-bold uppercase tracking-wider">Active Suppliers</span>
            <Building2 className="h-4 w-4 text-primary" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-foreground">
            {stats?.activeSuppliersCount ?? suppliers.length}
          </p>
          <p className="text-xs text-muted-foreground">
            {stats?.withPayablesCount ?? 0} vendor(s) with open balance
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[13px] font-bold uppercase tracking-wider">Open Purchase Orders</span>
            <FileText className="h-4 w-4 text-blue-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400">
            {stats?.openPoCount ??
              purchaseOrders.filter((p) => p.status === 'ORDERED' || p.status === 'PARTIALLY_RECEIVED').length}
          </p>
          <p className="text-xs text-muted-foreground">Awaiting full or partial stock delivery</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[13px] font-bold uppercase tracking-wider">GRN Deliveries (Month)</span>
            <Truck className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-foreground">
            {stats?.monthlyDeliveriesCount ?? grns.length}
          </p>
          <p className="text-xs text-muted-foreground">Goods received notes posted this month</p>
        </div>
      </div>

      {/* Sub-Tabs Navigation (Unified Floating Pill Track) */}
      <div className="mt-6 dharix-tab-track">
        {(
          [
            { key: 'directory', label: `Suppliers Directory (${suppliers.length})`, icon: Building2 },
            { key: 'purchase-orders', label: `Purchase Orders (${purchaseOrders.length})`, icon: FileText },
            { key: 'grns', label: `Goods Received (GRN) (${grns.length})`, icon: ClipboardCheck },
            { key: 'rtvs', label: `Returns to Vendor (RTV) (${(rtvsQuery.data ?? []).length})`, icon: RotateCcw },
          ] as Array<{ key: SuppliersSubTab; label: string; icon: typeof Building2 }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 ${
                active ? 'dharix-tab-active' : 'dharix-tab-idle'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SUPPLIERS DIRECTORY */}
      {activeTab === 'directory' && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search suppliers by name, company, or phone..."
                className="w-full h-9 rounded-xl border border-border bg-background pl-9 pr-3 text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterHasBalance(false)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  !filterHasBalance
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'border border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                All Suppliers ({suppliers.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterHasBalance(true)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  filterHasBalance
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'border border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                Only With Payables
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
            {suppliers.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Building2 className="h-10 w-10 text-muted-foreground mx-auto" />
                <h3 className="font-bold text-sm text-foreground">No suppliers found</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Add your distributors and suppliers to issue Purchase Orders and track vendor payables.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddSupplierModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add First Supplier</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/50 text-[13px] font-bold text-muted-foreground uppercase border-b border-border">
                    <tr>
                      <th className="py-3 px-4">Supplier / Vendor</th>
                      <th className="py-3 px-4">Contact Person</th>
                      <th className="py-3 px-4">Phone / Address</th>
                      <th className="py-3 px-4">Tax ID &amp; Terms</th>
                      <th className="py-3 px-4 text-center">POs / GRNs</th>
                      <th className="py-3 px-4 text-right">Payable Balance</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {suppliers.map((supplier) => {
                      const bal = Number(supplier.payableBalance ?? supplier.outstandingBalance ?? 0);
                      return (
                        <tr key={supplier.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-3.5 px-4">
                            <Link
                              href={`/suppliers/${supplier.id}`}
                              className="font-bold text-foreground hover:text-primary transition-colors block text-sm"
                            >
                              {supplier.name}
                            </Link>
                            {supplier.companyName && (
                              <span className="text-[13px] text-muted-foreground">{supplier.companyName}</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-muted-foreground">
                            {supplier.contactPerson || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-muted-foreground">
                            {supplier.phone && (
                              <div className="flex items-center gap-1 font-medium text-foreground">
                                <Phone className="h-3 w-3 text-muted-foreground" />
                                <span>{supplier.phone}</span>
                              </div>
                            )}
                            {supplier.address && (
                              <p className="text-xs truncate max-w-[200px] mt-0.5">{supplier.address}</p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-[13px] text-muted-foreground">
                            <div>{supplier.ntnStrn || supplier.ntn || 'No NTN/STRN'}</div>
                            <span className="inline-block mt-0.5 rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                              Terms: {supplier.paymentTermsDays ? `Net ${supplier.paymentTermsDays}d` : 'Cash / COD'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="font-mono font-bold text-foreground">
                              {supplier._count?.purchaseOrders ?? 0} PO / {supplier._count?.goodsReceivedNotes ?? 0} GRN
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <span
                              className={`font-mono font-black text-sm ${
                                bal > 0 ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              Rs. {bal.toLocaleString()}
                            </span>
                            {bal === 0 && (
                              <div className="flex items-center justify-end gap-0.5 text-xs text-emerald-600">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Settled</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSupplierForPay(supplier);
                                  setPayAmount(bal > 0 ? String(bal) : '');
                                  setPayMethod('CASH');
                                  setFormError(null);
                                  setShowPayModal(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[13px] font-bold text-primary hover:bg-primary/20"
                              >
                                <CreditCard className="h-3 w-3" />
                                <span>Pay</span>
                              </button>
                              <Link
                                href={`/suppliers/${supplier.id}`}
                                className="rounded-lg border border-border bg-background px-2.5 py-1 text-[13px] font-bold text-foreground hover:bg-muted"
                              >
                                Ledger
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PURCHASE ORDERS */}
      {activeTab === 'purchase-orders' && (
        <div className="mt-4 rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
          {purchaseOrders.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <FileText className="h-10 w-10 text-muted-foreground mx-auto" />
              <h3 className="font-bold text-sm text-foreground">No Purchase Orders yet</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Create a formal Purchase Order to replenish branch inventory and receive deliveries via GRN.
              </p>
              <button
                type="button"
                onClick={() => setShowCreatePoModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                <span>Create Purchase Order</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-[13px] font-bold text-muted-foreground uppercase border-b border-border">
                  <tr>
                    <th className="py-3 px-4">PO Number</th>
                    <th className="py-3 px-4">Supplier &amp; Branch</th>
                    <th className="py-3 px-4">Dates</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-center">Delivery Progress</th>
                    <th className="py-3 px-4 text-right">Total (Rs.)</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {purchaseOrders.map((po) => {
                    const orderedTotal = po.items.reduce((s, i) => s + i.orderedQty, 0);
                    const receivedTotal = po.items.reduce((s, i) => s + i.receivedQty, 0);
                    const canReceive = po.status === 'ORDERED' || po.status === 'PARTIALLY_RECEIVED';

                    return (
                      <tr key={po.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="font-mono font-black text-foreground">{po.poNumber}</span>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {po.items.length} item(s)
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-foreground">{po.supplier.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {po.store ? `${po.store.name} (${po.store.city})` : 'Main Branch'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-[13px] text-muted-foreground">
                          <div>Ordered: {new Date(po.orderDate).toLocaleDateString()}</div>
                          {po.expectedDeliveryDate && (
                            <div className="text-xs">
                              ETA: {new Date(po.expectedDeliveryDate).toLocaleDateString()}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-black uppercase ${poStatusBadge(
                              po.status,
                            )}`}
                          >
                            {po.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="font-mono font-bold text-foreground">
                            {receivedTotal} / {orderedTotal} pcs
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-black text-foreground">
                          Rs. {po.totalAmount.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {po.status === 'DRAFT' && (
                              <button
                                type="button"
                                disabled={updatePoStatusMutation.isPending}
                                onClick={() =>
                                  updatePoStatusMutation.mutate({ poId: po.id, status: 'ORDERED' })
                                }
                                className="rounded-lg bg-blue-600 px-2.5 py-1 text-[13px] font-bold text-white hover:bg-blue-700"
                              >
                                Mark Ordered
                              </button>
                            )}
                            {canReceive && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPoForGrn(po);
                                  setShowGrnModal(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[13px] font-bold text-primary-foreground hover:bg-primary/90"
                              >
                                <PackagePlus className="h-3 w-3" />
                                <span>Receive GRN</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPoForPrint(po)}
                              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-[13px] font-bold text-foreground hover:bg-muted"
                              title="Print / Export PO Summary"
                            >
                              <Printer className="h-3 w-3" />
                              <span>Print</span>
                            </button>
                            {(po.status === 'DRAFT' || po.status === 'ORDERED') && (
                              <button
                                type="button"
                                disabled={updatePoStatusMutation.isPending}
                                onClick={() =>
                                  updatePoStatusMutation.mutate({ poId: po.id, status: 'CANCELLED' })
                                }
                                className="rounded-lg border border-destructive/30 px-2 py-1 text-[13px] font-bold text-destructive hover:bg-destructive/10"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: GOODS RECEIVED NOTES (GRN) */}
      {activeTab === 'grns' && (
        <div className="mt-4 rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
          {grns.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <ClipboardCheck className="h-10 w-10 text-muted-foreground mx-auto" />
              <h3 className="font-bold text-sm text-foreground">No Goods Received Notes yet</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Receive stock against an open Purchase Order or use Quick Stock Intake to record supplier deliveries.
              </p>
              <button
                type="button"
                onClick={() => {
                  setPoForGrn(null);
                  setShowGrnModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
              >
                <PackagePlus className="h-4 w-4" />
                <span>Receive First GRN</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-[13px] font-bold text-muted-foreground uppercase border-b border-border">
                  <tr>
                    <th className="py-3 px-4">GRN # &amp; Date</th>
                    <th className="py-3 px-4">Supplier &amp; Invoice Ref</th>
                    <th className="py-3 px-4">Linked PO / Branch</th>
                    <th className="py-3 px-4">Items &amp; Serials</th>
                    <th className="py-3 px-4">Payment</th>
                    <th className="py-3 px-4 text-right">Received Cost</th>
                    <th className="py-3 px-4 text-right">Labels</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {grns.map((grn) => {
                    const serialCount = grn.items.reduce((s, i) => s + (i.capturedSerials?.length ?? 0), 0);
                    return (
                      <tr key={grn.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="font-mono font-black text-foreground">{grn.grnNumber}</span>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {new Date(grn.receivedAt).toLocaleString()}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-foreground">{grn.supplier.name}</p>
                          {grn.supplierInvoiceRef && (
                            <p className="text-xs font-mono text-muted-foreground">
                              Inv: {grn.supplierInvoiceRef}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-[13px] text-muted-foreground">
                          <div className="font-mono font-semibold text-foreground">
                            {grn.purchaseOrder?.poNumber || grn.purchaseOrder?.orderNumber || 'Direct Intake'}
                          </div>
                          <div className="text-xs">
                            {grn.store ? `${grn.store.name} (${grn.store.city})` : 'Main Branch'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5">
                            {grn.items.map((item) => (
                              <div key={item.id} className="text-[13px] text-foreground">
                                <span className="font-bold">{item.quantityReceived}×</span> {item.product.name}{' '}
                                <span className="font-mono text-muted-foreground">
                                  @ Rs. {item.unitCost.toLocaleString()}
                                </span>
                              </div>
                            ))}
                            {serialCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded bg-blue-500/10 px-1.5 py-0.5 text-xs font-bold text-blue-600 dark:text-blue-400">
                                <Barcode className="h-3 w-3" />
                                {serialCount} IMEI/Serial(s) registered
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2 py-0.5 text-xs font-bold uppercase">
                            {grn.paymentStatus.replace('_', ' ')}
                          </span>
                          <p className="text-xs font-mono text-muted-foreground mt-0.5">
                            Paid: Rs. {grn.amountPaid.toLocaleString()}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-black text-foreground">
                          Rs. {grn.totalReceivedCost.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const allImeis = grn.items.flatMap((it) =>
                                  (it.capturedSerials ?? []).map((sn) => ({ product: it.product.name, serial: sn })),
                                );
                                const rowsHtml = grn.items
                                  .map(
                                    (it, idx) =>
                                      `<tr><td>${idx + 1}</td><td>${escapePrintHtml(it.product.name)}</td><td style="text-align:center">${it.quantityReceived}</td><td style="text-align:right">Rs. ${Number(it.unitCost).toLocaleString()}</td><td style="text-align:right">Rs. ${(it.quantityReceived * Number(it.unitCost)).toLocaleString()}</td></tr>`,
                                  )
                                  .join('');
                                const imeiHtml =
                                  allImeis.length > 0
                                    ? `<div class="imei-box"><div class="imei-title">Scanned IMEI / Serial Number Checklist (${allImeis.length} Units)</div><div class="imei-grid">${allImeis
                                        .map((x) => `<div>☐ ${escapePrintHtml(x.serial)} <span style="color:#64748b">(${escapePrintHtml(x.product.slice(0, 18))})</span></div>`)
                                        .join('')}</div></div>`
                                    : '';
                                openBrandedPrintDocument({
                                  title: `Goods Received Note (GRN) — ${grn.grnNumber}`,
                                  subtitle: `Supplier: ${grn.supplier.name}`,
                                  storeName: grn.store?.name || user?.activeStore?.displayName || user?.activeStore?.name || 'Dharix Retail',
                                  branchLine: grn.store ? `${grn.store.name} (${grn.store.city})` : undefined,
                                  primaryColor: user?.activeStore?.primaryColor || '#0B1E3B',
                                  paper: 'A4_PORTRAIT',
                                  metaLeft: [
                                    { label: 'GRN #', value: grn.grnNumber },
                                    { label: 'Supplier', value: grn.supplier.name },
                                    { label: 'Vendor Invoice Ref', value: grn.supplierInvoiceRef || '—' },
                                  ],
                                  metaRight: [
                                    { label: 'Received Date', value: new Date(grn.receivedAt).toLocaleString() },
                                    { label: 'Linked PO', value: grn.purchaseOrder?.poNumber || grn.purchaseOrder?.orderNumber || 'Direct Intake' },
                                    { label: 'Payment Status', value: `${grn.paymentStatus.replace(/_/g, ' ')} (Paid: Rs. ${grn.amountPaid.toLocaleString()})` },
                                  ],
                                  bodyHtml: `<table><thead><tr><th>#</th><th>Item Description</th><th style="text-align:center">Qty Received</th><th style="text-align:right">Unit Cost</th><th style="text-align:right">Line Total</th></tr></thead><tbody>${rowsHtml}</tbody><tfoot><tr><td colspan="4" style="text-align:right">TOTAL RECEIVED COST</td><td style="text-align:right">Rs. ${grn.totalReceivedCost.toLocaleString()}</td></tr></tfoot></table>${imeiHtml}<div class="sig-row"><div class="sig">Received &amp; Verified By</div><div class="sig">Supplier Representative</div><div class="sig">Store Manager Approval</div></div>`,
                                  footerNote: `GRN Voucher ${grn.grnNumber} · ${allImeis.length} IMEIs captured`,
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[13px] font-bold text-foreground hover:bg-muted transition-colors"
                              title="Download / Print Branded A4 GRN Voucher with Scanned IMEI Checklist"
                            >
                              <FileText className="h-3 w-3" />
                              <span>A4 Voucher</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openGrnBatchLabels(grn)}
                              className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[13px] font-bold text-primary hover:bg-primary/20 transition-colors"
                            >
                              <Printer className="h-3 w-3" />
                              <span>Print Batch Labels</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: RETURNS TO VENDOR (RTV) */}
      {activeTab === 'rtvs' && (
        <div className="mt-4 space-y-4">
          {(rtvsQuery.data ?? []).length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-2">
              <RotateCcw className="h-8 w-8 text-muted-foreground mx-auto" />
              <h3 className="text-sm font-black text-foreground">No Supplier Returns (RTV) Recorded Yet</h3>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Return defective, damaged, or excess stock to vendors (one by one or via bulk CSV/Excel upload) and generate printable A4 RTV Debit Notes.
              </p>
              <button
                type="button"
                onClick={() => setShowRtvModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground mt-2"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Create First RTV Return</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card shadow-sm overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-xs font-bold uppercase text-muted-foreground">
                    <th className="px-4 py-3">RTV Debit Note #</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Items &amp; Serials</th>
                    <th className="px-4 py-3">Reason / Settlement</th>
                    <th className="px-4 py-3 text-right">Debit Amount</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {(rtvsQuery.data ?? []).map((rtv) => {
                    const serials = rtv.items.flatMap((i) => i.returnedSerials ?? []);
                    return (
                      <tr key={rtv.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-mono font-black text-foreground">{rtv.rtvNumber}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {new Date(rtv.returnedAt).toLocaleString()}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-bold text-foreground">{rtv.supplier.name}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-foreground">
                            {rtv.items.length} line(s) · {rtv.items.reduce((s, i) => s + i.quantityReturned, 0)} unit(s)
                          </div>
                          {serials.length > 0 && (
                            <div className="text-[11px] font-mono text-[#1D4ED8] mt-0.5">
                              IMEIs: {serials.slice(0, 3).join(', ')}
                              {serials.length > 3 ? ` +${serials.length - 3}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            {rtv.reason.replace(/_/g, ' ')}
                          </span>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {rtv.settlementType.replace(/_/g, ' ')}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-black text-foreground">
                          Rs. {Number(rtv.totalDebitAmount).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              printRtvDebitNote(
                                rtv,
                                user?.activeStore?.displayName || user?.activeStore?.name,
                                user?.activeStore?.address || '',
                                user?.activeStore?.phone || '',
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-bold hover:bg-muted"
                          >
                            <Printer className="h-3 w-3" />
                            <span>A4 Debit Note</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: RETURN TO VENDOR (RTV) */}
      <RtvReturnModal
        isOpen={showRtvModal}
        onClose={() => setShowRtvModal(false)}
        suppliers={suppliers}
        products={products}
        stores={stores}
        activeStoreId={user?.activeStore?.id}
      />

      {/* MODAL: CREATE PURCHASE ORDER */}
      <CreatePoModal
        isOpen={showCreatePoModal}
        onClose={() => setShowCreatePoModal(false)}
        suppliers={suppliers}
        products={products}
        stores={stores}
        activeStoreId={user?.activeStore?.id}
      />

      {/* MODAL: PRINT PO SHEET */}
      <PoPrintSheetModal po={poForPrint} onClose={() => setPoForPrint(null)} />

      {/* MODAL: RECEIVE STOCK (GRN + BULK IMEI SCANNER) */}
      <GrnReceiveModal
        isOpen={showGrnModal}
        onClose={() => {
          setShowGrnModal(false);
          setPoForGrn(null);
        }}
        onGrnCompletedAndPrint={(items, grnNumber) => {
          setLabelPrintTitle(`Batch Labels — ${grnNumber}`);
          setLabelPrintQueue(items);
        }}
        initialPurchaseOrder={poForGrn}
        suppliers={suppliers}
        products={products}
        stores={stores}
        activeStoreId={user?.activeStore?.id}
      />

      {/* MODAL: PRINT BATCH LABELS (THERMAL / A4 / SHELF TAGS) */}
      <LabelPrintModal
        isOpen={Boolean(labelPrintQueue)}
        onClose={() => setLabelPrintQueue(null)}
        initialItems={labelPrintQueue ?? []}
        catalogProducts={products}
        storeName={user?.activeStore?.name ?? user?.activeBusinessName ?? 'DHARIX RETAIL'}
        scopeId={user?.activeStore?.id ?? user?.activeBusinessId}
        title={labelPrintTitle}
      />

      {/* MODAL: ADD SUPPLIER */}
      {showAddSupplierModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setShowAddSupplierModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-black text-foreground">Add Wholesale Supplier</h3>
              <button
                type="button"
                onClick={() => setShowAddSupplierModal(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {formError && (
              <div className="rounded-xl bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive font-semibold">
                {formError}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createSupplierMutation.mutate();
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">Supplier Name *</label>
                  <input
                    required
                    value={newSupplierName}
                    onChange={(e) => setNewSupplierName(e.target.value)}
                    placeholder="e.g. Al-Fatah Mobile Distributors"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">Company Name</label>
                  <input
                    value={newCompanyName}
                    onChange={(e) => setNewCompanyName(e.target.value)}
                    placeholder="Optional corporate name"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">Contact Person</label>
                  <input
                    value={newContactPerson}
                    onChange={(e) => setNewContactPerson(e.target.value)}
                    placeholder="e.g. Kamran Siddiqui"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">Phone</label>
                  <input
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="0300-1234567"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">Email</label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="orders@supplier.pk"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">Address</label>
                  <input
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    placeholder="Market / Warehouse address"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-muted-foreground">NTN / STRN</label>
                  <input
                    value={newNtnStrn}
                    onChange={(e) => setNewNtnStrn(e.target.value)}
                    placeholder="Optional tax ID"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Terms (Days)</label>
                    <input
                      type="number"
                      min="0"
                      value={newPaymentTermsDays}
                      onChange={(e) => setNewPaymentTermsDays(e.target.value)}
                      className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">Opening Due</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={newOpeningBalance}
                      onChange={(e) => setNewOpeningBalance(e.target.value)}
                      placeholder="0"
                      className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddSupplierModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSupplierMutation.isPending}
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground"
                >
                  {createSupplierMutation.isPending ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RECORD SUPPLIER PAYMENT */}
      {showPayModal && selectedSupplierForPay && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setShowPayModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black text-foreground">Record Supplier Payment</h3>
                <p className="text-[13px] text-muted-foreground">
                  {selectedSupplierForPay.name} · Due: Rs.{' '}
                  {Number(
                    selectedSupplierForPay.payableBalance ?? selectedSupplierForPay.outstandingBalance ?? 0,
                  ).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPayModal(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {formError && (
              <div className="rounded-xl bg-destructive/10 border border-destructive/20 p-3 text-xs text-destructive font-semibold">
                {formError}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                paySupplierMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted-foreground">Payment Amount (Rs.) *</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={payAmount}
                  onWheel={(e) => (e.target as HTMLInputElement).blur()}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted-foreground">Payment Channel</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'CASH', label: 'Cash' },
                    { id: 'BANK_RAAST', label: 'Bank / Raast' },
                    { id: 'EASYPAISA', label: 'EasyPaisa' },
                    { id: 'JAZZCASH', label: 'JazzCash' },
                  ].map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setPayMethod(ch.id)}
                      className={`h-8 rounded-lg border text-xs font-bold transition-colors ${
                        payMethod === ch.id
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                  Transaction Reference / Cheque #
                </label>
                <input
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  placeholder="Optional bank/mobile wallet ref"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted-foreground">Notes</label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="e.g. Clearing invoice AFMD-8841"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPayModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paySupplierMutation.isPending || !payAmount}
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground"
                >
                  {paySupplierMutation.isPending ? 'Recording...' : 'Confirm Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
