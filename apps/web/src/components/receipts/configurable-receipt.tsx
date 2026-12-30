'use client';

import { encodeBarcode } from '@/lib/barcode';
import { buildQrSvgPath, generateQrMatrix } from '@/lib/qrcode';
import {
  DEFAULT_STORE_RECEIPT_CONFIG,
  normalizeTemplateId,
  type StoreReceiptConfigData,
} from '@/lib/store-theme';

export interface ReceiptPreviewLine {
  productName: string;
  sku?: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  taxRate?: number;
  taxAmount?: number;
  serialNumbers?: string[];
  warrantyMonths?: number;
}

export interface ReceiptDocumentData {
  storeName: string;
  tagline?: string | null;
  logoUrl?: string | null;
  primaryColor?: string;
  accentColor?: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  registerNumber?: string | null;
  ntn?: string | null;
  strn?: string | null;
  fbrPosId?: string | null;
  fbrInvoiceNumber?: string | null;
  fbrQrData?: string | null;
  fbrSyncStatus?: string | null;
  saleNumber: string;
  publicReceiptToken?: string | null;
  createdAt: string;
  status?: string;
  cashierName?: string | null;
  salespersonName?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  previousKhataBalance?: number | null;
  updatedKhataBalance?: number | null;
  paymentMethod: string;
  payments?: Array<{ method: string; amount: number; reference?: string | null }>;
  subtotal: number;
  discount: number;
  couponCode?: string | null;
  couponDiscountPkr?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountPkr?: number;
  loyaltyPointsEarned?: number;
  customerLoyaltyBalance?: number | null;
  giftCardAmountPkr?: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  outstanding: number;
  changeDue?: number;
  items: ReceiptPreviewLine[];
  showPoweredByDharix?: boolean;
}

export const SAMPLE_RECEIPT_DATA: ReceiptDocumentData = {
  storeName: 'Prince Store',
  tagline: 'Premium Mobile & Electronics',
  primaryColor: '#B45309',
  accentColor: '#D97706',
  address: 'Singapore Plaza, Bank Road Saddar, Rawalpindi',
  phone: '051-5569820',
  registerNumber: 'Register #3',
  ntn: '42101-7845123-1',
  strn: '3277876123456',
  fbrPosId: '145892',
  fbrInvoiceNumber: '145892-261213-884120',
  saleNumber: 'INV-2026-1048',
  publicReceiptToken: 'demo-preview-token',
  createdAt: new Date().toISOString(),
  status: 'COMPLETED',
  cashierName: 'Bilal Ahmed',
  salespersonName: 'Usman Ali',
  customerName: 'Tariq Mehmood',
  customerPhone: '0300-1234567',
  previousKhataBalance: 3200,
  updatedKhataBalance: 8200,
  paymentMethod: 'split',
  payments: [
    { method: 'cash', amount: 420000 },
    { method: 'easypaisa', amount: 28499, reference: 'EP-88412' },
  ],
  subtotal: 455499,
  discount: 2000,
  couponCode: 'WELCOME10',
  couponDiscountPkr: 1500,
  loyaltyPointsEarned: 450,
  customerLoyaltyBalance: 900,
  taxAmount: 14500,
  total: 467999,
  amountPaid: 462999,
  outstanding: 5000,
  changeDue: 0,
  items: [
    {
      productName: 'iPhone 17 Pro Max 256GB',
      sku: 'PRC-IP17-PM256',
      quantity: 1,
      unitPrice: 449999,
      lineTotal: 449999,
      taxRate: 18,
      taxAmount: 13661,
      serialNumbers: ['358582915802891'],
      warrantyMonths: 12,
    },
    {
      productName: '20W USB-C Power Adapter',
      sku: 'PRC-USBC-20W',
      quantity: 1,
      unitPrice: 5500,
      lineTotal: 5500,
      taxRate: 18,
      taxAmount: 839,
      warrantyMonths: 6,
    },
  ],
  showPoweredByDharix: true,
};

function fmtRs(n: number): string {
  return `Rs. ${Math.round(n).toLocaleString()}`;
}

