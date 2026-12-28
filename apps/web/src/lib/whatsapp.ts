export type WhatsAppSettings = {
  headerNote: string;
  footerNote: string;
  defaultReminderLang: 'bilingual' | 'english';
};

export const DEFAULT_WHATSAPP_SETTINGS: WhatsAppSettings = {
  headerNote: 'Thank you for shopping with us!',
  footerNote: 'For remote transfer (EasyPaisa / JazzCash / Bank Raast), please reply for account details.',
  defaultReminderLang: 'bilingual',
};

function storageKey(scopeId?: string | null): string {
  return `dharix-whatsapp-settings:${scopeId || 'default'}`;
}

export function loadWhatsAppSettings(scopeId?: string | null): WhatsAppSettings {
  if (typeof window === 'undefined') return DEFAULT_WHATSAPP_SETTINGS;
  try {
    const raw = window.localStorage.getItem(storageKey(scopeId));
    if (!raw) return DEFAULT_WHATSAPP_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<WhatsAppSettings>;
    return {
      ...DEFAULT_WHATSAPP_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_WHATSAPP_SETTINGS;
  }
}

export function saveWhatsAppSettings(
  settings: WhatsAppSettings,
  scopeId?: string | null,
): WhatsAppSettings {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(storageKey(scopeId), JSON.stringify(settings));
  }
  return settings;
}

/**
 * Formats Pakistani and international phone numbers into wa.me international digits:
 * e.g. "03001234567" -> "923001234567", "+92 300-1234567" -> "923001234567".
 */
export function formatWhatsAppNumber(rawPhone?: string | null): string {
  if (!rawPhone) return '';
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0092') && digits.length >= 14) {
    return digits.slice(2);
  }
  if (digits.startsWith('92') && digits.length >= 12) {
    return digits;
  }
  if (digits.startsWith('03') && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }
  if (digits.startsWith('3') && digits.length === 10) {
    return `92${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const intl = formatWhatsAppNumber(phone);
  const encoded = encodeURIComponent(message);
  return intl ? `https://wa.me/${intl}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildReceiptWhatsAppMessage(params: {
  storeName: string;
  storePhone?: string | null;
  invoiceNumber: string;
  dateStr: string;
  customerName?: string | null;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    serials?: string[];
  }>;
  subtotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  paymentMethod: string;
  updatedKhataBalance?: number | null;
  settings?: WhatsAppSettings;
}): string {
  const cfg = params.settings ?? DEFAULT_WHATSAPP_SETTINGS;
  const lines: string[] = [];

  lines.push(`*${params.storeName.toUpperCase()}*`);
  if (params.storePhone) lines.push(`Tel: ${params.storePhone}`);
  if (cfg.headerNote.trim()) lines.push(cfg.headerNote.trim());
  lines.push('------------------------');
  lines.push(`*DIGITAL RECEIPT*`);
  lines.push(`Invoice #: ${params.invoiceNumber}`);
  lines.push(`Date: ${params.dateStr}`);
  if (params.customerName) lines.push(`Customer: ${params.customerName}`);
  lines.push('------------------------');

  for (const item of params.items) {
    lines.push(
      `• ${item.name} (${item.quantity} × Rs. ${item.unitPrice.toLocaleString()}) = *Rs. ${item.lineTotal.toLocaleString()}*`,
    );
    if (item.serials && item.serials.length > 0) {
      lines.push(`  IMEI/Serial: ${item.serials.join(', ')}`);
    }
  }

  lines.push('------------------------');
  lines.push(`Subtotal: Rs. ${params.subtotal.toLocaleString()}`);
  if (params.discount > 0) lines.push(`Discount: -Rs. ${params.discount.toLocaleString()}`);
  if (params.taxAmount > 0) lines.push(`GST / Tax: Rs. ${params.taxAmount.toLocaleString()}`);
  lines.push(`*Grand Total: Rs. ${params.total.toLocaleString()}*`);
  lines.push(`Paid (${params.paymentMethod.toUpperCase()}): Rs. ${params.amountPaid.toLocaleString()}`);

  const saleUnpaid = Math.max(0, params.total - params.amountPaid);
  if (saleUnpaid > 0) {
    lines.push(`Added to Khata: Rs. ${saleUnpaid.toLocaleString()}`);
  }
  if (
    params.updatedKhataBalance !== null &&
    params.updatedKhataBalance !== undefined &&
    params.updatedKhataBalance !== 0
  ) {
    lines.push(`*Updated Khata Balance: Rs. ${params.updatedKhataBalance.toLocaleString()}*`);
  }

  if (cfg.footerNote.trim()) {
    lines.push('------------------------');
    lines.push(cfg.footerNote.trim());
  }

  return lines.join('\n');
}

