export type StoreThemePresetId =
  | 'CLASSIC_NAVY'
  | 'ROYAL_GOLD'
  | 'EMERALD_MART'
  | 'CRIMSON_RETAIL'
  | 'MODERN_SLATE'
  | 'DARK_PRO';

export type ReceiptTemplateId =
  | 'DHARIX_DEFAULT_80MM'
  | 'MODERN_CARD_80MM'
  | 'ELECTRONICS_PRO_80MM'
  | 'SUPERMART_FAST_80MM'
  | 'FBR_FISCAL_80MM'
  | 'KHATA_LEDGER_80MM'
  | 'MONO_INK_SAVER_80MM'
  | 'MINI_EXPRESS_58MM'
  | 'MINI_MOBILE_58MM'
  | 'MINI_ULTRA_58MM'
  | 'A4_CORPORATE_CLASSIC'
  | 'A4_MODERN_ACCENT'
  | 'A4_ELECTRONICS_WARRANTY'
  | 'A4_WHOLESALE_KHATA'
  | 'A5_HALF_PAGE_SLIP';

export type ReceiptTemplateGroup = 'ALL' | '80MM' | '58MM' | 'A4_A5';

export interface StoreReceiptConfigData {
  templateId: ReceiptTemplateId | string;
  selectedTemplateId?: ReceiptTemplateId | string;
  paperWidth: '58mm' | '80mm' | 'A4' | 'A5' | string;
  paperSize?: '58mm' | '80mm' | 'A4' | 'A5' | string;
  invoiceTitle?: string;
  headerStyle: 'CENTERED_LOGO' | 'LEFT_ALIGNED_PRO' | 'BOXED_HEADER' | string;
  showStoreLogo: boolean;
  showStoreAddressAndPhone: boolean;
  showNtnStrn: boolean;
  showRegisterAndCashier?: boolean;
  showSalesperson?: boolean;
  showCashierAndSalesperson: boolean;
  showCustomerInfo?: boolean;
  showCustomerAndKhataBalance: boolean;
  showLoyaltyPoints?: boolean;
  showItemSku: boolean;
  showImeiSerials: boolean;
  showTaxBreakdownTable: boolean;
  showPaymentBreakdown?: boolean;
  enableDigitalInvoiceQr?: boolean;
  showPaymentQrCode: boolean;
  showInvoiceBarcode: boolean;
  fbrIntegrationEnabled?: boolean;
  showFbrFiscalBlock?: boolean;
  fbrPosId?: string | null;
  ntnNumber?: string | null;
  strnNumber?: string | null;
  fbrEnvironment?: 'SANDBOX' | 'PRODUCTION' | string;
  fbrApiEndpoint?: string | null;
  fbrApiToken?: string | null;
  showPoweredByFooter?: boolean;
  customHeaderNote?: string | null;
  customFooterPolicy: string;
  termsAndConditions?: string[] | null;
  termsClausesJson?: string[] | null;
  fontScale: 'COMPACT' | 'NORMAL' | 'LARGE' | string;
  receiptBusinessName?: string | null;
  receiptTagline?: string | null;
  receiptAddress?: string | null;
  receiptPhone?: string | null;
  receiptEmail?: string | null;
  receiptWebsite?: string | null;
  receiptNtn?: string | null;
  receiptStrn?: string | null;
  receiptFooterNote?: string | null;
  receiptReturnPolicy?: string | null;
  receiptAccentColor?: string | null;
  receiptShowLogo?: boolean;
  receiptShowCashier?: boolean;
  receiptShowSalesperson?: boolean;
  receiptShowCustomer?: boolean;
  receiptShowTaxBreakdown?: boolean;
  receiptShowKhataSummary?: boolean;
  receiptShowImeiSerial?: boolean;
}

export const DEFAULT_TERMS_CLAUSES: string[] = [
  'Goods sold can be exchanged within 7 days in unused condition with original receipt.',
  'Scan the Digital E-Receipt QR code anytime to verify or save a copy of this invoice.',
];

export const TERMS_CLAUSE_PRESETS: Record<
  'ELECTRONICS_WARRANTY' | 'SUPERMART_GROCERY' | 'FBR_TAX_EXEMPT',
  { label: string; clauses: string[] }
