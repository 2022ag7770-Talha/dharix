import { Prisma } from '@prisma/client';
import type { AppPrismaService } from '../services/prisma.service';

export interface ShiftExpectedCashParams {
  businessId: string;
  companyId?: string;
  storeId?: string;
  shiftId?: string;
  openingFloat?: number | Prisma.Decimal;
  from: Date;
  to?: Date | null;
}

export interface ShiftExpectedCashMetrics {
  openingFloat: number;
  cashSales: number;
  cashKhataCollections: number;
  cashGiftCardSales: number;
  cashRefunds: number;
  cashDrawerExpenses: number;
  /**
   * Canonical formula:
   * Expected Cash = Opening Float + Cash Sales + Cash Khata Collections + Cash Gift Card Sales - Cash Refunds - Cash Drawer Expenses
   */
  expectedCash: number;
  /** Total cash inflows excluding opening float (cashSales + cashKhataCollections + cashGiftCardSales) */
  totalCashInflows: number;
  /** Total cash outflows (cashRefunds + cashDrawerExpenses) */
  totalCashOutflows: number;
  grossSales: number;
  netSales: number;
  totalDiscounts: number;
  totalGst: number;
  completedCount: number;
  refundCount: number;
  khataIssued: number;
  totalCogs: number;
  estimatedGrossProfit: number;
  topItemText: string;
  paymentBreakdown: {
    cash: number;
    card: number;
    bank: number;
    easypaisa: number;
    jazzcash: number;
    gift_card: number;
    credit: number;
  };
}

/**
 * Single Source of Truth for Cash Drawer Expected Cash & Daily Closing Metrics.
 * Used identically by RegisterShiftsService (Z-Report / Current Shift), Today's Sales,
 * and NotificationsService (Daily Closing Owner Summary).
 */
