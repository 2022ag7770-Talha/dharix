'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, ExternalLink, MessageCircle, Printer, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { ConfigurableReceipt } from '@/components/receipts/configurable-receipt';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';
import type { StoreReceiptConfigData } from '@/lib/store-theme';
import {
  buildReceiptWhatsAppMessage,
  buildWhatsAppUrl,
  loadWhatsAppSettings,
} from '@/lib/whatsapp';

type ExtendedSaleStore = {
  id: string;
  name: string;
  displayName?: string | null;
  tagline?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  showPoweredByDharix?: boolean | null;
  address?: string | null;
  phone?: string | null;
  receiptConfig?: StoreReceiptConfigData | null;
};

export default function ReceiptPage({ params }: { params: { id: string } }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [copiedWa, setCopiedWa] = useState(false);

  const query = useQuery({ queryKey: ['receipt', params.id], queryFn: () => resources.sale(params.id) });
  const retryFbrMutation = useMutation({
    mutationFn: () => resources.retryFbrSale(params.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['receipt', params.id] });
    },
  });

  if (query.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading receipt..." />
      </PageContainer>
    );
  }

  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <ErrorState title="Receipt not found" description="The receipt record could not be loaded." />
      </PageContainer>
    );
  }

  const sale = query.data as typeof query.data & {
    store?: (ExtendedSaleStore & { registerNumber?: string | null }) | null;
    soldBy?: { id: string; name: string } | null;
    publicReceiptToken?: string | null;
  };
  const subtotal = Number(sale.subtotal ?? sale.total ?? 0);
  const discount = Number(sale.discount ?? 0);
  const taxAmount = Number(sale.taxAmount ?? 0);
  const total = Number(sale.total ?? 0);
  const amountPaid = Number(sale.amountPaid ?? 0);
  const outstanding = Number(sale.outstanding ?? 0);
  const changeDue = Number(searchParams.get('changeDue') ?? sale.changeDue ?? 0);

  const storeMeta = sale.store ?? user?.activeStore ?? null;
  const receiptConfig = storeMeta?.receiptConfig ?? user?.activeStore?.receiptConfig ?? null;
  const paper = receiptConfig?.paperSize || receiptConfig?.paperWidth;
  const tplId = receiptConfig?.selectedTemplateId || receiptConfig?.templateId || '';
  const isA4Template =
    paper === 'A4' ||
    paper === 'A5' ||
    tplId.startsWith('A4_') ||
    tplId.startsWith('A5_');

  const updatedKhataBalance =
    sale.customer && (sale.customer.currentBalance !== undefined || sale.customer.outstandingBalance !== undefined)
      ? Number(sale.customer.currentBalance ?? sale.customer.outstandingBalance ?? 0)
      : null;

  const storeDisplayName =
    receiptConfig?.receiptBusinessName?.trim() ||
    storeMeta?.displayName ||
    storeMeta?.name ||
    sale.business?.name ||
    'DHARIX RETAIL';

  const waReceiptText = buildReceiptWhatsAppMessage({
    storeName: storeDisplayName,
    storePhone: receiptConfig?.receiptPhone?.trim() || storeMeta?.phone || sale.business?.phone,
    invoiceNumber: sale.saleNumber,
    dateStr: new Date(sale.createdAt).toLocaleString(),
    customerName: sale.customer?.name ?? null,
    items: (sale.items ?? []).map((item) => ({
      name: item.productName,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
      lineTotal: Number(item.lineTotal),
      serials:
        (item.serialNumbers?.length ?? 0) > 0
          ? item.serialNumbers
          : item.serialNumber
            ? [item.serialNumber]
            : undefined,
    })),
    subtotal,
    discount,
    taxAmount,
    total,
    amountPaid,
    paymentMethod: sale.paymentMethod,
    updatedKhataBalance,
    settings: loadWhatsAppSettings(user?.activeStore?.id ?? user?.activeBusinessId),
  });
  const waHref = buildWhatsAppUrl(
    sale.customer?.whatsappNumber || sale.customer?.phone,
    waReceiptText,
  );

  return (
    <PageContainer>
      <div className={`mx-auto ${isA4Template ? 'max-w-3xl' : 'max-w-md'}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link
            href="/sales"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Sales</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {sale.publicReceiptToken && (
              <Link
                href={`/invoice/view/${sale.publicReceiptToken}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted transition-all"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Digital E-Receipt</span>
              </Link>
            )}
            <Link
              href="/pos"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted transition-all"
            >
              <span>New POS Sale</span>
            </Link>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all"
            >
              <Printer className="h-4 w-4" />
              <span>{isA4Template ? 'Print A4 Invoice' : 'Print Receipt'}</span>
            </button>
          </div>
        </div>

        {/* One-Click WhatsApp Receipt Sharing Bar + Optional FBR Retry */}
        <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition-all"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Send Receipt on WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(waReceiptText);
              setCopiedWa(true);
              setTimeout(() => setCopiedWa(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs font-bold text-foreground hover:bg-muted transition-all"
            title="Copy formatted receipt text"
          >
            {copiedWa ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedWa ? 'Copied!' : 'Copy'}</span>
          </button>
          {sale.fbrSyncStatus === 'PENDING_RETRY' && (
            <button
              type="button"
              disabled={retryFbrMutation.isPending}
              onClick={() => retryFbrMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retryFbrMutation.isPending ? 'animate-spin' : ''}`} />
              <span>Retry FBR Sync</span>
            </button>
          )}
        </div>

        {/* Store-Branded Configurable Thermal (58mm/80mm) or A4 Invoice */}
        <ConfigurableReceipt
          config={receiptConfig}
          data={{
            storeName: storeDisplayName,
            tagline: storeMeta?.tagline,
            logoUrl: storeMeta?.logoUrl,
            primaryColor: storeMeta?.primaryColor || '#11284B',
            accentColor: storeMeta?.accentColor || '#059669',
            address: storeMeta?.address || sale.business?.address,
            phone: storeMeta?.phone || sale.business?.phone,
            registerNumber: (storeMeta as { registerNumber?: string | null } | null)?.registerNumber,
            ntn: sale.business?.ntn,
            strn: sale.business?.strn,
            fbrPosId: sale.business?.fbrPosId,
            fbrInvoiceNumber: sale.fbrInvoiceNumber,
            fbrQrData: sale.fbrQrData,
            fbrSyncStatus: sale.fbrSyncStatus,
            saleNumber: sale.saleNumber,
            publicReceiptToken: sale.publicReceiptToken,
            createdAt: sale.createdAt,
            status: sale.status,
            cashierName: sale.createdBy?.name,
            salespersonName: sale.soldBy?.name || sale.createdBy?.name,
            customerName: sale.customer?.name,
            customerPhone: sale.customer?.phone,
            updatedKhataBalance,
            paymentMethod: sale.paymentMethod,
            payments: (sale.payments ?? []).map((p) => ({
              method: p.method,
              amount: Number(p.amount),
              reference: p.reference,
            })),
            subtotal,
            discount,
            couponCode: sale.couponCode ?? null,
            couponDiscountPkr: Number(sale.couponDiscountPkr ?? 0),
            loyaltyPointsRedeemed: Number(sale.loyaltyPointsRedeemed ?? 0),
            loyaltyDiscountPkr: Number(sale.loyaltyDiscountPkr ?? 0),
            loyaltyPointsEarned: Number(sale.loyaltyPointsEarned ?? 0),
            customerLoyaltyBalance:
              (sale.customer as { loyaltyPointsBalance?: number } | null | undefined)?.loyaltyPointsBalance ?? null,
            giftCardAmountPkr: Number(sale.giftCardAmountPkr ?? 0),
            taxAmount,
            total,
            amountPaid,
            outstanding,
            changeDue,
            items: (sale.items ?? []).map((item) => ({
              productName: item.productName,
              sku: item.sku,
              quantity: item.quantity,
              unitPrice: Number(item.unitPrice),
              lineTotal: Number(item.lineTotal),
              taxRate: Number(item.taxRate ?? 0),
              taxAmount: Number(item.taxAmount ?? 0),
              serialNumbers:
                (item.serialNumbers?.length ?? 0) > 0
                  ? item.serialNumbers
                  : item.serialNumber
                    ? [item.serialNumber]
                    : [],
            })),
            showPoweredByDharix: storeMeta?.showPoweredByDharix ?? true,
          }}
        />
      </div>
    </PageContainer>
  );
}
