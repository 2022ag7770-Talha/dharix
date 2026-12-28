import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { calculateShiftExpectedCash } from '../src/common/utils/shift-cash';
import { SalesService } from '../src/modules/sales/sales.module';
import { SyncService } from '../src/modules/sync/sync.module';

describe('Cross-Sprint Consistency Audit & Stabilization (Sprints 1–18)', () => {
  it('computes identical shift Expected Cash = Opening + Cash Sales + Cash Khata + Cash Gift Cards - Cash Refunds - Cash Expenses', async () => {
    const prisma: any = {
      sale: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 's-1',
            status: 'COMPLETED',
            subtotal: new Prisma.Decimal(10000),
            discount: new Prisma.Decimal(500),
            taxAmount: new Prisma.Decimal(0),
            total: new Prisma.Decimal(9500),
            amountPaid: new Prisma.Decimal(9500),
            outstanding: new Prisma.Decimal(0),
            paymentMethod: 'cash',
            payments: [{ method: 'cash', amount: new Prisma.Decimal(9500) }],
            items: [{ productId: 'p-1', productName: 'Adapter', quantity: 2, unitCost: new Prisma.Decimal(3000) }],
          },
        ]),
      },
      saleReturn: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'r-1',
            originalSaleId: 's-old',
            refundMethod: 'CASH',
            totalRefundAmount: new Prisma.Decimal(1200),
            netCashRefunded: new Prisma.Decimal(1200),
          },
        ]),
      },
      customerLedgerEntry: {
        findMany: vi.fn().mockResolvedValue([
          { creditAmount: new Prisma.Decimal(3000), amount: new Prisma.Decimal(3000) },
        ]),
      },
      expense: {
        findMany: vi.fn().mockResolvedValue([{ amount: new Prisma.Decimal(800) }]),
      },
      giftCardTransaction: {
        findMany: vi.fn().mockResolvedValue([{ amountPkr: new Prisma.Decimal(2500) }]),
      },
    };

    const result = await calculateShiftExpectedCash(prisma, {
      businessId: 'biz-1',
      companyId: 'comp-1',
      storeId: 'store-1',
      shiftId: 'shift-1',
      openingFloat: 5000,
      from: new Date('2026-12-14T00:00:00Z'),
    });

    // 5000 + 9500 + 3000 + 2500 - 1200 - 800 = 18000
    expect(result.openingFloat).toBe(5000);
    expect(result.cashSales).toBe(9500);
    expect(result.cashKhataCollections).toBe(3000);
    expect(result.cashGiftCardSales).toBe(2500);
    expect(result.cashRefunds).toBe(1200);
    expect(result.cashDrawerExpenses).toBe(800);
    expect(result.expectedCash).toBe(18000);
  });

  it('enforces unified ProductSerial POS guard blocking DEFECTIVE, IN_TRANSIT, DISCREPANCY_MISSING, SOLD, and wrong-branch serials', async () => {
    const runWithExistingSerial = async (existingSerial: any) => {
      const tx: any = {
        product: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'p-phone',
              name: 'iPhone 18 Pro',
              sku: 'IP18',
              salePrice: new Prisma.Decimal(499999),
              costPrice: new Prisma.Decimal(465000),
              taxRate: new Prisma.Decimal(0),
              requiresSerial: true,
              trackSerials: true,
              serialLabel: 'IMEI',
              inventoryItems: [{ id: 'inv-1', available: 5, onHand: 5 }],
            },
          ]),
          update: vi.fn().mockResolvedValue({}),
        },
        business: { findUnique: vi.fn().mockResolvedValue({ defaultTaxRate: 0, isFbrEnabled: false }) },
        sale: {
          create: vi.fn().mockResolvedValue({ id: 's-1', saleNumber: 'SALE-1' }),
          findUnique: vi.fn().mockResolvedValue({ id: 's-1' }),
        },
        saleItem: { create: vi.fn().mockResolvedValue({ id: 'si-1' }) },
        productSerial: {
          findFirst: vi.fn().mockResolvedValue(existingSerial),
          update: vi.fn().mockResolvedValue({}),
          create: vi.fn().mockResolvedValue({}),
        },
        inventoryItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        inventoryMovement: { create: vi.fn().mockResolvedValue({}) },
        payment: { create: vi.fn().mockResolvedValue({}) },
        $transaction: vi.fn(async (cb: any) => cb(tx)),
      };
      const salesService = new SalesService(tx);
      return salesService.createSale(
        'biz-1',
        {
          items: [{ productId: 'p-phone', quantity: 1, serialNumbers: ['358901245678999'] }],
          paymentMethod: 'cash',
          amountPaid: 500000,
        },
        'u-1',
        { companyId: 'comp-1', storeId: 'store-isb', storeRole: 'COMPANY_OWNER' },
      );
    };

    for (const blocked of [
      { id: 'ser-1', status: 'DEFECTIVE', storeId: 'store-isb' },
      { id: 'ser-2', status: 'IN_TRANSIT', storeId: 'store-isb' },
      { id: 'ser-3', status: 'DISCREPANCY_MISSING', storeId: 'store-isb' },
      { id: 'ser-4', status: 'SOLD', storeId: 'store-isb' },
      { id: 'ser-5', status: 'IN_STOCK', storeId: 'store-other-city' },
    ]) {
      await expect(runWithExistingSerial(blocked)).rejects.toThrow(BadRequestException);
    }

    // Valid IN_STOCK or RETURNED at active store succeeds
    await expect(
      runWithExistingSerial({ id: 'ser-ok', status: 'RETURNED', storeId: 'store-isb' }),
    ).resolves.toBeTruthy();
  });

  it('replays offline Sale payload preserving couponCode, loyaltyPointsRedeemed, giftCardRedemptions, creditedSalespersonId, and capturedSerials', async () => {
    const saleCreates: any[] = [];
    const saleItemCreates: any[] = [];
    const tx: any = {
      sale: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(async ({ data }: any) => {
          saleCreates.push(data);
          return { id: 'sale-synced-1', saleNumber: data.saleNumber, ...data };
        }),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'p-1',
            name: 'Smartphone 4G',
            sku: 'PHN-4G',
            salePrice: new Prisma.Decimal(10000),
            costPrice: new Prisma.Decimal(8000),
            taxRate: new Prisma.Decimal(0),
            inventoryItems: [{ id: 'inv-1', available: 5, onHand: 5 }],
          },
        ]),
        update: vi.fn().mockResolvedValue({}),
      },
      customer: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'cust-1',
          outstandingBalance: new Prisma.Decimal(0),
          loyaltyPointsBalance: 300,
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      business: { findUnique: vi.fn().mockResolvedValue({ defaultTaxRate: 0, isFbrEnabled: false }) },
      promoCoupon: {
        findUnique: vi.fn().mockResolvedValue({ id: 'c-1', code: 'WELCOME10' }),
        update: vi.fn().mockResolvedValue({}),
      },
      couponRedemption: { create: vi.fn().mockResolvedValue({}) },
      giftCard: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'gc-1',
          cardCode: 'GC-1000-2026',
          status: 'ACTIVE',
          currentBalancePkr: new Prisma.Decimal(2500),
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      giftCardTransaction: { create: vi.fn().mockResolvedValue({}) },
      loyaltyLedgerEntry: { create: vi.fn().mockResolvedValue({}) },
      saleItem: {
        create: vi.fn(async ({ data }: any) => {
          saleItemCreates.push(data);
          return { id: 'si-1', ...data };
        }),
      },
      productSerial: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
      inventoryItem: { update: vi.fn().mockResolvedValue({ id: 'inv-1', onHand: 4, available: 4 }) },
      inventoryMovement: { create: vi.fn().mockResolvedValue({}) },
      customerLedgerEntry: { create: vi.fn().mockResolvedValue({}) },
      payment: { create: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn(async (cb: any) => cb(tx)),
    };

    const syncService = new SyncService(tx);
    const batchRes = await syncService.processBatch(
      'biz-1',
      'u-cashier',
      {
        operations: [
          {
            clientTransactionId: 'uuid-offline-1',
            offlineReceiptNumber: 'OFF-REG1-999',
            entityType: 'Sale',
            payload: {
              customerId: 'cust-1',
              creditedSalespersonId: 'u-floor-sales',
              couponCode: 'WELCOME10',
              couponDiscountPkr: 1000,
              loyaltyPointsRedeemed: 200,
              loyaltyDiscountPkr: 200,
              giftCardRedemptions: [{ cardCode: 'GC-1000-2026', amountPkr: 2500 }],
              paymentMethod: 'cash',
              amountPaid: 6300,
              items: [{ productId: 'p-1', quantity: 1, capturedSerials: ['358901245600001'] }],
            },
          },
        ],
      },
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
    );

    expect(batchRes.syncedCount).toBe(1);
    expect(saleCreates[0].soldByUserId).toBe('u-floor-sales');
    expect(saleCreates[0].couponCode).toBe('WELCOME10');
    expect(saleCreates[0].loyaltyPointsRedeemed).toBe(200);
    expect(Number(saleCreates[0].giftCardAmountPkr)).toBe(2500);
    expect(saleItemCreates[0].serialNumbers).toEqual(['358901245600001']);
  });
});
