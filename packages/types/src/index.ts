export type ApiHealthResponse = {
  status: 'ok';
  database: 'connected';
};

export type BusinessSummary = {
  id: string;
  name: string;
  slug: string;
  email?: string | null;
  phone?: string | null;
  currency: string;
  timezone: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ProductSummary = {
  id: string;
  businessId: string;
  sku: string;
  name: string;
  stockQuantity: number;
  salePrice: number;
  isActive: boolean;
};

export type CustomerSummary = {
  id: string;
  businessId: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  outstandingBalance: number;
  isActive: boolean;
};

/**
 * Canonical ProductSerial lifecycle state machine across Inventory, POS, Returns, and Inter-Branch Transfers.
 */
export const PRODUCT_SERIAL_STATUSES = [
  'IN_STOCK',
  'IN_TRANSIT',
  'SOLD',
  'RETURNED',
  'DEFECTIVE',
  'DISCREPANCY_MISSING',
] as const;

export type ProductSerialStatus = (typeof PRODUCT_SERIAL_STATUSES)[number];

export const SELLABLE_SERIAL_STATUSES: readonly ProductSerialStatus[] = ['IN_STOCK', 'RETURNED'];

export type ShiftCashFormulaInput = {
  openingFloat: number;
  cashSales: number;
  cashKhataCollections: number;
  cashGiftCardSales: number;
  cashRefunds: number;
  cashDrawerExpenses: number;
};

export type ShiftExpectedCashBreakdown = ShiftCashFormulaInput & {
  expectedCash: number;
};

/**
 * Single source of truth for Cash Drawer expected balance:
 * Expected Cash = Opening Float + Cash Sales + Cash Khata Collections + Cash Gift Card Sales - Cash Refunds - Cash Drawer Expenses
 */
export function computeExpectedCashFormula(input: ShiftCashFormulaInput): ShiftExpectedCashBreakdown {
  const openingFloat = Number(input.openingFloat || 0);
  const cashSales = Number(input.cashSales || 0);
  const cashKhataCollections = Number(input.cashKhataCollections || 0);
  const cashGiftCardSales = Number(input.cashGiftCardSales || 0);
  const cashRefunds = Number(input.cashRefunds || 0);
  const cashDrawerExpenses = Number(input.cashDrawerExpenses || 0);

  const expectedCash =
    Math.round(
      (openingFloat + cashSales + cashKhataCollections + cashGiftCardSales - cashRefunds - cashDrawerExpenses) * 100,
    ) / 100;

  return {
    openingFloat,
    cashSales,
    cashKhataCollections,
    cashGiftCardSales,
    cashRefunds,
    cashDrawerExpenses,
    expectedCash,
  };
}
