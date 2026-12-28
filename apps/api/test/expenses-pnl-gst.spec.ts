import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { ExpensesService } from '../src/modules/expenses/expenses.module';
import { RegisterShiftsService } from '../src/modules/pos-controls/pos-controls.module';
import { ReportsService } from '../src/modules/reports/reports.module';

describe('Expenses Tracker, Shift Cash Deduction, P&L Income Statement & FBR GST Summary', () => {
  it('blocks SALESPERSON from expenses and P&L, links CASH_DRAWER expense to active shift, and deducts from Z-Report expectedCash', async () => {
    const expCreates: unknown[] = [];
    const expPrisma = {
      expenseCategory: { findFirst: vi.fn().mockResolvedValue({ id: 'cat-1', name: 'Packaging & Thermal Rolls' }) },
      registerShift: { findFirst: vi.fn().mockResolvedValue({ id: 'shift-1' }) },
      expense: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          expCreates.push(data);
          return { id: 'exp-1', ...data };
        }),
      },
    } as never;

    const expService = new ExpensesService(expPrisma);

    await expect(
      expService.list('biz-1', undefined, undefined, { storeRole: 'SALESPERSON' }),
    ).rejects.toThrow(ForbiddenException);

    await expService.create(
      'biz-1',
      {
        category: 'Packaging & Thermal Rolls',
        title: 'Thermal Rolls Pack',
        description: 'Thermal Rolls Pack',
        amount: 1200,
        taxAmount: 180,
        paymentMethod: 'CASH_DRAWER',
        expenseDate: new Date().toISOString().slice(0, 10),
      },
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'STORE_MANAGER', userId: 'mgr-1' },
    );

    expect(expCreates[0]).toMatchObject({
      shiftId: 'shift-1',
      paymentMethod: 'CASH_DRAWER',
      amount: 1200,
      taxAmount: 180,
    });

    // Verify RegisterShift expectedCash = Opening Float (5000) + Cash Sales (3000) - Cash Drawer Expenses (1200) = 6800
    const shiftPrisma = {
      registerShift: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({
            id: 'shift-1',
            registerNumber: 'Register #1',
            status: 'OPEN',
            openedAt: new Date(Date.now() - 3600_000),
            openingFloat: new Prisma.Decimal('5000'),
            openedBy: { id: 'u1', name: 'Manager', email: 'm@d.com' },
            store: { id: 'store-1', name: 'Super Mart', city: 'Islamabad', registerNumber: 'Register #1' },
          })
          .mockResolvedValueOnce(null),
      },
      business: { findUnique: vi.fn().mockResolvedValue({ blindShiftClose: false }) },
      sale: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 's1',
            status: 'COMPLETED',
            subtotal: new Prisma.Decimal('3000'),
            discount: new Prisma.Decimal('0'),
            taxAmount: new Prisma.Decimal('0'),
            total: new Prisma.Decimal('3000'),
            amountPaid: new Prisma.Decimal('3000'),
            outstanding: new Prisma.Decimal('0'),
            paymentMethod: 'cash',
            payments: [{ method: 'cash', amount: new Prisma.Decimal('3000') }],
          },
        ]),
      },
      saleReturn: { findMany: vi.fn().mockResolvedValue([]) },
      customerLedgerEntry: { findMany: vi.fn().mockResolvedValue([]) },
      expense: { findMany: vi.fn().mockResolvedValue([{ amount: new Prisma.Decimal('1200') }]) },
    } as never;

    const shiftService = new RegisterShiftsService(shiftPrisma);
    const current = await shiftService.getCurrentShift('biz-1', { storeId: 'store-1', storeRole: 'STORE_MANAGER' });
    expect(current.shift?.expectedCash).toBe(6800);
  });

  it('computes accurate Retail P&L Income Statement using unitCostAtSale and FBR GST Slab Summary with Input GST offset', async () => {
    const today = new Date();
    const reportsPrisma = {
      business: {
        findUnique: vi.fn().mockResolvedValue({
          name: 'Dharix Demo Retail',
          ntn: '42101-1111111-1',
          strn: '3277876000001',
          fbrPosId: '78601',
        }),
      },
      company: { findUnique: vi.fn().mockResolvedValue({ planTier: 'PRO' }) },
      sale: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'sale-1',
            saleNumber: 'SALE-1001',
            status: 'COMPLETED',
            subtotal: new Prisma.Decimal('10000'),
            discount: new Prisma.Decimal('500'),
            taxAmount: new Prisma.Decimal('1710'), // 18% on 9500
            total: new Prisma.Decimal('11210'),
            fbrInvoiceNumber: '7860120260001',
            fbrSyncStatus: 'SYNCED',
            createdAt: today,
            customer: { name: 'Tariq Mehmood', phone: '03001234567' },
            items: [
              {
                id: 'si-1',
                quantity: 2,
                returnedQuantity: 0,
                quantityReturned: 0,
                unitCost: new Prisma.Decimal('4000'),
                unitCostAtSale: new Prisma.Decimal('3500'), // historical snapshot cost = 7000 total
                taxRate: new Prisma.Decimal('18'),
                taxAmount: new Prisma.Decimal('1710'),
                lineTotal: new Prisma.Decimal('10000'),
                returnItems: [],
              },
            ],
          },
        ]),
      },
      saleReturn: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'ret-1',
            originalSaleId: 'sale-1',
            totalRefundAmount: new Prisma.Decimal('1180'), // 1000 taxable + 180 GST
            taxRefunded: new Prisma.Decimal('180'),
            createdAt: today,
            items: [
              {
                lineRefundTotal: new Prisma.Decimal('1180'),
                taxRefunded: new Prisma.Decimal('180'),
                originalSaleItem: { taxRate: new Prisma.Decimal('18') },
              },
            ],
          },
        ]),
      },
      expense: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'e-1',
            category: 'Electricity & Utilities (WAPDA/IESCO)',
            amount: new Prisma.Decimal('1000'),
            taxAmount: new Prisma.Decimal('200'),
            expenseDate: today,
          },
        ]),
      },
    } as never;

    const service = new ReportsService(reportsPrisma);

    // Block SALESPERSON
    await expect(
      service.profitAndLoss('biz-1', {}, { storeRole: 'SALESPERSON' }),
    ).rejects.toThrow(ForbiddenException);

    // P&L Check:
    // Gross Sales = 10000, Discounts = 500, Returns (excl tax) = 1000 => Net Sales = 8500
    // COGS = 2 * 3500 (unitCostAtSale) = 7000 => Gross Profit = 1500
    // OPEX = 1000 => Net Operating Profit = 500
    const pnl = await service.profitAndLoss('biz-1', {}, { storeRole: 'COMPANY_OWNER' });
    expect(pnl.grossSalesRevenue).toBe(10000);
    expect(pnl.salesDiscounts).toBe(500);
    expect(pnl.customerReturns).toBe(1000);
    expect(pnl.netSalesRevenue).toBe(8500);
    expect(pnl.cogs).toBe(7000);
    expect(pnl.grossProfit).toBe(1500);
    expect(pnl.totalOperatingExpenses).toBe(1000);
    expect(pnl.netOperatingProfit).toBe(500);

    // FBR GST Summary Check:
    // Output GST = 1710, Reversed on Returns = 180 => Net Output GST = 1530
    // Input GST Claimable (Expense.taxAmount) = 200 => Net FBR GST Payable = 1330
    const gst = await service.fbrGstSummary('biz-1', {}, { storeRole: 'COMPANY_OWNER' });
    expect(gst.slabs).toHaveLength(1);
    expect(gst.slabs[0].taxRate).toBe(18);
    expect(gst.totals.totalOutputGst).toBe(1710);
    expect(gst.totals.totalGstReversed).toBe(180);
    expect(gst.totals.netOutputGst).toBe(1530);
    expect(gst.totals.inputGstClaimable).toBe(200);
    expect(gst.totals.netFbrGstPayable).toBe(1330);
    expect(gst.fbrFiscalizedCount).toBe(1);
  });
});