> = {
  ELECTRONICS_WARRANTY: {
    label: 'Mobile & Electronics Warranty',
    clauses: [
      '7-Day check warranty on box-packed devices with intact seal and original IMEI invoice.',
      'Physical damage, liquid damage, or unauthorized third-party repair voids warranty immediately.',
      'Manufacturer warranty claims are processed through authorized brand service centers.',
      'Scan the Digital E-Receipt QR code to verify IMEI and warranty eligibility online.',
    ],
  },
  SUPERMART_GROCERY: {
    label: 'Super Mart / Grocery',
    clauses: [
      'Unopened grocery items may be exchanged within 3 days with original printed or digital receipt.',
      'Chilled, dairy, and perishable items are non-returnable once sold.',
      'Thank you for shopping with us! Visit again.',
    ],
  },
  FBR_TAX_EXEMPT: {
    label: 'FBR Tax Exempt Supply Clauses',
    clauses: [
      'Zero-rated / exempt supplies are billed in accordance with applicable Sales Tax Act schedules.',
      'Verify fiscal invoice authenticity via FBR Tax Asaan mobile app or QR code above.',
      'All disputes are subject to local jurisdiction; original invoice is mandatory for adjustments.',
    ],
  },
};

export const DEFAULT_STORE_RECEIPT_CONFIG: StoreReceiptConfigData = {
  templateId: 'DHARIX_DEFAULT_80MM',
  selectedTemplateId: 'DHARIX_DEFAULT_80MM',
  paperWidth: '80mm',
  paperSize: '80mm',
  invoiceTitle: 'SALES INVOICE',
  headerStyle: 'CENTERED_LOGO',
  showStoreLogo: true,
  showStoreAddressAndPhone: true,
  showNtnStrn: true,
  showRegisterAndCashier: true,
  showSalesperson: true,
  showCashierAndSalesperson: true,
  showCustomerInfo: true,
  showCustomerAndKhataBalance: true,
  showLoyaltyPoints: true,
  showItemSku: true,
  showImeiSerials: true,
  showTaxBreakdownTable: true,
  showPaymentBreakdown: true,
  enableDigitalInvoiceQr: true,
  showPaymentQrCode: true,
  showInvoiceBarcode: true,
  fbrIntegrationEnabled: false,
  showFbrFiscalBlock: false,
  fbrPosId: '',
  ntnNumber: '',
  strnNumber: '',
  fbrEnvironment: 'SANDBOX',
  fbrApiEndpoint: '',
  fbrApiToken: '',
  showPoweredByFooter: true,
  customHeaderNote: '',
  customFooterPolicy: '7-Day Warranty on Box-Packed Items. No Cash Refund without Original Receipt.',
  termsClausesJson: [...DEFAULT_TERMS_CLAUSES],
  fontScale: 'NORMAL',
  receiptBusinessName: '',
  receiptTagline: '',
  receiptAddress: '',
  receiptPhone: '',
  receiptEmail: '',
  receiptWebsite: '',
  receiptNtn: '',
  receiptStrn: '',
  receiptFooterNote: 'Thank you for shopping with us!',
  receiptReturnPolicy: '7-day exchange with original box and receipt.',
  receiptAccentColor: '#0B1E3B',
  receiptShowLogo: true,
  receiptShowCashier: true,
  receiptShowSalesperson: true,
  receiptShowCustomer: true,
  receiptShowTaxBreakdown: true,
  receiptShowKhataSummary: true,
  receiptShowImeiSerial: true,
};

