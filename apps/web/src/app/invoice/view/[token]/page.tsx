'use client';

import { CheckCircle2, Printer, ShieldCheck, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DharixLogo } from '@/components/brand/dharix-logo';
import {
  ConfigurableReceipt,
  type ReceiptDocumentData,
} from '@/components/receipts/configurable-receipt';
import type { StoreReceiptConfigData } from '@/lib/store-theme';

interface PublicInvoiceResponse {
  id: string;
  saleNumber: string;
  publicReceiptToken: string;
  status: string;
  createdAt: string;
  subtotal: number;
  discount: number;
  couponCode?: string | null;
  couponDiscountPkr?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountPkr?: number;
  loyaltyPointsEarned?: number;
  giftCardAmountPkr?: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  outstanding: number;
  paymentMethod: string;
  fbrInvoiceNumber?: string | null;
  fbrQrData?: string | null;
  fbrSyncStatus?: string | null;
  items: Array<{
    id: string;
    productName: string;
    sku?: string | null;
    quantity: number;
    unitPrice: number;
    taxRate?: number;
    taxAmount?: number;
    lineTotal: number;
    serialNumbers?: string[];
  }>;
  payments: Array<{ method: string; amount: number; reference?: string | null }>;
  customer?: {
    name: string;
    phone?: string | null;
    currentBalance?: number;
    loyaltyPointsBalance?: number;
    loyaltyTier?: string;
  } | null;
  cashierName?: string | null;
  salespersonName?: string | null;
  business?: {
    name: string;
    address?: string | null;
    phone?: string | null;
    ntn?: string | null;
    strn?: string | null;
    fbrPosId?: string | null;
  } | null;
  store?: {
    id: string;
    name: string;
    displayName?: string | null;
    tagline?: string | null;
    logoUrl?: string | null;
    primaryColor?: string | null;
    accentColor?: string | null;
    address?: string | null;
    phone?: string | null;
    registerNumber?: string | null;
    showPoweredByDharix?: boolean;
    receiptConfig?: Partial<StoreReceiptConfigData> | null;
  } | null;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export default function PublicDigitalInvoicePage({ params }: { params: { token: string } }) {
  const [invoice, setInvoice] = useState<PublicInvoiceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`${API_BASE}/public/invoices/${encodeURIComponent(params.token)}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          throw new Error('This digital invoice link is invalid or could not be found.');
        }
        const data = (await res.json()) as PublicInvoiceResponse;
        if (active) setInvoice(data);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load digital invoice');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [params.token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="h-8 w-8 mx-auto rounded-full border-2 border-slate-300 border-t-slate-900 animate-spin" />
          <p className="text-sm font-semibold text-slate-600">Verifying Digital E-Receipt...</p>
        </div>
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-3">
          <Store className="h-10 w-10 mx-auto text-slate-600" />
          <h1 className="text-lg font-black text-slate-900">Digital Invoice Not Found</h1>
          <p className="text-xs text-slate-600">{error || 'Please check the QR code and try scanning again.'}</p>
        </div>
      </div>
    );
  }

  const storeName =
    invoice.store?.receiptConfig?.receiptBusinessName?.trim() ||
    invoice.store?.displayName ||
    invoice.store?.name ||
    invoice.business?.name ||
    'Dharix Store';
  const primaryColor =
    invoice.store?.receiptConfig?.receiptAccentColor?.trim() ||
    invoice.store?.primaryColor ||
    '#0B1E3B';
  const accentColor = invoice.store?.accentColor || '#059669';

  const receiptDoc: ReceiptDocumentData = {
    storeName,
    tagline: invoice.store?.tagline,
    logoUrl: invoice.store?.logoUrl,
    primaryColor,
    accentColor,
    address: invoice.store?.address || invoice.business?.address,
    phone: invoice.store?.phone || invoice.business?.phone,
    registerNumber: invoice.store?.registerNumber,
    ntn: invoice.business?.ntn,
    strn: invoice.business?.strn,
    fbrPosId: invoice.business?.fbrPosId,
    fbrInvoiceNumber: invoice.fbrInvoiceNumber,
    fbrQrData: invoice.fbrQrData,
    fbrSyncStatus: invoice.fbrSyncStatus,
    saleNumber: invoice.saleNumber,
    publicReceiptToken: invoice.publicReceiptToken,
    createdAt: invoice.createdAt,
    status: invoice.status,
    cashierName: invoice.cashierName,
    salespersonName: invoice.salespersonName,
    customerName: invoice.customer?.name ?? null,
    customerPhone: invoice.customer?.phone ?? null,
    updatedKhataBalance: invoice.customer?.currentBalance ?? null,
    paymentMethod: invoice.paymentMethod,
    payments: invoice.payments,
    subtotal: invoice.subtotal,
    discount: invoice.discount,
    couponCode: invoice.couponCode ?? null,
    couponDiscountPkr: invoice.couponDiscountPkr ?? 0,
    loyaltyPointsRedeemed: invoice.loyaltyPointsRedeemed ?? 0,
    loyaltyDiscountPkr: invoice.loyaltyDiscountPkr ?? 0,
    loyaltyPointsEarned: invoice.loyaltyPointsEarned ?? 0,
    customerLoyaltyBalance: invoice.customer?.loyaltyPointsBalance ?? null,
    giftCardAmountPkr: invoice.giftCardAmountPkr ?? 0,
    taxAmount: invoice.taxAmount,
    total: invoice.total,
    amountPaid: invoice.amountPaid,
    outstanding: invoice.outstanding,
    items: invoice.items,
    showPoweredByDharix: invoice.store?.showPoweredByDharix !== false,
  };

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-4">
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Verified Banner + Print PDF Action */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="h-10 w-10 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: primaryColor }}
            >
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-base font-black text-slate-900 flex items-center gap-2 flex-wrap">
                <span>Verified Digital E-Receipt</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-300 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Authentic
                </span>
              </p>
              <p className="text-sm text-slate-600 truncate">
                {storeName} · Invoice <strong className="font-mono text-slate-900">{invoice.saleNumber}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95 transition-all"
            style={{ backgroundColor: primaryColor }}
          >
            <Printer className="h-4 w-4" />
            <span>Download / Print PDF</span>
          </button>
        </div>

        {/* Branded Receipt Document */}
        <ConfigurableReceipt data={receiptDoc} config={invoice.store?.receiptConfig ?? null} />

        {/* Standardized Dharix Verification Footer */}
        {receiptDoc.showPoweredByDharix !== false && (
          <div className="pt-2 pb-4 flex items-center justify-center print:hidden">
            <DharixLogo size="sm" />
          </div>
        )}
      </div>
    </div>
  );
}
