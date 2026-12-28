'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  CreditCard,
  DollarSign,
  FileText,
  Mail,
  MapPin,
  Phone,
  Printer,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { resources } from '@/lib/resources';

export default function SupplierDetailPage({ params }: { params: { id: string } }) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'ledger' | 'deliveries'>('ledger');
  const [showPayModal, setShowPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const supplierQuery = useQuery({
    queryKey: ['supplier', params.id],
    queryFn: () => resources.supplier(params.id),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      resources.recordSupplierPayment({
        supplierId: params.id,
        amount: Number(payAmount),
        paymentMethod: payMethod,
        reference: payReference.trim() || undefined,
        notes: payNotes.trim() || undefined,
        recordAsExpense: true,
      }),
    onSuccess: () => {
      setShowPayModal(false);
      setPayAmount('');
      setPayReference('');
      setPayNotes('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['supplier', params.id] });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      queryClient.invalidateQueries({ queryKey: ['supplier-stats'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      setFormError(err?.response?.data?.message || 'Failed to record supplier payment.');
    },
  });

  if (supplierQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading supplier ledger &amp; delivery records..." />
      </PageContainer>
    );
  }

  if (supplierQuery.isError || !supplierQuery.data) {
    return (
      <PageContainer>
        <ErrorState title="Supplier not found" description="The requested supplier could not be loaded." />
      </PageContainer>
    );
  }

  const supplier = supplierQuery.data;
  const balance = Number(supplier.outstandingBalance);
  const ledgerEntries = supplier.ledgerEntries ?? [];
  const deliveries = supplier.purchaseOrders ?? [];

  return (
    <PageContainer>
      <div className="mb-4">
        <Link
          href="/suppliers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Suppliers Directory</span>
        </Link>
      </div>

      <PageHeader
        title={supplier.name}
        description={supplier.companyName ? `${supplier.companyName} · Registered Vendor` : 'Registered Vendor Profile'}
        eyebrow="Supplier Profile &amp; Statement"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted transition-all"
            >
              <Printer className="h-4 w-4" />
              <span>Print Statement</span>
            </button>
            <button
              onClick={() => {
                setPayAmount(balance > 0 ? String(balance) : '');
                setFormError(null);
                setShowPayModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all active:scale-95"
            >
              <CreditCard className="h-4 w-4" />
              <span>Record Payment</span>
            </button>
          </div>
        }
      />

      {/* Supplier Overview & Balance Banner */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Balance Card */}
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-destructive">
            <span className="text-[13px] font-bold uppercase tracking-wider">Current Outstanding Debt</span>
            <DollarSign className="h-5 w-5" />
          </div>
          <div className="my-3">
            <p className="text-2xl sm:text-3xl font-black text-destructive font-mono">
              Rs. {balance.toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">Payable balance for stock deliveries received</p>
          </div>
          <div className="pt-2 border-t border-destructive/15 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Deliveries Recorded:</span>
            <span className="font-bold text-foreground font-mono">{deliveries.length} orders</span>
          </div>
        </div>

        {/* Contact Info Card */}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-3 shadow-xs">
          <h4 className="font-bold text-xs uppercase text-muted-foreground tracking-wider border-b border-border pb-2">
            Contact &amp; Representative
          </h4>
          <div className="space-y-2 text-xs">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary shrink-0" />
              <span className="font-medium text-foreground">{supplier.companyName || supplier.name}</span>
            </div>
            {supplier.contactPerson && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <span className="font-semibold text-foreground">Rep:</span>
                <span>{supplier.contactPerson}</span>
              </div>
            )}
            {supplier.phone && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="font-mono text-foreground font-semibold">{supplier.phone}</span>
              </div>
            )}
            {supplier.email && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>{supplier.email}</span>
              </div>
            )}
          </div>
        </div>

        {/* Tax & Location Card */}
        <div className="rounded-2xl border border-border bg-card p-5 space-y-3 shadow-xs">
          <h4 className="font-bold text-xs uppercase text-muted-foreground tracking-wider border-b border-border pb-2">
            Tax Registration &amp; Location
          </h4>
          <div className="space-y-2 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
              <span className="text-muted-foreground">NTN:</span>
              <span className="font-mono font-bold text-foreground">{supplier.ntn || 'Not Registered'}</span>
            </div>
            {supplier.strn && (
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="text-muted-foreground">STRN:</span>
                <span className="font-mono font-bold text-foreground">{supplier.strn}</span>
              </div>
            )}
            {supplier.address && (
              <div className="flex items-start gap-2 text-muted-foreground pt-1">
                <MapPin className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                <span className="leading-relaxed">{supplier.address}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs navigation */}
      <div className="mt-8 flex items-center gap-2 border-b border-border pb-px">
        <button
          onClick={() => setActiveTab('ledger')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'ledger'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Statement &amp; Khata Ledger ({ledgerEntries.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('deliveries')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'deliveries'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Truck className="h-4 w-4" />
          <span>GRN Delivery History ({deliveries.length})</span>
        </button>
      </div>

      {/* TAB 1: LEDGER STATEMENT */}
      {activeTab === 'ledger' && (
        <div className="mt-4 rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
          {ledgerEntries.length === 0 ? (
            <div className="p-12 text-center text-xs text-muted-foreground">
              No transactions recorded in this supplier ledger yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-muted/50 font-sans text-[13px] font-bold text-muted-foreground uppercase border-b border-border">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Reference / Notes</th>
                    <th className="py-3 px-4 text-right">Inward Bill (+)</th>
                    <th className="py-3 px-4 text-right">Paid Out (-)</th>
                    <th className="py-3 px-4 text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ledgerEntries.map((entry) => {
                    const amount = Number(entry.amount);
                    const isDebit = amount > 0;
                    return (
                      <tr key={entry.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 text-muted-foreground">
                          {new Date(entry.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 font-sans font-bold">
                          <span
                            className={`px-2 py-0.5 rounded text-xs uppercase ${
                              isDebit
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {entry.type}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-sans">
                          <p className="font-semibold text-foreground">{entry.notes || '—'}</p>
                          {entry.referenceId && (
                            <p className="text-xs font-mono text-muted-foreground">Ref: {entry.referenceId}</p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-amber-600 dark:text-amber-400">
                          {isDebit ? `+Rs. ${amount.toLocaleString()}` : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {!isDebit ? `-Rs. ${Math.abs(amount).toLocaleString()}` : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-black text-foreground text-sm">
                          Rs. {Number(entry.balanceAfter).toLocaleString()}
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

      {/* TAB 2: GRN DELIVERIES */}
      {activeTab === 'deliveries' && (
        <div className="mt-4 space-y-3">
          {deliveries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center text-xs text-muted-foreground">
              No stock delivery orders recorded from this supplier yet.
            </div>
          ) : (
            deliveries.map((order) => (
              <div
                key={order.id}
                className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-sm text-foreground">{order.orderNumber}</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-xs uppercase">
                      {order.status}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Received on {new Date(order.createdAt).toLocaleDateString()}
                  </span>
                </div>

                {/* Items restocked */}
                <div className="space-y-1.5 text-xs">
                  {(order.items ?? []).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between py-1.5 px-3 rounded-xl bg-muted/30 font-mono"
                    >
                      <div>
                        <span className="font-sans font-bold text-foreground">
                          {item.product?.name ?? 'Item'}
                        </span>
                        <span className="text-[13px] text-muted-foreground ml-2">
                          ({item.quantity} pcs × Rs. {Number(item.unitCost).toLocaleString()})
                        </span>
                      </div>
                      <span className="font-black text-foreground">
                        Rs. {Number(item.lineTotal).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between text-xs font-mono">
                  <div className="text-muted-foreground">
                    Paid at reception:{' '}
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                      Rs. {Number(order.paidAmount).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Total Bill: </span>
                    <span className="text-sm font-black text-foreground">
                      Rs. {Number(order.totalAmount).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Record Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-primary" />
                <span>Pay Supplier: {supplier.name}</span>
              </h3>
              <button onClick={() => setShowPayModal(false)} className="text-muted-foreground hover:text-foreground text-sm">
                ✕
              </button>
            </div>

            {formError && <p className="text-xs font-bold text-destructive">{formError}</p>}

            <div className="p-3 rounded-xl bg-muted/40 border border-border flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Current Outstanding Debt:</span>
              <span className="font-mono font-black text-destructive text-sm">
                Rs. {balance.toLocaleString()}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block font-semibold">
                Payment Amount (Rs.) *
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="e.g. 5000.00"
                  className="mt-1 w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block font-semibold">
                  Payment Method
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="mt-1 w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  >
                    <option value="cash">💵 Cash (Shop Drawer)</option>
                    <option value="bank">🏦 Bank Transfer / Raast</option>
                    <option value="easypaisa">📱 EasyPaisa</option>
                    <option value="jazzcash">📱 JazzCash</option>
                    <option value="cheque">📝 Cheque</option>
                  </select>
                </label>

                <label className="block font-semibold">
                  Reference
                  <input
                    value={payReference}
                    onChange={(e) => setPayReference(e.target.value)}
                    placeholder="e.g. Raast #9182"
                    className="mt-1 w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
                  />
                </label>
              </div>

              <label className="block font-semibold">
                Notes
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="e.g. Clearance of oil shipment"
                  className="mt-1 w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setShowPayModal(false)}
                className="px-3.5 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={payMutation.isPending || Number(payAmount) <= 0}
                onClick={() => payMutation.mutate()}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-xs hover:bg-primary/90 disabled:opacity-50"
              >
                {payMutation.isPending ? 'Processing...' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