export async function calculateShiftExpectedCash(
  prisma: AppPrismaService,
  params: ShiftExpectedCashParams,
): Promise<ShiftExpectedCashMetrics> {
  const { businessId, companyId, storeId, shiftId, from, to } = params;
  const dateFilter = { gte: from, ...(to ? { lte: to } : {}) };

  // Resolve openingFloat automatically from shiftId if not provided directly
  let openingFloatNum = Number(params.openingFloat ?? 0);
  if (params.openingFloat === undefined && shiftId && typeof prisma.registerShift?.findUnique === 'function') {
    const shiftRow = await prisma.registerShift.findUnique({
      where: { id: shiftId },
      select: { openingFloat: true },
    });
    openingFloatNum = Number(shiftRow?.openingFloat ?? 0);
  }

  const shiftOrDateFilter = shiftId
    ? {
        OR: [
          { shiftId },
          { shiftId: null, createdAt: dateFilter },
        ],
      }
    : { createdAt: dateFilter };

  const [sales, saleReturns, cashKhataEntries, cashDrawerExpenses, cashGiftCardTxns] = await Promise.all([
    prisma.sale.findMany({
      where: {
        businessId,
        ...(companyId ? { companyId } : {}),
        ...(storeId ? { storeId } : {}),
        ...(shiftId
          ? {
              OR: [
                { shiftId },
                { shiftId: null, createdAt: dateFilter },
              ],
            }
          : { createdAt: dateFilter }),
      },
      include: {
        payments: true,
        items: true,
      },
    }),
    typeof prisma.saleReturn?.findMany === 'function'
      ? prisma.saleReturn.findMany({
          where: {
            businessId,
            ...(companyId ? { companyId } : {}),
            ...(storeId ? { storeId } : {}),
            ...shiftOrDateFilter,
          },
          select: {
            id: true,
            originalSaleId: true,
            refundMethod: true,
            totalRefundAmount: true,
            netCashRefunded: true,
          },
        })
      : Promise.resolve([]),
    typeof prisma.customerLedgerEntry?.findMany === 'function'
      ? prisma.customerLedgerEntry.findMany({
          where: {
            businessId,
            ...(storeId ? { OR: [{ storeId }, { storeId: null }] } : {}),
            entryType: 'PAYMENT_RECEIVED',
            paymentMethod: 'CASH',
            ...shiftOrDateFilter,
          },
          select: { creditAmount: true, amount: true },
        })
      : Promise.resolve([]),
    typeof prisma.expense?.findMany === 'function'
      ? prisma.expense.findMany({
          where: {
            businessId,
            isActive: true,
            paymentMethod: 'CASH_DRAWER',
            ...(storeId ? { OR: [{ storeId }, { storeId: null }] } : {}),
            ...shiftOrDateFilter,
          },
          select: { amount: true },
        })
      : Promise.resolve([]),
    typeof prisma.giftCardTransaction?.findMany === 'function'
      ? prisma.giftCardTransaction.findMany({
          where: {
            type: 'ISSUED',
            paymentMethod: 'CASH',
            ...(storeId ? { OR: [{ storeId }, { storeId: null }] } : {}),
            ...(companyId ? { giftCard: { companyId } } : {}),
            ...shiftOrDateFilter,
          },
          select: { amountPkr: true },
        })
      : Promise.resolve([]),
  ]);

  const salesWithExplicitReturnRecords = new Set(saleReturns.map((r) => r.originalSaleId));

  let cashSales = new Prisma.Decimal(0);
  let cashKhataCollections = new Prisma.Decimal(0);
  let cashGiftCardSales = new Prisma.Decimal(0);
  let cashRefunds = new Prisma.Decimal(0);
  let cashDrawerExpensesTotal = new Prisma.Decimal(0);

  for (const col of cashKhataEntries) {
    const amt = new Prisma.Decimal(Number(col.creditAmount ?? 0) > 0 ? col.creditAmount : col.amount);
    cashKhataCollections = cashKhataCollections.add(amt);
  }
  for (const exp of cashDrawerExpenses) {
    cashDrawerExpensesTotal = cashDrawerExpensesTotal.add(new Prisma.Decimal(exp.amount ?? 0));
  }
  for (const gc of cashGiftCardTxns) {
    cashGiftCardSales = cashGiftCardSales.add(new Prisma.Decimal(gc.amountPkr ?? 0));
  }

  let refundCount = 0;
  let totalReturnsValue = new Prisma.Decimal(0);
  for (const ret of saleReturns) {
    refundCount += 1;
    totalReturnsValue = totalReturnsValue.add(new Prisma.Decimal(ret.totalRefundAmount ?? 0));
    const cashOut = new Prisma.Decimal(ret.netCashRefunded ?? 0);
    if (cashOut.gt(0)) {
      cashRefunds = cashRefunds.add(cashOut);
    } else if (ret.refundMethod === 'CASH') {
      cashRefunds = cashRefunds.add(new Prisma.Decimal(ret.totalRefundAmount ?? 0));
    }
  }

  const paymentBreakdown: Record<string, Prisma.Decimal> = {
    cash: new Prisma.Decimal(0),
    card: new Prisma.Decimal(0),
    bank: new Prisma.Decimal(0),
    easypaisa: new Prisma.Decimal(0),
    jazzcash: new Prisma.Decimal(0),
    gift_card: new Prisma.Decimal(0),
    credit: new Prisma.Decimal(0),
  };

  let grossSales = new Prisma.Decimal(0);
  let netSalesBilled = new Prisma.Decimal(0);
  let totalDiscounts = new Prisma.Decimal(0);
  let totalGst = new Prisma.Decimal(0);
  let khataIssued = new Prisma.Decimal(0);
  let totalCogs = new Prisma.Decimal(0);
  let completedCount = 0;

  const itemQtyMap = new Map<string, { name: string; qty: number }>();

  for (const sale of sales) {
    if (sale.status === 'VOID' || sale.status === 'RETURNED') {
      if (!salesWithExplicitReturnRecords.has(sale.id)) {
        refundCount += 1;
        if (sale.paymentMethod.toLowerCase() === 'cash') {
          cashRefunds = cashRefunds.add(sale.amountPaid);
        }
      }
      continue;
    }

    completedCount += 1;
    grossSales = grossSales.add(sale.subtotal);
    netSalesBilled = netSalesBilled.add(sale.total);
    totalDiscounts = totalDiscounts.add(sale.discount);
    totalGst = totalGst.add(sale.taxAmount ?? 0);

    if (sale.status === 'PARTIAL_RETURN' && !salesWithExplicitReturnRecords.has(sale.id) && sale.items?.length) {
      const returnedValue = sale.items.reduce(
        (acc, item) => acc.add(new Prisma.Decimal(item.unitPrice).mul(item.returnedQuantity ?? 0)),
        new Prisma.Decimal(0),
      );
      if (returnedValue.gt(0) && sale.paymentMethod.toLowerCase() === 'cash') {
        cashRefunds = cashRefunds.add(returnedValue);
        refundCount += 1;
      }
    }

    for (const item of sale.items ?? []) {
      const cost = new Prisma.Decimal(
        (item as { unitCostAtSale?: Prisma.Decimal | number | null }).unitCostAtSale ?? item.unitCost ?? 0,
      );
      totalCogs = totalCogs.add(cost.mul(item.quantity));
      const curr = itemQtyMap.get(item.productId) ?? { name: item.productName, qty: 0 };
      curr.qty += item.quantity;
      itemQtyMap.set(item.productId, curr);
    }

    if (sale.payments && sale.payments.length > 0) {
      for (const p of sale.payments) {
        const key = p.method.toLowerCase();
        paymentBreakdown[key] = (paymentBreakdown[key] ?? new Prisma.Decimal(0)).add(p.amount);
        if (key === 'cash') {
          cashSales = cashSales.add(p.amount);
        }
      }
    } else if (new Prisma.Decimal(sale.amountPaid).gt(0)) {
      const key = sale.paymentMethod.toLowerCase();
      if (key !== 'credit' && key !== 'split') {
        paymentBreakdown[key] = (paymentBreakdown[key] ?? new Prisma.Decimal(0)).add(sale.amountPaid);
        if (key === 'cash') {
          cashSales = cashSales.add(sale.amountPaid);
        }
      }
    }

    if (new Prisma.Decimal(sale.outstanding ?? 0).gt(0)) {
      paymentBreakdown.credit = paymentBreakdown.credit.add(sale.outstanding);
      khataIssued = khataIssued.add(sale.outstanding);
    }
  }

  let topItemText = 'N/A';
  let topQty = 0;
  for (const entry of itemQtyMap.values()) {
    if (entry.qty > topQty) {
      topQty = entry.qty;
      topItemText = `${entry.name} (${entry.qty} pcs)`;
    }
  }

  const openingDec = new Prisma.Decimal(openingFloatNum);
  const totalCashInflows = cashSales.add(cashKhataCollections).add(cashGiftCardSales);
  const totalCashOutflows = cashRefunds.add(cashDrawerExpensesTotal);
  const expectedCash = openingDec.add(totalCashInflows).sub(totalCashOutflows).toDecimalPlaces(2);
  const netSales = Prisma.Decimal.max(netSalesBilled.sub(totalReturnsValue), new Prisma.Decimal(0)).toDecimalPlaces(2);
  const estimatedGrossProfit = netSales.sub(totalCogs).toDecimalPlaces(2);

  return {
    openingFloat: openingDec.toDecimalPlaces(2).toNumber(),
    cashSales: cashSales.toDecimalPlaces(2).toNumber(),
    cashKhataCollections: cashKhataCollections.toDecimalPlaces(2).toNumber(),
    cashGiftCardSales: cashGiftCardSales.toDecimalPlaces(2).toNumber(),
    cashRefunds: cashRefunds.toDecimalPlaces(2).toNumber(),
    cashDrawerExpenses: cashDrawerExpensesTotal.toDecimalPlaces(2).toNumber(),
    expectedCash: expectedCash.toNumber(),
    totalCashInflows: totalCashInflows.toDecimalPlaces(2).toNumber(),
    totalCashOutflows: totalCashOutflows.toDecimalPlaces(2).toNumber(),
    grossSales: grossSales.toDecimalPlaces(2).toNumber(),
    netSales: netSales.toNumber(),
    totalDiscounts: totalDiscounts.toDecimalPlaces(2).toNumber(),
    totalGst: totalGst.toDecimalPlaces(2).toNumber(),
    completedCount,
    refundCount,
    khataIssued: khataIssued.toDecimalPlaces(2).toNumber(),
    totalCogs: totalCogs.toDecimalPlaces(2).toNumber(),
    estimatedGrossProfit: estimatedGrossProfit.toNumber(),
    topItemText,
    paymentBreakdown: {
      cash: paymentBreakdown.cash.toDecimalPlaces(2).toNumber(),
      card: paymentBreakdown.card.toDecimalPlaces(2).toNumber(),
      bank: paymentBreakdown.bank.toDecimalPlaces(2).toNumber(),
      easypaisa: paymentBreakdown.easypaisa.toDecimalPlaces(2).toNumber(),
      jazzcash: paymentBreakdown.jazzcash.toDecimalPlaces(2).toNumber(),
      gift_card: paymentBreakdown.gift_card.toDecimalPlaces(2).toNumber(),
      credit: paymentBreakdown.credit.toDecimalPlaces(2).toNumber(),
    },
  };
}
