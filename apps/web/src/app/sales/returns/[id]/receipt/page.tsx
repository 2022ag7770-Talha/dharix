'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer, ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { resources } from '@/lib/resources';

export default function ReturnReceiptPage({ params }: { params: { id: string } }) {
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const query = useQuery({
    queryKey: ['return-receipt', params.id],
    queryFn: () => resources.returnReceipt(params.id),
  });

  if (query.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading thermal return / exchange slip..." />
      </PageContainer>
    );
  }

  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorState
          title="Return receipt not found"
          description="The return or exchange receipt record could not be loaded."
        />
      </PageContainer>
    );
  }

  const receipt = query.data;
  const exchangeSale = receipt.exchangeSales?.[0] ?? null;
  const netDiff = exchangeSale
    ? Math.round((exchangeSale.total - receipt.totalRefundAmount) * 100) / 100
    : -receipt.totalRefundAmount;

  return (
    <PageContainer>
      <div className={paperWidth === '58mm' ? 'mx-auto max-w-[300px]' : 'mx-auto max-w-md'}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link
            href="/sales"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Sales</span>
          </Link>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setPaperWidth('80mm')}
                className={`px-2 py-1 rounded-md ${
                  paperWidth === '80mm' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                }`}
              >
                80mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth('58mm')}
                className={`px-2 py-1 rounded-md ${
                  paperWidth === '58mm' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                }`}
              >
                58mm
              </button>
            </div>
            <Link
              href="/pos"
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>POS</span>
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Slip</span>
            </button>
          </div>
        </div>

        {/* 80mm / 58mm Thermal Return / Exchange Receipt */}
        <article className="rounded-2xl border border-border bg-card p-5 shadow-md font-mono text-xs text-foreground space-y-3.5">
          <div className="text-center space-y-1 border-b border-dashed border-border pb-3">
            <p className="inline-block rounded bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
              {receipt.isExchange ? 'EXCHANGE & RETURN RECEIPT' : 'RETURN / REFUND RECEIPT'}
            </p>
            <h1 className="text-sm font-black uppercase tracking-wider">
              {receipt.business?.name ?? 'DHARIX RETAIL'}
            </h1>
            <p className="text-[10px] text-muted-foreground">
              {receipt.store?.name ?? 'Main Branch'}
              {receipt.store?.city ? ` (${receipt.store.city})` : ''} · {paperWidth} Thermal Slip
            </p>
            {(receipt.business?.phone || receipt.business?.address) && (
              <p className="text-[10px] text-muted-foreground">
                {receipt.business.phone ?? ''} {receipt.business.address ? `· ${receipt.business.address}` : ''}
              </p>
            )}
          </div>

          <div className="space-y-1 text-[11px] text-muted-foreground border-b border-dashed border-border pb-3">
            <div className="flex justify-between">
              <span>Return Slip #:</span>
              <span className="font-bold text-foreground">{receipt.returnReceiptNumber}</span>
            </div>
            <div className="flex justify-between">
              <span>Original Invoice #:</span>
              <span className="font-bold text-foreground">{receipt.originalSale.saleNumber}</span>
            </div>
            <div className="flex justify-between">
              <span>Date:</span>
              <span className="text-foreground">{new Date(receipt.createdAt).toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span>Reason:</span>
              <span className="font-semibold text-foreground">{receipt.returnReason.replace(/_/g, ' ')}</span>
            </div>
            <div className="flex justify-between">
              <span>Customer:</span>
              <span className="font-semibold text-foreground">
                {receipt.originalSale.customer?.name ?? 'Walk-in'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Processed By:</span>
              <span className="text-foreground">{receipt.processedBy?.name ?? 'Counter Staff'}</span>
            </div>
            {receipt.approvedBy && (
              <div className="flex justify-between">
                <span>Approving Manager:</span>
                <span className="font-bold text-foreground">
                  {receipt.approvedBy.name} ({receipt.approvedBy.id.slice(0, 8)})
                </span>
              </div>
            )}
          </div>

          {/* Returned Items */}
          <div className="space-y-2 border-b border-dashed border-border pb-3">
            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Returned Items
            </p>
            {receipt.items.map((item) => (
              <div key={item.id} className="flex justify-between gap-2 text-[11px]">
                <div className="min-w-0">
                  <p className="font-bold text-foreground">
                    {item.quantityReturned}× {item.productName}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    SKU: {item.sku} ·{' '}
                    {item.restockCondition === 'RESELLABLE' ? 'Restocked' : 'Damaged / Quarantined'}
                  </p>
                  {item.serialNumber && (
                    <p className="text-[10px] font-semibold text-foreground">
                      IMEI / Serial: {item.serialNumber}
                    </p>
                  )}
                </div>
                <span className="shrink-0 font-bold text-foreground">
                  Rs. {item.lineRefundTotal.toLocaleString()}
                </span>
              </div>
            ))}
          </div>

          {/* Replacement Items (if Same-Transaction Exchange) */}
          {exchangeSale && (
            <div className="space-y-2 border-b border-dashed border-border pb-3">
              <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                <span>Replacement Items</span>
                <span>{exchangeSale.saleNumber}</span>
              </div>
              {exchangeSale.items.map((item) => {
                const sn =
                  (item.serialNumbers?.length ?? 0) > 0
                    ? item.serialNumbers!.join(', ')
                    : item.serialNumber || '';
                return (
                  <div key={item.id} className="flex justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground">
                        {item.quantity}× {item.productName}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {item.quantity} × Rs. {item.unitPrice.toLocaleString()}
                      </p>
                      {sn && (
                        <p className="text-[10px] font-semibold text-foreground">IMEI / Serial: {sn}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-bold text-foreground">
                      Rs. {item.lineTotal.toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Settlement Totals */}
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Return Credit Value:</span>
              <span className="font-bold">Rs. {receipt.totalRefundAmount.toLocaleString()}</span>
            </div>
            {receipt.taxRefunded > 0 && (
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>Included GST Refunded:</span>
                <span>Rs. {receipt.taxRefunded.toLocaleString()}</span>
              </div>
            )}
            {exchangeSale && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Replacement Total:</span>
                <span className="font-bold">Rs. {exchangeSale.total.toLocaleString()}</span>
              </div>
            )}

            <div className="flex justify-between text-sm font-black border-t border-border pt-2">
              <span>
                {netDiff > 0
                  ? 'Difference Paid:'
                  : netDiff < 0
                    ? 'Net Refunded:'
                    : 'Even Exchange:'}
              </span>
              <span className="text-primary">Rs. {Math.abs(netDiff).toLocaleString()}</span>
            </div>

            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>Settlement Method:</span>
              <span className="uppercase font-bold text-foreground">
                {netDiff > 0 && exchangeSale ? exchangeSale.paymentMethod : receipt.refundMethod.replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          {receipt.notes && (
            <p className="text-[10px] text-muted-foreground border-t border-dashed border-border pt-2">
              Notes: {receipt.notes}
            </p>
          )}

          <p className="text-center text-[10px] text-muted-foreground border-t border-dashed border-border pt-2.5">
            Thank you · Powered by Dharix Retail ERP
          </p>
        </article>
      </div>
    </PageContainer>
  );
}