export function normalizeTemplateId(raw?: string | null): ReceiptTemplateId {
  switch (raw) {
    case 'THERMAL_COMPACT_80MM':
      return 'DHARIX_DEFAULT_80MM';
    case 'THERMAL_DETAILED_80MM':
      return 'ELECTRONICS_PRO_80MM';
    case 'THERMAL_MINI_58MM':
      return 'MINI_EXPRESS_58MM';
    case 'A4_CORPORATE_INVOICE':
      return 'A4_CORPORATE_CLASSIC';
    case 'A4_MODERN_GST_INVOICE':
      return 'A4_MODERN_ACCENT';
    case 'DHARIX_DEFAULT_80MM':
    case 'MODERN_CARD_80MM':
    case 'ELECTRONICS_PRO_80MM':
    case 'SUPERMART_FAST_80MM':
    case 'FBR_FISCAL_80MM':
    case 'KHATA_LEDGER_80MM':
    case 'MONO_INK_SAVER_80MM':
    case 'MINI_EXPRESS_58MM':
    case 'MINI_MOBILE_58MM':
    case 'MINI_ULTRA_58MM':
    case 'A4_CORPORATE_CLASSIC':
    case 'A4_MODERN_ACCENT':
    case 'A4_ELECTRONICS_WARRANTY':
    case 'A4_WHOLESALE_KHATA':
    case 'A5_HALF_PAGE_SLIP':
      return raw;
    default:
      return 'DHARIX_DEFAULT_80MM';
  }
}

export interface ThemePresetMeta {
  id: StoreThemePresetId;
  label: string;
  subtitle: string;
  primaryColor: string;
  accentColor: string;
  badgeBg: string;
}

export const STORE_THEME_PRESETS: ThemePresetMeta[] = [
  {
    id: 'CLASSIC_NAVY',
    label: 'Classic Dharix Navy',
    subtitle: 'Clean corporate navy & emerald accents',
    primaryColor: '#0B1E3B',
    accentColor: '#059669',
    badgeBg: '#EBF2FC',
  },
  {
    id: 'ROYAL_GOLD',
    label: 'Prince Royal Gold & Black',
    subtitle: 'Luxury gold & obsidian for mobile/electronics',
    primaryColor: '#B45309',
    accentColor: '#D97706',
    badgeBg: '#FEF3C7',
  },
  {
    id: 'EMERALD_MART',
    label: 'Emerald Super Mart',
    subtitle: 'Fresh grocery green & crisp highlights',
    primaryColor: '#047857',
    accentColor: '#10B981',
    badgeBg: '#D1FAE5',
  },
  {
    id: 'CRIMSON_RETAIL',
    label: 'Crimson Electronics',
    subtitle: 'Bold high-energy ruby & charcoal contrast',
    primaryColor: '#BE123C',
    accentColor: '#E11D48',
    badgeBg: '#FFE4E6',
  },
  {
    id: 'MODERN_SLATE',
    label: 'Modern Slate',
    subtitle: 'Minimalist architectural slate & sky blue',
    primaryColor: '#1E293B',
    accentColor: '#0284C7',
    badgeBg: '#E0F2FE',
  },
  {
    id: 'DARK_PRO',
    label: 'Midnight Dark',
    subtitle: 'Deep indigo & violet pro workspace',
    primaryColor: '#4338CA',
    accentColor: '#7C3AED',
    badgeBg: '#EDE9FE',
  },
];

export interface ReceiptTemplatePreset {
  id: ReceiptTemplateId;
  name: string;
  badge: string;
  group: Exclude<ReceiptTemplateGroup, 'ALL'>;
  paperSize: '80mm' | '58mm' | 'A4' | 'A5';
  description: string;
  defaults: Partial<StoreReceiptConfigData>;
}

