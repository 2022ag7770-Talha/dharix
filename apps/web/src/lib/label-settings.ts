export type LabelFormatId =
  | 'thermal-50x25'
  | 'thermal-40x30'
  | 'a4-30up'
  | 'a4-48up'
  | 'shelf-80x35';

export type LabelPrintPreferences = {
  receiptWidth: '80mm' | '58mm';
  defaultFormat: LabelFormatId;
  showStoreName: boolean;
  showPrice: boolean;
  showTaxStatus: boolean;
  showSerialBarcode: boolean;
  a4MarginTopMm: number;
  a4MarginLeftMm: number;
};

export const DEFAULT_LABEL_PREFERENCES: LabelPrintPreferences = {
  receiptWidth: '80mm',
  defaultFormat: 'thermal-50x25',
  showStoreName: true,
  showPrice: true,
  showTaxStatus: true,
  showSerialBarcode: true,
  a4MarginTopMm: 12,
  a4MarginLeftMm: 6,
};

export const LABEL_FORMAT_META: Record<
  LabelFormatId,
  {
    id: LabelFormatId;
    label: string;
    shortLabel: string;
    category: 'thermal' | 'a4' | 'shelf';
    widthMm: number;
    heightMm: number;
    description: string;
    cols?: number;
    rows?: number;
  }
> = {
  'thermal-50x25': {
    id: 'thermal-50x25',
    label: 'Thermal Roll 50×25mm',
    shortLabel: '50×25mm Roll',
    category: 'thermal',
    widthMm: 50,
    heightMm: 25,
    description: 'Standard thermal barcode sticker roll (1 label per page break, zero margin)',
  },
  'thermal-40x30': {
    id: 'thermal-40x30',
    label: 'Thermal Roll 40×30mm',
    shortLabel: '40×30mm Roll',
    category: 'thermal',
    widthMm: 40,
    heightMm: 30,
    description: 'Compact square thermal roll for pharmacy, accessories & mobile boxes',
  },
  'a4-30up': {
    id: 'a4-30up',
    label: 'A4 Sticker Sheet (30-up · 3×10)',
    shortLabel: 'A4 30-up',
    category: 'a4',
    widthMm: 210,
    heightMm: 297,
    cols: 3,
    rows: 10,
    description: 'Standard 3 columns × 10 rows A4 die-cut laser/inkjet sticker sheet',
  },
  'a4-48up': {
    id: 'a4-48up',
    label: 'A4 Sticker Sheet (48-up · 4×12)',
    shortLabel: 'A4 48-up',
    category: 'a4',
    widthMm: 210,
    heightMm: 297,
    cols: 4,
    rows: 12,
    description: 'High-density 4 columns × 12 rows A4 die-cut sticker sheet',
  },
  'shelf-80x35': {
    id: 'shelf-80x35',
    label: 'Retail Shelf Edge Price Tag (80×35mm)',
    shortLabel: 'Shelf Tag 80×35mm',
    category: 'shelf',
    widthMm: 80,
    heightMm: 35,
    description: 'Bold price rack tag with unit/pack size, GST status & SKU barcode',
  },
};

function storageKey(scopeId?: string | null): string {
  return `dharix-label-prefs:${scopeId || 'default'}`;
}

export function loadLabelPreferences(scopeId?: string | null): LabelPrintPreferences {
  if (typeof window === 'undefined') return DEFAULT_LABEL_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(storageKey(scopeId));
    if (!raw) return DEFAULT_LABEL_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<LabelPrintPreferences>;
    return {
      ...DEFAULT_LABEL_PREFERENCES,
      ...parsed,
      a4MarginTopMm: Number.isFinite(Number(parsed.a4MarginTopMm))
        ? Math.max(0, Math.min(40, Number(parsed.a4MarginTopMm)))
        : DEFAULT_LABEL_PREFERENCES.a4MarginTopMm,
      a4MarginLeftMm: Number.isFinite(Number(parsed.a4MarginLeftMm))
        ? Math.max(0, Math.min(30, Number(parsed.a4MarginLeftMm)))
        : DEFAULT_LABEL_PREFERENCES.a4MarginLeftMm,
    };
  } catch {
    return DEFAULT_LABEL_PREFERENCES;
  }
}

export function saveLabelPreferences(
  prefs: LabelPrintPreferences,
  scopeId?: string | null,
): LabelPrintPreferences {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(storageKey(scopeId), JSON.stringify(prefs));
  }
  return prefs;
}