function ReceiptBarcode({
  value,
  height = 32,
  fontSize = 10,
}: {
  value: string;
  height?: number;
  fontSize?: number;
}) {
  const encoded = encodeBarcode(value, 'CODE128');
  const quiet = 8;
  const totalWidth = encoded.totalModules + quiet * 2;
  const rects: Array<{ x: number; w: number }> = [];
  let cursor = quiet;
  encoded.bars.forEach((width, idx) => {
    if (idx % 2 === 0) {
      rects.push({ x: cursor, w: width });
    }
    cursor += width;
  });

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${totalWidth} ${height}`}
        preserveAspectRatio="none"
        className="w-full"
        style={{ height: `${height}px` }}
        aria-label={`Barcode ${encoded.value}`}
      >
        <rect x={0} y={0} width={totalWidth} height={height} fill="#ffffff" />
        {rects.map((bar, i) => (
          <rect key={i} x={bar.x} y={0} width={bar.w} height={height} fill="#000000" />
        ))}
      </svg>
      <span
        className="font-mono font-semibold tracking-wider text-slate-900 mt-0.5"
        style={{ fontSize: `${fontSize}px` }}
      >
        {encoded.value}
      </span>
    </div>
  );
}

function QrBlock({
  content,
  sizeClass = 'h-16 w-16',
  title,
  subtitle,
  mono = false,
}: {
  content: string;
  sizeClass?: string;
  title: string;
  subtitle?: string | null;
  mono?: boolean;
}) {
  const path = buildQrSvgPath(generateQrMatrix(content), 4);
  return (
    <div className="flex flex-col items-center text-center">
      <div className={`rounded border p-1 ${mono ? 'border-black bg-white' : 'border-slate-200 bg-white'}`}>
        <svg viewBox="0 0 116 116" className={`${sizeClass} text-black`} fill="currentColor">
          <path d={path} />
        </svg>
      </div>
      <p className="text-[8px] font-bold uppercase tracking-wide mt-1 text-slate-800">{title}</p>
      {subtitle && <p className="text-[7px] font-mono text-slate-500 max-w-[110px] truncate">{subtitle}</p>}
    </div>
  );
}

export function ConfigurableReceipt({
  data,
  config: rawConfig,
  className = '',
}: {
  data: ReceiptDocumentData;
  config?: Partial<StoreReceiptConfigData> | null;
  className?: string;
}) {
  const cfg: StoreReceiptConfigData = { ...DEFAULT_STORE_RECEIPT_CONFIG, ...(rawConfig ?? {}) };
  const templateId = normalizeTemplateId(cfg.selectedTemplateId || cfg.templateId);
  const paper = cfg.paperSize || cfg.paperWidth || '80mm';

  const isA4 =
    paper === 'A4' ||
    templateId === 'A4_CORPORATE_CLASSIC' ||
    templateId === 'A4_MODERN_ACCENT' ||
    templateId === 'A4_ELECTRONICS_WARRANTY' ||
    templateId === 'A4_WHOLESALE_KHATA';
  const isA5 = paper === 'A5' || templateId === 'A5_HALF_PAGE_SLIP';
  const isPageInvoice = isA4 || isA5;
  const is58mm =
    !isPageInvoice &&
    (paper === '58mm' ||
      templateId === 'MINI_EXPRESS_58MM' ||
      templateId === 'MINI_MOBILE_58MM' ||
      templateId === 'MINI_ULTRA_58MM');

  const isMono = templateId === 'MONO_INK_SAVER_80MM';
  const isModernCard = templateId === 'MODERN_CARD_80MM';
  const isElectronicsPro = templateId === 'ELECTRONICS_PRO_80MM' || templateId === 'A4_ELECTRONICS_WARRANTY';
  const isSupermartFast = templateId === 'SUPERMART_FAST_80MM';
  const isFbrTemplate = templateId === 'FBR_FISCAL_80MM';
  const isKhataTemplate = templateId === 'KHATA_LEDGER_80MM' || templateId === 'A4_WHOLESALE_KHATA';
  const isMiniUltra = templateId === 'MINI_ULTRA_58MM';

  const customHex =
    cfg.receiptAccentColor && /^#[0-9a-fA-F]{6}$/.test(cfg.receiptAccentColor.trim())
      ? cfg.receiptAccentColor.trim()
      : null;
  const primary = isMono ? '#000000' : customHex || data.primaryColor || '#0B1E3B';
  const accent = isMono ? '#000000' : data.accentColor || '#1D4ED8';
  const invoiceTitle = (cfg.invoiceTitle || 'SALES INVOICE').toUpperCase();

  // Resolve custom receipt content overrides cleanly with store-profile fallbacks
  const resolvedStoreName = cfg.receiptBusinessName?.trim() || data.storeName;
  const resolvedTagline = cfg.receiptTagline?.trim() || data.tagline || null;
  const resolvedAddress = cfg.receiptAddress?.trim() || data.address || null;
  const resolvedPhone = cfg.receiptPhone?.trim() || data.phone || null;
  const resolvedEmail = cfg.receiptEmail?.trim() || data.email || null;
  const resolvedWebsite = cfg.receiptWebsite?.trim() || data.website || null;
  const resolvedNtn = cfg.receiptNtn?.trim() || cfg.ntnNumber?.trim() || data.ntn || null;
  const resolvedStrn = cfg.receiptStrn?.trim() || cfg.strnNumber?.trim() || data.strn || null;
  const resolvedFooterNote = cfg.receiptFooterNote?.trim() || null;
  const resolvedReturnPolicy = cfg.receiptReturnPolicy?.trim() || null;

  const fontSizeClass =
    cfg.fontScale === 'COMPACT'
      ? 'text-[10px] leading-tight'
      : cfg.fontScale === 'LARGE'
        ? 'text-[13px] leading-relaxed'
        : is58mm
          ? 'text-[10px] leading-snug'
          : 'text-[11px] leading-snug';

  // Build public digital e-receipt URL for QR code
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://dharix.pk';
  const digitalQrEnabled = cfg.enableDigitalInvoiceQr ?? cfg.showPaymentQrCode ?? true;
  const digitalUrl = data.publicReceiptToken
    ? `${origin}/invoice/view/${data.publicReceiptToken}`
    : `${origin}/sales?inv=${encodeURIComponent(data.saleNumber)}`;

  // FBR block displays ONLY when FBR integration is enabled or template/toggle requests it
  const resolvedPosId = cfg.fbrPosId || data.fbrPosId || null;
  const showFbrBlock = Boolean(
    (cfg.fbrIntegrationEnabled || cfg.showFbrFiscalBlock || isFbrTemplate) &&
      (data.fbrInvoiceNumber || resolvedPosId),
  );
  const fbrQrPayload =
    data.fbrQrData ||
    (showFbrBlock
      ? `FBR|POSID:${resolvedPosId || '145892'}|INV:${data.fbrInvoiceNumber || `${resolvedPosId || '145892'}-PREVIEW`}|USIN:${data.saleNumber}|TOTAL:${data.total}|TAX:${data.taxAmount}`
      : null);

  const showBarcode = Boolean(cfg.showInvoiceBarcode && data.saleNumber && !isMiniUltra);
  const showLogo = (cfg.receiptShowLogo ?? cfg.showStoreLogo) !== false;
  const showCashier = (cfg.receiptShowCashier ?? cfg.showRegisterAndCashier ?? cfg.showCashierAndSalesperson) !== false;
  const showSalesperson = (cfg.receiptShowSalesperson ?? cfg.showSalesperson ?? cfg.showCashierAndSalesperson) !== false;
  const showCustomer = (cfg.receiptShowCustomer ?? cfg.showCustomerInfo ?? cfg.showCustomerAndKhataBalance) !== false;
  const showTaxBreakdown = (cfg.receiptShowTaxBreakdown ?? cfg.showTaxBreakdownTable) !== false;
  const showKhata = (cfg.receiptShowKhataSummary ?? cfg.showCustomerAndKhataBalance) !== false;
  const showImeiSerial = (cfg.receiptShowImeiSerial ?? cfg.showImeiSerials) !== false;
  const showLoyalty = cfg.showLoyaltyPoints !== false;
  const showPaymentBreakdown = (cfg.showPaymentBreakdown ?? true) !== false;
  const showPoweredBy = (cfg.showPoweredByFooter ?? data.showPoweredByDharix ?? true) !== false;

  const clauses: string[] = Array.isArray(cfg.termsClausesJson) && cfg.termsClausesJson.length > 0
    ? cfg.termsClausesJson.filter((c) => typeof c === 'string' && c.trim().length > 0)
    : cfg.customFooterPolicy
      ? [cfg.customFooterPolicy]
      : [];

  const monogramLetter = (resolvedStoreName || 'D').trim().charAt(0).toUpperCase() || 'D';

  const renderLogo = (sizeClass: string) => {
    if (!showLogo) return null;
    if (data.logoUrl) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data.logoUrl}
          alt={resolvedStoreName}
          className={`${sizeClass} rounded-lg object-contain shrink-0`}
        />
      );
    }
    return (
      <span
        className={`${sizeClass} inline-flex items-center justify-center rounded-lg font-black text-white shrink-0`}
        style={{ backgroundColor: primary }}
      >
        {monogramLetter}
      </span>
    );
  };

  // ══════════════════════════════════════════════════════════════════════
  // A4 / A5 FULL-PAGE INVOICE LAYOUTS (Templates 11–15)
  // ══════════════════════════════════════════════════════════════════════
  if (isPageInvoice) {
    const isModernA4 = templateId === 'A4_MODERN_ACCENT';
    const isWarrantyA4 = templateId === 'A4_ELECTRONICS_WARRANTY';
    const isWholesaleA4 = templateId === 'A4_WHOLESALE_KHATA';
    const pageWidthStyle = isA5 ? '148mm' : '210mm';

    return (
      <article
        className={`receipt-paper receipt-paper-a4 bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-sm mx-auto overflow-hidden ${fontSizeClass} ${className}`}
        style={{ maxWidth: pageWidthStyle, width: '100%' }}
      >
        {isModernA4 && (
          <div className="h-3 w-full" style={{ background: `linear-gradient(90deg, ${primary}, ${accent})` }} />
        )}

        <div className={isA5 ? 'p-5' : 'p-7'}>
          {/* Header */}
          <div
            className={`flex flex-wrap items-start justify-between gap-4 pb-4 mb-5 ${
              cfg.headerStyle === 'BOXED_HEADER'
                ? 'rounded-xl border-2 p-4'
                : 'border-b-2'
            }`}
            style={{ borderColor: primary }}
          >
            <div className="flex items-start gap-3.5 min-w-0">
              {renderLogo(isA5 ? 'h-11 w-11 text-base' : 'h-14 w-14 text-xl')}
              <div className="min-w-0">
                <h1
                  className={`${isA5 ? 'text-base' : 'text-xl'} font-black uppercase tracking-tight`}
                  style={{ color: primary }}
                >
                  {resolvedStoreName}
                </h1>
                {resolvedTagline && <p className="text-xs font-medium text-slate-500">{resolvedTagline}</p>}
                {cfg.showStoreAddressAndPhone && (
                  <div className="mt-1 text-[11px] text-slate-600 space-y-0.5">
                    {resolvedAddress && <p>{resolvedAddress}</p>}
                    {resolvedPhone && <p>Tel: {resolvedPhone}</p>}
                    {(resolvedEmail || resolvedWebsite) && (
                      <p className="text-[10px] text-slate-500">
                        {[resolvedEmail, resolvedWebsite].filter(Boolean).join('  ·  ')}
                      </p>
                    )}
                  </div>
                )}
                {cfg.showNtnStrn && (resolvedNtn || resolvedStrn) && (
                  <p className="mt-1 text-[10px] font-mono text-slate-500">
                    {resolvedNtn ? `NTN: ${resolvedNtn}` : ''}
                    {resolvedNtn && resolvedStrn ? '  |  ' : ''}
                    {resolvedStrn ? `STRN: ${resolvedStrn}` : ''}
                  </p>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              <span
                className="inline-block rounded-md px-3 py-1 text-[11px] font-black uppercase tracking-wider text-white"
                style={{ backgroundColor: primary }}
              >
                {invoiceTitle}
              </span>
              <p className="mt-2 font-mono text-sm font-bold text-slate-900">{data.saleNumber}</p>
              <p className="text-[11px] text-slate-500">{new Date(data.createdAt).toLocaleString()}</p>
              {data.fbrInvoiceNumber && showFbrBlock && (
                <p className="text-[10px] font-mono font-bold text-emerald-700 mt-0.5">
                  FBR #: {data.fbrInvoiceNumber}
                </p>
              )}
            </div>
          </div>

          {cfg.customHeaderNote && (
            <div
              className="mb-4 rounded-lg px-3 py-1.5 text-center text-[11px] font-semibold"
              style={{ backgroundColor: `${primary}12`, color: primary }}
            >
              {cfg.customHeaderNote}
            </div>
          )}

          {/* Customer & Transaction Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5 rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs">
            {showCustomer && (
              <div className="space-y-0.5">
                <p className="text-[10px] font-bold uppercase text-slate-500">Billed To</p>
                <p className="font-bold text-slate-900">{data.customerName || 'Walk-in Customer'}</p>
                {data.customerPhone && <p className="font-mono text-slate-600">{data.customerPhone}</p>}
                {isWarrantyA4 && (
                  <p className="text-[10px] text-slate-500 pt-0.5">CNIC / Reference: ______________________</p>
                )}
                {showKhata && data.updatedKhataBalance !== null && data.updatedKhataBalance !== undefined && (
                  <p className="text-[11px] font-bold mt-1" style={{ color: primary }}>
                    Closing Khata Balance: {fmtRs(data.updatedKhataBalance)}
                  </p>
                )}
              </div>
            )}
            {(showCashier || showSalesperson) && (
              <div className="space-y-0.5 sm:text-right">
                <p className="text-[10px] font-bold uppercase text-slate-500">Invoice Details</p>
                {showCashier && (
                  <p>
                    {data.registerNumber ? `${data.registerNumber} · ` : ''}Cashier:{' '}
                    <strong className="text-slate-900">{data.cashierName || 'Counter'}</strong>
                  </p>
                )}
                {showSalesperson && data.salespersonName && (
                  <p>
                    Salesperson: <strong className="text-slate-900">{data.salespersonName}</strong>
                  </p>
                )}
                <p>
                  Payment Mode: <strong className="uppercase">{data.paymentMethod}</strong>
                </p>
              </div>
            )}
          </div>

          {/* Items Table */}
          <table className="w-full text-left border-collapse mb-5">
            <thead>
              <tr
                className="border-b-2 text-[10px] uppercase text-slate-600"
                style={{ borderColor: primary, backgroundColor: isModernA4 ? `${primary}08` : undefined }}
              >
                <th className="py-2 px-2">Item Description</th>
                {isWarrantyA4 && <th className="py-2 px-2">IMEI / Serial &amp; Warranty</th>}
                <th className="py-2 px-2 text-center">Qty</th>
                <th className="py-2 px-2 text-right">Rate</th>
                {showTaxBreakdown && <th className="py-2 px-2 text-right">GST</th>}
                <th className="py-2 px-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.items.map((item, idx) => (
                <tr key={`${item.productName}-${idx}`}>
                  <td className="py-2.5 px-2">
                    <p className="font-bold text-slate-900">{item.productName}</p>
                    {cfg.showItemSku && item.sku && (
                      <p className="font-mono text-[10px] text-slate-500">SKU: {item.sku}</p>
                    )}
                    {!isWarrantyA4 && showImeiSerial && item.serialNumbers && item.serialNumbers.length > 0 && (
                      <div className="mt-1 inline-block rounded bg-amber-50 border border-amber-300 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                        IMEI/Serial: {item.serialNumbers.join(', ')}
                      </div>
                    )}
                  </td>
                  {isWarrantyA4 && (
                    <td className="py-2.5 px-2">
                      {showImeiSerial && item.serialNumbers && item.serialNumbers.length > 0 ? (
                        <div className="font-mono text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded px-1.5 py-0.5 inline-block">
                          {item.serialNumbers.join(', ')}
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400">—</span>
                      )}
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {item.warrantyMonths ? `${item.warrantyMonths} Months Warranty` : 'Standard Warranty'}
                      </p>
                    </td>
                  )}
                  <td className="py-2.5 px-2 text-center font-mono tabular-nums">{item.quantity}</td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums">{fmtRs(item.unitPrice)}</td>
                  {showTaxBreakdown && (
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                      {item.taxAmount ? `${fmtRs(item.taxAmount)} (${item.taxRate ?? 0}%)` : '0%'}
                    </td>
                  )}
                  <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums">{fmtRs(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Wholesale Khata Ledger Box */}
          {isWholesaleA4 && showKhata && (
            <div className="mb-5 grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border-2 p-3 bg-slate-50 text-center" style={{ borderColor: primary }}>
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-500">Previous Balance</p>
                <p className="font-mono font-bold text-sm tabular-nums">{fmtRs(data.previousKhataBalance ?? 0)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-500">Current Invoice</p>
                <p className="font-mono font-bold text-sm tabular-nums">{fmtRs(data.total)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-500">Paid Today</p>
                <p className="font-mono font-bold text-sm text-emerald-700 tabular-nums">-{fmtRs(data.amountPaid)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-500">Closing Khata</p>
                <p className="font-mono font-black text-sm tabular-nums" style={{ color: primary }}>
                  {fmtRs(data.updatedKhataBalance ?? data.outstanding)}
                </p>
              </div>
            </div>
          )}

          {/* Loyalty Points & Promo Summary Strip (A4/A5) */}
          {showLoyalty &&
            ((data.loyaltyPointsEarned ?? 0) > 0 ||
              (data.loyaltyPointsRedeemed ?? 0) > 0 ||
              Boolean(data.couponCode) ||
              (data.giftCardAmountPkr ?? 0) > 0) && (
              <div className="rounded-lg border border-amber-300 bg-amber-50/70 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-950">
                <div className="flex flex-wrap items-center gap-3 font-bold">
                  {data.couponCode && (
                    <span>
                      Promo: <span className="font-mono">{data.couponCode}</span> (-{fmtRs(data.couponDiscountPkr ?? 0)})
                    </span>
                  )}
                  {(data.loyaltyPointsRedeemed ?? 0) > 0 && (
                    <span>
                      Points Redeemed: {data.loyaltyPointsRedeemed} pts (-{fmtRs(data.loyaltyDiscountPkr ?? 0)})
                    </span>
                  )}
                  {(data.giftCardAmountPkr ?? 0) > 0 && (
                    <span>Gift Card Paid: {fmtRs(data.giftCardAmountPkr ?? 0)}</span>
                  )}
                </div>
                {((data.loyaltyPointsEarned ?? 0) > 0 ||
                  (data.customerLoyaltyBalance !== null && data.customerLoyaltyBalance !== undefined)) && (
                  <div className="font-mono font-black">
                    Points Earned: +{data.loyaltyPointsEarned ?? 0} | Total Points:{' '}
                    {(data.customerLoyaltyBalance ?? 0).toLocaleString()}
                  </div>
                )}
              </div>
            )}

          {/* Totals + QR Codes & Barcode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end border-t border-slate-200 pt-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-start gap-4">
                {digitalQrEnabled && (
                  <QrBlock
                    content={digitalUrl}
                    sizeClass="h-16 w-16"
                    title="Digital E-Receipt"
                    subtitle="Scan to verify"
                  />
                )}
                {showFbrBlock && fbrQrPayload && (
                  <QrBlock
                    content={fbrQrPayload}
                    sizeClass="h-16 w-16"
                    title="FBR Fiscal QR"
                    subtitle={data.fbrInvoiceNumber || `POSID ${resolvedPosId}`}
                  />
                )}
              </div>
              {showBarcode && (
                <div className="max-w-[200px]">
                  <ReceiptBarcode value={data.saleNumber} height={30} fontSize={10} />
                </div>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-mono tabular-nums">{fmtRs(data.subtotal)}</span>
              </div>
              {data.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">-{fmtRs(data.discount)}</span>
                </div>
              )}
              {showTaxBreakdown && data.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">GST / Sales Tax</span>
                  <span className="font-mono tabular-nums">{fmtRs(data.taxAmount)}</span>
                </div>
              )}
              <div
                className="flex justify-between rounded-lg px-3 py-2 text-sm font-black text-white"
                style={{ backgroundColor: primary }}
              >
                <span>Net Payable</span>
                <span className="font-mono tabular-nums">{fmtRs(data.total)}</span>
              </div>
              {showPaymentBreakdown && data.payments && data.payments.length > 0 && (
                <div className="pt-1 space-y-0.5 text-[11px] text-slate-600">
                  {data.payments.map((p, idx) => (
                    <div key={`${p.method}-${idx}`} className="flex justify-between">
                      <span className="uppercase">{p.method}{p.reference ? ` (${p.reference})` : ''}</span>
                      <span className="font-mono tabular-nums">{fmtRs(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-between pt-1 border-t border-slate-200">
                <span className="text-slate-600">Amount Paid</span>
                <span className="font-mono font-bold tabular-nums">{fmtRs(data.amountPaid)}</span>
              </div>
              {data.outstanding > 0 && (
                <div className="flex justify-between text-rose-700 font-bold">
                  <span>Added to Khata</span>
                  <span className="font-mono tabular-nums">{fmtRs(data.outstanding)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Numbered Terms, Return Policy, Footer Note & Signatures */}
          <div className="mt-6 pt-4 border-t border-dashed border-slate-300 space-y-4">
            {resolvedReturnPolicy && (
              <div className="rounded-lg border px-3 py-2 text-[10px] font-semibold" style={{ borderColor: `${primary}40`, backgroundColor: `${primary}08`, color: primary }}>
                <span className="uppercase tracking-wider font-black mr-1.5">Return / Warranty Policy:</span>
                <span className="text-slate-700 font-medium">{resolvedReturnPolicy}</span>
              </div>
            )}
            {clauses.length > 0 && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Terms &amp; Warranty Policy
                </p>
                <ol className="list-decimal list-inside space-y-0.5 text-[10px] text-slate-600">
                  {clauses.map((clause, idx) => (
                    <li key={idx}>{clause}</li>
                  ))}
                </ol>
              </div>
            )}
            <div className="grid grid-cols-2 gap-10 pt-4 text-center text-[10px] text-slate-500">
              <div className="border-t border-slate-400 pt-1.5">Authorized Store Stamp &amp; Signature</div>
              <div className="border-t border-slate-400 pt-1.5">Customer Signature</div>
            </div>
            {resolvedFooterNote && (
              <p className="text-center text-[11px] font-bold text-slate-700 pt-1">{resolvedFooterNote}</p>
            )}
            {showPoweredBy && (
              <p className="text-center text-[9px] text-slate-400">Powered by Dharix Retail ERP &amp; POS</p>
            )}
          </div>
        </div>
      </article>
    );
  }

  // ══════════════════════════════════════════════════════════════════════
  // 80MM / 58MM THERMAL RECEIPT LAYOUTS (Templates 1–10)
  // ══════════════════════════════════════════════════════════════════════
  return (
    <article
      className={`receipt-paper bg-white text-slate-950 ${
        isModernCard ? 'font-sans' : 'font-mono'
      } rounded-2xl border ${isMono ? 'border-black' : 'border-slate-200'} shadow-sm mx-auto overflow-hidden ${fontSizeClass} ${className}`}
      style={{
        width: is58mm ? '58mm' : '80mm',
        maxWidth: '100%',
      }}
    >
      {/* Signature Top Brand Bar (Dharix Default 80mm) */}
      {templateId === 'DHARIX_DEFAULT_80MM' && (
        <div className="h-1.5 w-full" style={{ background: `linear-gradient(90deg, ${primary}, ${accent})` }} />
      )}

      <div className="space-y-2.5" style={{ padding: is58mm ? '10px' : '14px' }}>
        {/* Store Header */}
        <div
          className={`pb-2 space-y-1 ${
            isModernCard || cfg.headerStyle === 'BOXED_HEADER'
              ? 'rounded-xl border-2 p-2.5 text-center'
              : cfg.headerStyle === 'LEFT_ALIGNED_PRO'
                ? 'border-b border-dashed border-slate-400 text-left'
                : 'border-b border-dashed border-slate-400 text-center'
          }`}
          style={isModernCard || cfg.headerStyle === 'BOXED_HEADER' ? { borderColor: primary } : undefined}
        >
          <div
            className={`flex items-center gap-2 ${
              cfg.headerStyle === 'LEFT_ALIGNED_PRO' ? 'justify-start' : 'justify-center flex-col'
            }`}
          >
            {!isMiniUltra && renderLogo(is58mm ? 'h-8 w-8 text-xs' : 'h-10 w-10 text-sm')}
            <div>
              <h1 className="font-black uppercase tracking-wider text-sm" style={{ color: primary }}>
                {resolvedStoreName}
              </h1>
              {resolvedTagline && !is58mm && (
                <p className="text-[9px] font-medium text-slate-500">{resolvedTagline}</p>
              )}
            </div>
          </div>

          {cfg.showStoreAddressAndPhone && !isMiniUltra && (
            <div className="text-[9px] text-slate-600 space-y-0.5">
              {resolvedAddress && <p>{resolvedAddress}</p>}
              {resolvedPhone && <p>Tel: {resolvedPhone}</p>}
              {(resolvedEmail || resolvedWebsite) && (
                <p className="text-[8px] text-slate-500">
                  {[resolvedEmail, resolvedWebsite].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          )}

          {cfg.showNtnStrn && !isMiniUltra && (resolvedNtn || resolvedStrn) && (
            <p className="text-[8px] text-slate-500">
              {resolvedNtn ? `NTN: ${resolvedNtn}` : ''}
              {resolvedNtn && resolvedStrn ? ' · ' : ''}
              {resolvedStrn ? `STRN: ${resolvedStrn}` : ''}
            </p>
          )}

          <div className="pt-1">
            <span
              className={`inline-block rounded px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${
                isMono ? 'border border-black text-black' : 'text-white'
              }`}
              style={isMono ? undefined : { backgroundColor: primary }}
            >
              {invoiceTitle}
            </span>
          </div>

          {cfg.customHeaderNote && !isMiniUltra && (
            <p className="text-[9px] font-semibold pt-0.5" style={{ color: accent }}>
              {cfg.customHeaderNote}
            </p>
          )}
        </div>

        {/* 2-Column Metadata Grid */}
        <div className="border-b border-dashed border-slate-400 pb-2 text-[10px] space-y-0.5">
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">Invoice:</span>
            <span className="font-bold">{data.saleNumber}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-600">Date:</span>
            <span>{new Date(data.createdAt).toLocaleString()}</span>
          </div>
          {showCashier && !isMiniUltra && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Cashier:</span>
              <span>
                {data.cashierName || 'Counter'}
                {data.registerNumber && !is58mm ? ` (${data.registerNumber})` : ''}
              </span>
            </div>
          )}
          {showSalesperson && data.salespersonName && !isMiniUltra && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Salesperson:</span>
              <span className="font-bold">{data.salespersonName}</span>
            </div>
          )}
          {showCustomer && data.customerName && !isMiniUltra && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Customer:</span>
              <span className="font-bold text-right">
                {data.customerName}
                {data.customerPhone ? ` · ${data.customerPhone}` : ''}
              </span>
            </div>
          )}
        </div>

        {/* Itemized Lines */}
        {isSupermartFast ? (
          <div className="border-b border-dashed border-slate-400 pb-2">
            <div className="grid grid-cols-12 text-[8px] font-bold uppercase text-slate-600 border-b border-slate-300 pb-1 mb-1">
              <span className="col-span-5">Item</span>
              <span className="col-span-2 text-center">Qty</span>
              <span className="col-span-2 text-right">Rate</span>
              <span className="col-span-3 text-right">Total</span>
            </div>
            <div className="space-y-1">
              {data.items.map((item, idx) => (
                <div key={`${item.productName}-${idx}`} className="grid grid-cols-12 items-start text-[9px]">
                  <span className="col-span-5 font-bold pr-1 break-words">{item.productName}</span>
                  <span className="col-span-2 text-center tabular-nums">{item.quantity}</span>
                  <span className="col-span-2 text-right tabular-nums">{Math.round(item.unitPrice)}</span>
                  <span className="col-span-3 text-right font-bold tabular-nums">{fmtRs(item.lineTotal)}</span>
                </div>
              ))}
            </div>
            {data.discount > 0 && (
              <div className="mt-2 rounded bg-emerald-50 border border-emerald-200 px-2 py-1 text-center text-[9px] font-bold text-emerald-800">
                Total Savings Today: {fmtRs(data.discount)}
              </div>
            )}
          </div>
        ) : (
          <div className="border-b border-dashed border-slate-400 pb-2 space-y-2">
            <div className="flex justify-between text-[9px] font-bold uppercase text-slate-600">
              <span>Item &amp; Qty</span>
              <span>Amount</span>
            </div>
            {data.items.map((item, idx) => (
              <div key={`${item.productName}-${idx}`} className="space-y-0.5">
                <div className="flex justify-between gap-2 font-bold">
                  <span className="break-words">{item.productName}</span>
                  <span className="shrink-0 tabular-nums">{fmtRs(item.lineTotal)}</span>
                </div>
                <div className="flex justify-between text-[9px] text-slate-600">
                  <span>
                    {item.quantity} × {fmtRs(item.unitPrice)}
                    {cfg.showItemSku && item.sku && !is58mm ? ` · ${item.sku}` : ''}
                  </span>
                  {showTaxBreakdown && (item.taxAmount ?? 0) > 0 && !isMiniUltra && (
                    <span>GST {item.taxRate ?? 0}%</span>
                  )}
                </div>
                {showImeiSerial && item.serialNumbers && item.serialNumbers.length > 0 && (
                  <div
                    className={`mt-0.5 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                      isMono
                        ? 'border border-black text-black'
                        : isElectronicsPro
                          ? 'bg-amber-50 border border-amber-400 text-amber-950'
                          : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    IMEI / SN: {item.serialNumbers.join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Totals & Payment Breakdown */}
        <div className="space-y-1 border-b border-dashed border-slate-400 pb-2">
          {!isMiniUltra && (
            <div className="flex justify-between text-[10px]">
              <span>Subtotal</span>
              <span className="tabular-nums">{fmtRs(data.subtotal)}</span>
            </div>
          )}
          {data.discount > 0 && (
            <div className="flex justify-between text-[10px]">
              <span>Discount</span>
              <span className="tabular-nums">-{fmtRs(data.discount)}</span>
            </div>
          )}
          {showTaxBreakdown && data.taxAmount > 0 && !isMiniUltra && (
            <div className="flex justify-between text-[10px]">
              <span>Sales Tax / GST</span>
              <span className="tabular-nums">{fmtRs(data.taxAmount)}</span>
            </div>
          )}
          <div
            className={`flex justify-between rounded-md px-2 py-1.5 text-xs font-black ${
              isMono ? 'border-2 border-black text-black' : 'text-white'
            }`}
            style={isMono ? undefined : { backgroundColor: primary }}
          >
            <span>NET PAYABLE</span>
            <span className="tabular-nums">{fmtRs(data.total)}</span>
          </div>

          {showPaymentBreakdown && !isMiniUltra && data.payments && data.payments.length > 0 && (
            <div className="pt-0.5 space-y-0.5 text-[9px] text-slate-600">
              {data.payments.map((p, i) => (
                <div key={`${p.method}-${i}`} className="flex justify-between">
                  <span className="uppercase">{p.method}{p.reference ? ` #${p.reference}` : ''}</span>
                  <span className="tabular-nums">{fmtRs(p.amount)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-between text-[10px] pt-0.5">
            <span>Paid ({data.paymentMethod.toUpperCase()})</span>
            <span className="font-bold tabular-nums">{fmtRs(data.amountPaid)}</span>
          </div>
          {(data.changeDue ?? 0) > 0 && (
            <div className="flex justify-between text-[10px] font-bold">
              <span>Change Return</span>
              <span className="tabular-nums">{fmtRs(data.changeDue!)}</span>
            </div>
          )}
          {data.outstanding > 0 && (
            <div className="flex justify-between text-[10px] font-bold text-rose-700">
              <span>Added to Khata</span>
              <span className="tabular-nums">{fmtRs(data.outstanding)}</span>
            </div>
          )}
        </div>

        {/* Dedicated Khata Summary Box (Khata Ledger 80mm or Khata balance enabled) */}
        {showKhata &&
          (isKhataTemplate ||
            (data.updatedKhataBalance !== null &&
              data.updatedKhataBalance !== undefined &&
              data.updatedKhataBalance > 0)) && (
            <div
              className={`rounded-lg p-2 text-[9px] space-y-0.5 ${
                isMono ? 'border border-black' : 'border border-slate-300 bg-slate-50'
              }`}
            >
              <p className="font-black uppercase tracking-wider text-[8px]" style={{ color: primary }}>
                Customer Account / Khata Summary
              </p>
              <div className="flex justify-between">
                <span>Previous Balance</span>
                <span className="tabular-nums">{fmtRs(data.previousKhataBalance ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span>Current Bill</span>
                <span className="tabular-nums">{fmtRs(data.total)}</span>
              </div>
              <div className="flex justify-between">
                <span>Paid Today</span>
                <span className="tabular-nums">-{fmtRs(data.amountPaid)}</span>
              </div>
              <div className="flex justify-between font-black border-t border-slate-300 pt-0.5 text-[10px]">
                <span>New Net Balance</span>
                <span className="tabular-nums">{fmtRs(data.updatedKhataBalance ?? data.outstanding)}</span>
              </div>
            </div>
          )}

        {/* Loyalty Points & Promo Block (Thermal 80mm / 58mm) */}
        {showLoyalty &&
          ((data.loyaltyPointsEarned ?? 0) > 0 ||
            (data.loyaltyPointsRedeemed ?? 0) > 0 ||
            Boolean(data.couponCode) ||
            (data.giftCardAmountPkr ?? 0) > 0) && (
            <div
              className={`rounded-lg p-2 text-[9px] space-y-0.5 text-center ${
                isMono ? 'border border-black' : 'border border-amber-300 bg-amber-50/50'
              }`}
            >
              {data.couponCode && (
                <div className="flex justify-between font-bold">
                  <span>Promo ({data.couponCode})</span>
                  <span className="tabular-nums">-{fmtRs(data.couponDiscountPkr ?? 0)}</span>
                </div>
              )}
              {(data.loyaltyPointsRedeemed ?? 0) > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Pts Redeemed ({data.loyaltyPointsRedeemed})</span>
                  <span className="tabular-nums">-{fmtRs(data.loyaltyDiscountPkr ?? 0)}</span>
                </div>
              )}
              {(data.giftCardAmountPkr ?? 0) > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Gift Card Redeemed</span>
                  <span className="tabular-nums">{fmtRs(data.giftCardAmountPkr ?? 0)}</span>
                </div>
              )}
              {((data.loyaltyPointsEarned ?? 0) > 0 ||
                (data.customerLoyaltyBalance !== null && data.customerLoyaltyBalance !== undefined)) && (
                <div className="font-black pt-0.5 border-t border-slate-300">
                  Points Earned: +{data.loyaltyPointsEarned ?? 0} | Total Points:{' '}
                  {(data.customerLoyaltyBalance ?? 0).toLocaleString()}
                </div>
              )}
            </div>
          )}

        {/* FBR Fiscal Verification Block (Hidden unless enabled) */}
        {showFbrBlock && fbrQrPayload && (
          <div
            className={`rounded-lg p-2 text-center space-y-1 ${
              isMono ? 'border border-black' : 'border border-emerald-300 bg-emerald-50/40'
            }`}
          >
            <p className="text-[9px] font-black uppercase tracking-wider text-emerald-900">
              FBR POS Verified Fiscal Invoice
            </p>
            <p className="text-[9px] font-mono font-bold text-slate-900">
              {data.fbrInvoiceNumber || `${resolvedPosId || '145892'}-PREVIEW`}
            </p>
            {resolvedPosId && <p className="text-[8px] text-slate-600">POSID: {resolvedPosId}</p>}
            <div className="flex justify-center pt-0.5">
              <QrBlock
                content={fbrQrPayload}
                sizeClass="h-16 w-16"
                title="Verify on FBR Tax Asaan"
                mono={isMono}
              />
            </div>
          </div>
        )}

        {/* Digital E-Receipt QR & Return Barcode */}
        {(digitalQrEnabled || showBarcode) && (
          <div
            className={`pt-1 ${
              isModernCard && digitalQrEnabled && showBarcode
                ? 'grid grid-cols-2 items-center gap-2'
                : 'flex flex-col items-center gap-2'
            }`}
          >
            {digitalQrEnabled && (
              <QrBlock
                content={digitalUrl}
                sizeClass={is58mm ? 'h-14 w-14' : 'h-16 w-16'}
                title="Digital E-Receipt"
                subtitle="Scan for PDF & Warranty"
                mono={isMono}
              />
            )}
            {showBarcode && (
              <div className="w-full max-w-[190px] mx-auto">
                <ReceiptBarcode
                  value={data.saleNumber}
                  height={is58mm ? 24 : 30}
                  fontSize={is58mm ? 8 : 9}
                />
              </div>
            )}
          </div>
        )}

        {/* Return Policy, Numbered Terms & Custom Footer Note */}
        <div className="space-y-1.5 pt-1.5 border-t border-dashed border-slate-400 text-[8.5px] text-slate-600">
          {resolvedReturnPolicy && !isMiniUltra && (
            <p className="text-center font-semibold text-slate-700 leading-snug">{resolvedReturnPolicy}</p>
          )}
          {clauses.length > 0 && !isMiniUltra && (
            <div
              className={
                isElectronicsPro && !isMono
                  ? 'rounded-lg border border-amber-300 bg-amber-50/50 p-2 text-left text-slate-800'
                  : 'text-left'
              }
            >
              <p className="font-bold uppercase text-[8px] mb-0.5 text-slate-700">
                Terms &amp; Warranty Conditions:
              </p>
              <ol className="list-decimal list-inside space-y-0.5">
                {clauses.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ol>
            </div>
          )}
          {resolvedFooterNote && (
            <p className="text-center text-[9.5px] font-bold text-slate-800 pt-0.5">{resolvedFooterNote}</p>
          )}
          {showPoweredBy && (
            <p className="text-center text-[8px] text-slate-400 pt-0.5">Powered by Dharix Retail ERP</p>
          )}
        </div>
      </div>
    </article>
  );
}