export const RECEIPT_TEMPLATE_PRESETS: ReceiptTemplatePreset[] = [
  // ── 80MM THERMAL (7) ──
  {
    id: 'DHARIX_DEFAULT_80MM',
    name: 'Dharix Signature Retail',
    badge: '80mm · Default',
    group: '80MM',
    paperSize: '80mm',
    description: 'Brand accent header bar, centered logo, 2-col metadata, IMEI sub-lines, boxed Net Payable & Digital QR.',
    defaults: {
      templateId: 'DHARIX_DEFAULT_80MM',
      selectedTemplateId: 'DHARIX_DEFAULT_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      headerStyle: 'CENTERED_LOGO',
      enableDigitalInvoiceQr: true,
      showInvoiceBarcode: true,
      showImeiSerials: true,
      fontScale: 'NORMAL',
    },
  },
  {
    id: 'MODERN_CARD_80MM',
    name: 'Modern Storefront Card',
    badge: '80mm Card',
    group: '80MM',
    paperSize: '80mm',
    description: 'Rounded primary-colored header card, clean sans-serif item rows & side-by-side QR + Barcode footer.',
    defaults: {
      templateId: 'MODERN_CARD_80MM',
      selectedTemplateId: 'MODERN_CARD_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      headerStyle: 'BOXED_HEADER',
      enableDigitalInvoiceQr: true,
      showInvoiceBarcode: true,
      fontScale: 'NORMAL',
    },
  },
  {
    id: 'ELECTRONICS_PRO_80MM',
    name: 'Mobile & Gadget Warranty',
    badge: '80mm IMEI',
    group: '80MM',
    paperSize: '80mm',
    description: 'Highlighted IMEI / Serial badges per device, warranty terms box, salesperson credit & Digital QR.',
    defaults: {
      templateId: 'ELECTRONICS_PRO_80MM',
      selectedTemplateId: 'ELECTRONICS_PRO_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      headerStyle: 'BOXED_HEADER',
      showImeiSerials: true,
      showSalesperson: true,
      enableDigitalInvoiceQr: true,
      showInvoiceBarcode: true,
      fontScale: 'NORMAL',
    },
  },
  {
    id: 'SUPERMART_FAST_80MM',
    name: 'Super Mart Express',
    badge: '80mm Fast',
    group: '80MM',
    paperSize: '80mm',
    description: 'Compact single-line grocery columns (Item, Qty, Rate, Disc, Total) with savings highlight.',
    defaults: {
      templateId: 'SUPERMART_FAST_80MM',
      selectedTemplateId: 'SUPERMART_FAST_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      headerStyle: 'CENTERED_LOGO',
      showItemSku: false,
      enableDigitalInvoiceQr: true,
      fontScale: 'COMPACT',
    },
  },
  {
    id: 'FBR_FISCAL_80MM',
    name: 'FBR Fiscal Tax Receipt',
    badge: '80mm FBR',
    group: '80MM',
    paperSize: '80mm',
    description: 'NTN/STRN header, itemized GST rate & tax column, dedicated FBR POSID & verification QR box.',
    defaults: {
      templateId: 'FBR_FISCAL_80MM',
      selectedTemplateId: 'FBR_FISCAL_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      invoiceTitle: 'TAX INVOICE',
      showNtnStrn: true,
      showTaxBreakdownTable: true,
      showFbrFiscalBlock: true,
      enableDigitalInvoiceQr: true,
      fontScale: 'NORMAL',
    },
  },
  {
    id: 'KHATA_LEDGER_80MM',
    name: 'Account & Khata Slip',
    badge: '80mm Khata',
    group: '80MM',
    paperSize: '80mm',
    description: 'Bold Customer Ledger box highlighting Previous Khata, Current Bill, Paid Today & New Net Balance.',
    defaults: {
      templateId: 'KHATA_LEDGER_80MM',
      selectedTemplateId: 'KHATA_LEDGER_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      showCustomerInfo: true,
      showCustomerAndKhataBalance: true,
      enableDigitalInvoiceQr: true,
      fontScale: 'NORMAL',
    },
  },
  {
    id: 'MONO_INK_SAVER_80MM',
    name: 'High-Contrast Ink-Saver',
    badge: '80mm Mono',
    group: '80MM',
    paperSize: '80mm',
    description: 'Pure black-and-white zero-shading print layout engineered for older or high-speed thermal heads.',
    defaults: {
      templateId: 'MONO_INK_SAVER_80MM',
      selectedTemplateId: 'MONO_INK_SAVER_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      headerStyle: 'CENTERED_LOGO',
      enableDigitalInvoiceQr: true,
      fontScale: 'NORMAL',
    },
  },

  // ── 58MM MINI (3) ──
  {
    id: 'MINI_EXPRESS_58MM',
    name: 'Portable 58mm Standard',
    badge: '58mm Std',
    group: '58MM',
    paperSize: '58mm',
    description: 'Balanced narrow-roll receipt with wrapped 2-line titles, crisp totals & centered Digital QR.',
    defaults: {
      templateId: 'MINI_EXPRESS_58MM',
      selectedTemplateId: 'MINI_EXPRESS_58MM',
      paperWidth: '58mm',
      paperSize: '58mm',
      showItemSku: false,
      enableDigitalInvoiceQr: true,
      fontScale: 'COMPACT',
    },
  },
  {
    id: 'MINI_MOBILE_58MM',
    name: 'Portable 58mm IMEI & Courier',
    badge: '58mm IMEI',
    group: '58MM',
    paperSize: '58mm',
    description: 'Condensed 58mm slip preserving IMEI/Serial badges & customer phone for handheld POS terminals.',
    defaults: {
      templateId: 'MINI_MOBILE_58MM',
      selectedTemplateId: 'MINI_MOBILE_58MM',
      paperWidth: '58mm',
      paperSize: '58mm',
      showImeiSerials: true,
      showCustomerInfo: true,
      enableDigitalInvoiceQr: true,
      fontScale: 'COMPACT',
    },
  },
  {
    id: 'MINI_ULTRA_58MM',
    name: 'Ultra-Compact Cash Memo',
    badge: '58mm Mini',
    group: '58MM',
    paperSize: '58mm',
    description: 'Minimalist quick-slip showing Store Name, Receipt #, Items, Net Total & Digital QR.',
    defaults: {
      templateId: 'MINI_ULTRA_58MM',
      selectedTemplateId: 'MINI_ULTRA_58MM',
      paperWidth: '58mm',
      paperSize: '58mm',
      invoiceTitle: 'CASH MEMO',
      showItemSku: false,
      showTaxBreakdownTable: false,
      showInvoiceBarcode: false,
      enableDigitalInvoiceQr: true,
      fontScale: 'COMPACT',
    },
  },

  // ── A4 / A5 FULL PAGE (5) ──
  {
    id: 'A4_CORPORATE_CLASSIC',
    name: 'Corporate A4 Tax Invoice',
    badge: 'A4 Classic',
    group: 'A4_A5',
    paperSize: 'A4',
    description: 'Executive left logo, right Invoice Meta, bordered GST table, FBR/Digital QR & Authorized Stamp block.',
    defaults: {
      templateId: 'A4_CORPORATE_CLASSIC',
      selectedTemplateId: 'A4_CORPORATE_CLASSIC',
      paperWidth: 'A4',
      paperSize: 'A4',
      invoiceTitle: 'TAX INVOICE',
      headerStyle: 'LEFT_ALIGNED_PRO',
      showStoreLogo: true,
      showNtnStrn: true,
      showTaxBreakdownTable: true,
      enableDigitalInvoiceQr: true,
      showInvoiceBarcode: true,
      fontScale: 'NORMAL',
    },
  },
  {
    id: 'A4_MODERN_ACCENT',
    name: 'Modern Branded A4 Invoice',
    badge: 'A4 Modern',
    group: 'A4_A5',
    paperSize: 'A4',
    description: 'Top store-color accent banner strip, clean open-grid table, summary card & Digital E-Receipt QR.',
    defaults: {
      templateId: 'A4_MODERN_ACCENT',
      selectedTemplateId: 'A4_MODERN_ACCENT',
      paperWidth: 'A4',
      paperSize: 'A4',
      headerStyle: 'BOXED_HEADER',
      showStoreLogo: true,
      showPaymentBreakdown: true,
      enableDigitalInvoiceQr: true,
      fontScale: 'NORMAL',
    },
  },
  {
    id: 'A4_ELECTRONICS_WARRANTY',
    name: 'A4 Hardware & Warranty Cert.',
    badge: 'A4 IMEI',
    group: 'A4_A5',
    paperSize: 'A4',
    description: 'Dedicated IMEI/Serial & Warranty columns, Customer Phone/CNIC lines & official warranty clauses.',
    defaults: {
      templateId: 'A4_ELECTRONICS_WARRANTY',
      selectedTemplateId: 'A4_ELECTRONICS_WARRANTY',
      paperWidth: 'A4',
      paperSize: 'A4',
      invoiceTitle: 'WARRANTY INVOICE',
      showImeiSerials: true,
      showSalesperson: true,
      enableDigitalInvoiceQr: true,
      fontScale: 'NORMAL',
    },
  },
  {
    id: 'A4_WHOLESALE_KHATA',
    name: 'A4 Dealer & Wholesale Ledger',
    badge: 'A4 Khata',
    group: 'A4_A5',
    paperSize: 'A4',
    description: 'B2B wholesale invoice showing discount tiers, Previous Balance, Current Bill, Paid & Closing Khata.',
    defaults: {
      templateId: 'A4_WHOLESALE_KHATA',
      selectedTemplateId: 'A4_WHOLESALE_KHATA',
      paperWidth: 'A4',
      paperSize: 'A4',
      invoiceTitle: 'WHOLESALE INVOICE',
      showCustomerAndKhataBalance: true,
      showPaymentBreakdown: true,
      enableDigitalInvoiceQr: true,
      fontScale: 'NORMAL',
    },
  },
  {
    id: 'A5_HALF_PAGE_SLIP',
    name: 'A5 Compact Counter Invoice',
    badge: 'A5 Half-Page',
    group: 'A4_A5',
    paperSize: 'A5',
    description: 'Half-page counter invoice tailored for A5 laser or dot-matrix retail billing desks.',
    defaults: {
      templateId: 'A5_HALF_PAGE_SLIP',
      selectedTemplateId: 'A5_HALF_PAGE_SLIP',
      paperWidth: 'A5',
      paperSize: 'A5',
      headerStyle: 'LEFT_ALIGNED_PRO',
      enableDigitalInvoiceQr: true,
      fontScale: 'COMPACT',
    },
  },
];

