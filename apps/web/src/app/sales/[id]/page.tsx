'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Receipt, RotateCcw, Ban } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { resources } from '@/lib/resources';

export default function SaleDetailPage({ params }: { params: { id: string } }) {
  const queryClient = useQueryClient();
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('Customer return / exchange');
  const [actionError, setActionError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['sale', params.id],
    queryFn: () => resources.sale(params.id),
  });

  const returnMutation = useMutation({
    mutationFn: () => {
      const itemsToReturn = Object.entries(returnQuantities)
        .filter(([, qty]) => qty > 0)
        .map(([productId, quantity]) => ({ productId, quantity }));

      return resources.returnSale(params.id, {
        items: itemsToReturn.length > 0 ? itemsToReturn : undefined,
        reason: returnReason || 'Customer return',
      });
    },
    onSuccess: () => {
      setShowReturnModal(false);
      setReturnQuantities({});
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['sale', params.id] });
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setActionError(err?.response?.data?.message || err?.message || 'Failed to process return');
    },
  });

  const voidMutation = useMutation({
    mutationFn: (reason: string) => resources.voidSale(params.id, reason),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['sale', params.id] });
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setActionError(err?.response?.data?.message || err?.message || 'Failed to void sale');
    },
  });

  if (query.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading sale details..." />
      </PageContainer>
    );
  }

  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorState description="This sale transaction could not be loaded." />
      </PageContainer>
    );
  }

  const sale = query.data;
  const canReturnOrVoid = sale.status !== 'VOID' && sale.status !== 'RETURNED';

  return (
    <PageContainer>
      <div className="mb-4">
        <Link
          href="/sales"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Sales History</span>
        </Link>
      </div>

      <PageHeader
        title={sale.saleNumber}
        description="Point-of-sale invoice transaction record, item returns, and payment audit."
        eyebrow="Invoice Detail"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              tone={
                sale.status === 'COMPLETED'
                  ? 'success'
                  : sale.status === 'VOID' || sale.status === 'RETURNED'
                  ? 'destructive'
                  : 'default'
              }
            >
              {sale.status}
            </StatusBadge>
            {canReturnOrVoid && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const initial: Record<string, number> = {};
                    (sale.items ?? []).forEach((item) => {
                      const rem = item.quantity - (item.returnedQuantity ?? 0);
                      if (rem > 0) initial[item.productId] = rem;
                    });
                    setReturnQuantities(initial);
                    setShowReturnModal(!showReturnModal);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-all"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Return / Exchange Items</span>
                </button>
                <button
                  type="button"
                  disabled={voidMutation.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Void entire invoice ${sale.saleNumber}? All remaining items will be restocked and any unpaid customer Khata balance will be reversed.`,
                      )
                    ) {
                      voidMutation.mutate('Voided from invoice detail');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2 text-xs font-bold text-destructive hover:bg-destructive/20 transition-all disabled:opacity-50"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>{voidMutation.isPending ? 'Voiding...' : 'Void Sale'}</span>
                </button>
              </>
            )}
            <Link
              href={`/sales/${sale.id}/receipt`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all"
            >
              <Receipt className="h-3.5 w-3.5" />
              <span>Print Thermal Receipt</span>
            </Link>
          </div>
        }
      />

      {actionError && (
        <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive">
          {actionError}
        </div>
      )}

      {/* Interactive Return / Exchange Panel */}
      {showReturnModal && canReturnOrVoid && (
        <div className="mt-6 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-foreground">Process Sales Return & Automatic Restock</h3>
              <p className="text-xs text-muted-foreground">
                Selected quantities will be returned to live inventory (`RETURN` movement) and credited against any customer Khata balance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowReturnModal(false)}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-card p-3">
            {(sale.items ?? []).map((item) => {
              const alreadyRet = item.returnedQuantity ?? 0;
              const maxRet = item.quantity - alreadyRet;
              return (
                <div key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-foreground">{item.productName}</p>
                    <p className="text-muted-foreground">
                      Purchased: {item.quantity} · Already Returned: {alreadyRet} · Unit Price: Rs.{' '}
                      {Number(item.unitPrice).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-[13px] font-semibold text-muted-foreground">Return Qty:</label>
                    <input
                      type="number"
                      min={0}
                      max={maxRet}
                      disabled={maxRet <= 0}
                      value={returnQuantities[item.productId] ?? 0}
                      onChange={(e) =>
                        setReturnQuantities((prev) => ({
                          ...prev,
                          [item.productId]: Math.min(maxRet, Math.max(0, Number(e.target.value))),
                        }))
                      }
                      className="h-8 w-20 rounded-lg border border-border bg-background px-2 text-center text-xs font-bold"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Reason for return (e.g. Defective item, size exchange)"
              className="h-9 flex-1 min-w-[220px] rounded-xl border border-border bg-card px-3 text-xs"
            />
            <button
              type="button"
              disabled={returnMutation.isPending}
              onClick={() => returnMutation.mutate()}
              className="h-9 rounded-xl bg-amber-600 px-5 text-xs font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-50"
            >
              {returnMutation.isPending ? 'Restocking & Crediting...' : 'Confirm Return & Restock'}
            </button>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Transaction Summary Cards */}
        <div className="lg:col-span-3 grid gap-4 sm:grid-cols-5">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <p className="text-xs uppercase font-bold text-muted-foreground">Customer</p>
            <p className="text-sm font-bold text-foreground mt-1">{sale.customer?.name ?? 'Walk-in Customer'}</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <p className="text-xs uppercase font-bold text-muted-foreground">Subtotal / Discount</p>
            <p className="text-sm font-bold text-foreground mt-1">
              Rs. {Number(sale.subtotal ?? sale.total).toLocaleString()}
              {Number(sale.discount ?? 0) > 0 && (
                <span className="ml-1.5 text-xs text-emerald-500">(-Rs. {Number(sale.discount).toLocaleString()})</span>
              )}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <p className="text-xs uppercase font-bold text-muted-foreground">Grand Total</p>
            <p className="text-sm font-black text-foreground mt-1">Rs. {Number(sale.total).toLocaleString()}</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <p className="text-xs uppercase font-bold text-muted-foreground">Amount Paid</p>
            <p className="text-sm font-bold text-emerald-500 mt-1">Rs. {Number(sale.amountPaid).toLocaleString()}</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <p className="text-xs uppercase font-bold text-muted-foreground">Outstanding (Udhaar)</p>
            <p className="text-sm font-bold text-foreground mt-1">
              {Number(sale.outstanding) > 0 ? (
                <span className="text-destructive font-black">Rs. {Number(sale.outstanding).toLocaleString()}</span>
              ) : (
                <span className="text-muted-foreground">Rs. 0</span>
              )}
            </p>
          </div>
        </div>

        {/* Line Items Table */}
        <section className="lg:col-span-2 rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h3 className="font-bold text-foreground text-sm mb-4">Purchased Items</h3>
          <div className="divide-y divide-border">
            {(sale.items ?? []).map((item) => (
              <div key={item.id} className="flex items-center justify-between py-3.5 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-foreground">{item.productName}</p>
                    {(item.returnedQuantity ?? 0) > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-bold">
                        Returned: {item.returnedQuantity} / {item.quantity}
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground mt-0.5">
                    SKU: {item.sku} · {item.quantity} × Rs. {Number(item.unitPrice).toLocaleString()}
                  </p>
                  {(item.serialNumbers?.length ?? 0) > 0 && (
                    <p className="text-[13px] font-mono text-primary mt-0.5">
                      IMEI / Serial: {item.serialNumbers?.join(', ')}
                    </p>
                  )}
                </div>
                <span className="font-bold text-foreground text-sm">
                  Rs. {Number(item.lineTotal).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Payment & Audit Info */}
        <aside className="rounded-2xl border border-border bg-card p-6 shadow-sm h-fit space-y-4">
          <h3 className="font-bold text-foreground text-sm">Payment & Cashier Audit</h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1.5 border-b border-border">
              <span className="text-muted-foreground">Payment Mode</span>
              <span className="font-bold uppercase text-foreground">{sale.paymentMethod}</span>
            </div>
            {(sale.payments ?? []).length > 1 && (
              <div className="py-1.5 border-b border-border space-y-1">
                <span className="text-[13px] font-semibold text-muted-foreground">Split Payment Legs:</span>
                {sale.payments?.map((p) => (
                  <div key={p.id} className="flex justify-between text-[13px]">
                    <span className="uppercase font-medium text-foreground">
                      {p.method} {p.reference ? `(${p.reference})` : ''}
                    </span>
                    <span className="font-bold text-emerald-500">Rs. {Number(p.amount).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-between py-1.5 border-b border-border">
              <span className="text-muted-foreground">Cashier / Staff</span>
              <span className="font-semibold text-foreground">{sale.createdBy?.name ?? 'Store Admin'}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border">
              <span className="text-muted-foreground">Transaction Time</span>
              <span className="text-foreground">{new Date(sale.createdAt).toLocaleString()}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border">
              <span className="text-muted-foreground">Store Location</span>
              <span className="text-foreground">{sale.business?.name ?? 'Super Mart'}</span>
            </div>
          </div>
        </aside>
      </div>
    </PageContainer>
  );
}
