export interface ShiftExpectedCashInputs {
  openingFloat: number;
  cashSales: number;
  cashKhataCollections?: number;
  cashGiftCardSales?: number;
  cashRefunds?: number;
  cashDrawerExpenses?: number;
}

/**
 * Frontend single-source-of-truth cash drawer formula matching backend `calculateShiftExpectedCash`:
 * Expected Cash = Opening Float + Cash Sales + Cash Khata Collections + Cash Gift Card Sales - Cash Refunds - Cash Drawer Expenses
 */
export function calculateShiftExpectedCash(input: ShiftExpectedCashInputs): number {
  const openingFloat = Number(input.openingFloat || 0);
  const cashSales = Number(input.cashSales || 0);
  const cashKhataCollections = Number(input.cashKhataCollections || 0);
  const cashGiftCardSales = Number(input.cashGiftCardSales || 0);
  const cashRefunds = Number(input.cashRefunds || 0);
  const cashDrawerExpenses = Number(input.cashDrawerExpenses || 0);
  return (
    Math.round(
      (openingFloat + cashSales + cashKhataCollections + cashGiftCardSales - cashRefunds - cashDrawerExpenses) * 100,
    ) / 100
  );
}