export function hexToHslTriplet(hex: string): { h: number; s: number; l: number; css: string } {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { h: 216, s: 67, l: 27, css: '216 67% 27%' };
  }
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  const hDeg = Math.round(h * 360);
  const sPct = Math.round(s * 100);
  const lPct = Math.round(l * 100);
  return { h: hDeg, s: sPct, l: lPct, css: `${hDeg} ${sPct}% ${lPct}%` };
}

export function applyStoreTheme(store?: {
  primaryColor?: string | null;
  accentColor?: string | null;
  themePreset?: string | null;
} | null) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const preset = STORE_THEME_PRESETS.find((p) => p.id === store?.themePreset);
  const rawPrimary = store?.primaryColor || preset?.primaryColor || '#0B1E3B';
  const isClassicNavy =
    rawPrimary.toUpperCase() === '#0B1E3B' ||
    rawPrimary.toUpperCase() === '#11284B' ||
    store?.themePreset === 'CLASSIC_NAVY';
  const primaryHex = isClassicNavy ? '#0B1E3B' : rawPrimary;
  const accentHex = store?.accentColor || preset?.accentColor || '#059669';
  const badgeBg = isClassicNavy ? '#EFF6FF' : preset?.badgeBg || '#EFF6FF';

  const primaryHsl = hexToHslTriplet(primaryHex);
  const hoverL = Math.max(12, primaryHsl.l - 6);
  const darkPrimaryHsl = isClassicNavy
    ? '217 91% 60%'
    : `${primaryHsl.h} ${Math.max(primaryHsl.s, 72)}% ${Math.min(68, Math.max(primaryHsl.l, 58))}%`;
  const lightRingHsl = isClassicNavy ? '224 76% 48%' : primaryHsl.css;

  root.style.setProperty('--store-primary', primaryHex);
  root.style.setProperty('--store-primary-hover', `hsl(${primaryHsl.h} ${primaryHsl.s}% ${hoverL}%)`);
  root.style.setProperty('--store-accent', accentHex);
  root.style.setProperty('--store-badge-bg', badgeBg);
  root.style.setProperty('--store-primary-hsl', primaryHsl.css);
  root.style.setProperty('--store-primary-dark-hsl', darkPrimaryHsl);
  root.style.setProperty('--store-ring-hsl', lightRingHsl);
  // Never overwrite --primary or --ring inline so .dark overrides remain intact
  root.style.removeProperty('--primary');
  root.style.removeProperty('--ring');
}

export function resetStoreTheme() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--store-primary', '#0B1E3B');
  root.style.setProperty('--store-primary-hover', '#08152b');
  root.style.setProperty('--store-accent', '#059669');
  root.style.setProperty('--store-badge-bg', '#EFF6FF');
  root.style.removeProperty('--store-primary-hsl');
  root.style.removeProperty('--store-primary-dark-hsl');
  root.style.removeProperty('--store-ring-hsl');
  root.style.removeProperty('--primary');
  root.style.removeProperty('--ring');
}