export function buildKhataPaymentWhatsAppMessage(params: {
  storeName: string;
  storePhone?: string | null;
  voucherNumber: string;
  customerName: string;
  dateStr: string;
  previousBalance: number;
  amountPaid: number;
  remainingBalance: number;
  paymentMethod: string;
  settings?: WhatsAppSettings;
}): string {
  const cfg = params.settings ?? DEFAULT_WHATSAPP_SETTINGS;
  const methodLabel = params.paymentMethod.replace('_', ' / ');
  const lines = [
    `*${params.storeName.toUpperCase()}*`,
    `*KHATA PAYMENT CONFIRMATION*`,
    `Voucher #: ${params.voucherNumber}`,
    `Date: ${params.dateStr}`,
    `Customer: ${params.customerName}`,
    '------------------------',
    `Previous Balance: Rs. ${params.previousBalance.toLocaleString()}`,
    `*Amount Received (${methodLabel}): Rs. ${params.amountPaid.toLocaleString()}*`,
    `*Remaining Khata Balance: Rs. ${params.remainingBalance.toLocaleString()}*`,
    '------------------------',
    `Thank you! JazakAllah Khair.`,
  ];
  if (params.storePhone) lines.push(`Contact: ${params.storePhone}`);
  if (cfg.footerNote.trim()) lines.push(cfg.footerNote.trim());
  return lines.join('\n');
}

export function buildKhataReminderWhatsAppMessage(params: {
  storeName: string;
  storePhone?: string | null;
  customerName: string;
  currentBalance: number;
  lastActivityDate?: string | null;
  language?: 'bilingual' | 'english';
  settings?: WhatsAppSettings;
}): string {
  const cfg = params.settings ?? DEFAULT_WHATSAPP_SETTINGS;
  const lang = params.language ?? cfg.defaultReminderLang ?? 'bilingual';

  if (lang === 'bilingual') {
    const lines = [
      `Assalam-o-Alaikum *${params.customerName}* Sahib,`,
      ``,
      `Yeh *${params.storeName}* ki taraf se aik polite Khata reminder hai.`,
      `Aap ka maujooda Khata balance *Rs. ${params.currentBalance.toLocaleString()}* due hai.`,
      ...(params.lastActivityDate ? [`Last activity / invoice date: ${params.lastActivityDate}`] : []),
      ``,
      `Meharbani farma kar apni sahoolat ke mutabiq payment clear kar dein. Shukriya!`,
      ...(cfg.footerNote.trim() ? [``, cfg.footerNote.trim()] : []),
      ...(params.storePhone ? [`Store Contact: ${params.storePhone}`] : []),
    ];
    return lines.join('\n');
  }

  const lines = [
    `Dear *${params.customerName}*,`,
    ``,
    `This is a polite payment reminder from *${params.storeName}*.`,
    `Your current pending Khata balance is *Rs. ${params.currentBalance.toLocaleString()}*.`,
    ...(params.lastActivityDate ? [`Last activity / invoice date: ${params.lastActivityDate}`] : []),
    ``,
    `Kindly arrange settlement at your earliest convenience. Thank you for your continued patronage!`,
    ...(cfg.footerNote.trim() ? [``, cfg.footerNote.trim()] : []),
    ...(params.storePhone ? [`Store Contact: ${params.storePhone}`] : []),
  ];
  return lines.join('\n');
}
