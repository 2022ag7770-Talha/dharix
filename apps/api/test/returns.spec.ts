import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { hashManagerPin } from '../src/common/utils/pin-hash';
import { RegisterShiftsService } from '../src/modules/pos-controls/pos-controls.module';
import { SaleReturnsService } from '../src/modules/sales/returns.module';

describe('Sprint 2 Post-Sale Workflows: Returns, Exchanges, Serial Lifecycle & Shift Cash Impact', () => {
  it('computes proportional discount & GST refund, rejects mismatched IMEI & over-returns, and enforces condition-based restocking', async () => {
    const managerPinHash = hashManagerPin('2222');
    const serialUpdates: unknown[] = [];
    const productStockUpdates: unknown[] = [];

    const tx = {
      sale: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sale-1',
          saleNumber: 'SALE-1001',
          subtotal: 10000,
          discount: 1000, // 10% cart discount
          taxAmount: 900,
          total: 9900,
          amountPaid: 9900,
          outstanding: 0,
          paymentMethod: 'cash',
          status: 'COMPLETED',
          customer: null,
          business: { requireManagerPinForReturns: true, defaultTaxRate: 0 },
          items: [
            {
              id: 'si-1',
              productId: 'prod-1',
              productName: 'Smartphone 4G 64GB',
              sku: 'DDR-PHN-64',
              quantity: 2,
              returnedQuantity: 0,
              quantityReturned: 0,
              unitPrice: 5000,
              unitCost: 3500,
              taxRate: 10,
              taxAmount: 900,
              lineTotal: 10000,
              serialNumber: 'IMEI-AAA, IMEI-BBB',
              serialNumbers: ['IMEI-AAA', 'IMEI-BBB'],
              returnItems: [],
            },
          ],
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      storeUser: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'su-mgr',
            userId: 'mgr-1',
            companyId: 'comp-1',
            storeId: 'store-1',
            role: 'STORE_MANAGER',
            pinCode: managerPinHash,
            isActive: true,
          },
        ]),
      },
      saleReturn: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockImplementation(async ({ data }) => ({ id: 'ret-1', ...data })),
      },
      saleReturnItem: {
        create: vi.fn().mockResolvedValue({ id: 'sri-1' }),
      },
      saleItem: {
        update: vi.fn().mockResolvedValue({}),
        findMany: vi.fn().mockResolvedValue([{ id: 'si-1', quantity: 2, quantityReturned: 1, returnedQuantity: 1 }]),
      },
      inventoryItem: {
        findUnique: vi.fn().mockResolvedValue({ id: 'inv-1', available: 5 }),
        update: vi.fn().mockResolvedValue({}),
      },
      inventoryMovement: {
        create: vi.fn().mockResolvedValue({}),
      },
      product: {
        update: vi.fn().mockImplementation(async (args) => {
          productStockUpdates.push(args);
          return args;
        }),
      },
      productSerial: {
        updateMany: vi.fn().mockImplementation(async (args) => {
          serialUpdates.push(args);
          return { count: 1 };
        }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({}),
      },
    };

    const prisma = { $transaction: vi.fn().mockImplementation(async (fn) => fn(tx)) };
    const service = new SaleReturnsService(prisma as never);

    // 1. SALESPERSON without manager PIN is blocked
    await expect(
      service.processReturnOrExchange(
        'biz-1',
        {
          originalSaleId: 'sale-1',
          returnReason: 'DEFECTIVE',
          refundMethod: 'CASH',
          items: [{ originalSaleItemId: 'si-1', quantityReturned: 1, serialNumbers: ['IMEI-AAA'], restockCondition: 'DAMAGED_DEFECTIVE' }],
        },
        'sales-1',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // 2. Mismatched IMEI is strictly rejected
    await expect(
      service.processReturnOrExchange(
        'biz-1',
        {
          originalSaleId: 'sale-1',
          returnReason: 'DEFECTIVE',
          refundMethod: 'CASH',
          managerPin: '2222',
          items: [{ originalSaleItemId: 'si-1', quantityReturned: 1, serialNumbers: ['IMEI-WRONG'], restockCondition: 'RESELLABLE' }],
        },
        'sales-1',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // 3. Over-returning > purchased quantity is rejected
    await expect(
      service.processReturnOrExchange(
        'biz-1',
        {
          originalSaleId: 'sale-1',
          returnReason: 'DEFECTIVE',
          refundMethod: 'CASH',
          managerPin: '2222',
          items: [{ originalSaleItemId: 'si-1', quantityReturned: 3, serialNumbers: ['IMEI-AAA', 'IMEI-BBB'], restockCondition: 'RESELLABLE' }],
        },
        'sales-1',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // 4. Valid partial return (DAMAGED_DEFECTIVE): proportional refund = (5000 - 500) + 450 = 4950, does NOT restock, marks serial DEFECTIVE
    const defectiveResult = await service.processReturnOrExchange(
      'biz-1',
      {
        originalSaleId: 'sale-1',
        shiftId: 'shift-1',
        returnReason: 'DEFECTIVE',
        refundMethod: 'CASH',
        managerPin: '2222',
        items: [{ originalSaleItemId: 'si-1', quantityReturned: 1, serialNumbers: ['IMEI-AAA'], restockCondition: 'DAMAGED_DEFECTIVE' }],
      },
      'sales-1',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
    );

    expect(defectiveResult.totalRefundAmount).toBe(4950);
    expect(defectiveResult.taxRefunded).toBe(450);
    expect(defectiveResult.netCashRefunded).toBe(4950);
    expect(defectiveResult.approvedByUserId).toBe('mgr-1');
    expect(productStockUpdates).toHaveLength(0); // Defective item NOT restocked!
    expect((serialUpdates[0] as { data: { status: string } }).data.status).toBe('DEFECTIVE');
  });

  it('executes atomic same-transaction item exchange and deducts cash return refunds in RegisterShiftsService', async () => {
    const createdExchangeSales: unknown[] = [];

    const tx = {
      sale: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sale-orig',
          saleNumber: 'SALE-2001',
          subtotal: 30000,
          discount: 0,
          taxAmount: 0,
          total: 30000,
          amountPaid: 30000,
          outstanding: 0,
          paymentMethod: 'cash',
          status: 'COMPLETED',
          customerId: null,
          customer: null,
          business: { requireManagerPinForReturns: false, defaultTaxRate: 0 },
          items: [
            {
              id: 'si-orig',
              productId: 'prod-old',
              productName: 'Smartphone 4G',
              sku: 'PHN-4G',
              quantity: 1,
              returnedQuantity: 0,
              quantityReturned: 0,
              unitPrice: 30000,
              unitCost: 24000,
              taxRate: 0,
              taxAmount: 0,
              lineTotal: 30000,
              serialNumber: 'IMEI-OLD-1',
              serialNumbers: ['IMEI-OLD-1'],
              returnItems: [],
            },
          ],
        }),
        create: vi.fn().mockImplementation(async ({ data }) => {
          createdExchangeSales.push(data);
          return { id: 'sale-exc-1', ...data };
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prod-new',
            name: 'Smartphone 5G',
            sku: 'PHN-5G',
            salePrice: 45000,
            costPrice: 38000,
            taxRate: 0,
            requiresSerial: true,
            trackSerials: true,
            serialLabel: 'IMEI',
            inventoryItems: [{ id: 'inv-new', available: 10 }],
          },
        ]),
        update: vi.fn().mockResolvedValue({}),
      },
      saleReturn: {
        count: vi.fn().mockResolvedValue(4),
        create: vi.fn().mockImplementation(async ({ data }) => ({ id: 'ret-exc-1', ...data })),
      },
      saleReturnItem: { create: vi.fn().mockResolvedValue({ id: 'sri-1' }) },
      saleItem: {
        create: vi.fn().mockResolvedValue({ id: 'si-new' }),
        update: vi.fn().mockResolvedValue({}),
        findMany: vi.fn().mockResolvedValue([{ id: 'si-orig', quantity: 1, quantityReturned: 1, returnedQuantity: 1 }]),
      },
      inventoryItem: {
        findUnique: vi.fn().mockResolvedValue({ id: 'inv-old', available: 4 }),
        update: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      inventoryMovement: { create: vi.fn().mockResolvedValue({}) },
      productSerial: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
      payment: { create: vi.fn().mockResolvedValue({}) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };

    const prisma = { $transaction: vi.fn().mockImplementation(async (fn) => fn(tx)) };
    const returnsService = new SaleReturnsService(prisma as never);

    const exchangeResult = await returnsService.processReturnOrExchange(
      'biz-1',
      {
        originalSaleId: 'sale-orig',
        shiftId: 'shift-1',
        returnReason: 'CUSTOMER_CHANGED_MIND',
        refundMethod: 'EXCHANGE_OFFSET',
        items: [{ originalSaleItemId: 'si-orig', quantityReturned: 1, serialNumbers: ['IMEI-OLD-1'], restockCondition: 'RESELLABLE' }],
        exchange: {
          items: [{ productId: 'prod-new', quantity: 1, serialNumbers: ['IMEI-NEW-999'] }],
          paymentMethod: 'cash',
          amountPaid: 15000,
        },
      },
      'mgr-1',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'STORE_MANAGER' },
    );

    expect(exchangeResult.isExchange).toBe(true);
    expect(exchangeResult.totalRefundAmount).toBe(30000);
    expect(exchangeResult.netExchangeDifference).toBe(15000);
    expect(exchangeResult.netCashRefunded).toBe(0);
    expect(exchangeResult.exchangeSaleId).toBe('sale-exc-1');
    expect((createdExchangeSales[0] as { exchangeForReturnId?: string }).exchangeForReturnId).toBe('ret-exc-1');

    // Verify RegisterShift deducts SaleReturn.netCashRefunded from expectedCash
    const shiftPrisma = {
      registerShift: {
        findFirst: vi.fn().mockImplementation(async (args) =>
          args.where.status === 'OPEN'
            ? {
                id: 'shift-1',
                registerNumber: 'Register #1',
                status: 'OPEN',
                openedAt: new Date('2026-12-06T08:00:00Z'),
                openingFloat: 5000,
                openedBy: { id: 'u1', name: 'Owner', email: 'owner@dharix.com' },
                store: null,
              }
            : null,
        ),
      },
      business: { findUnique: vi.fn().mockResolvedValue({ blindShiftClose: false }) },
      sale: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'sale-orig',
            subtotal: 10000,
            discount: 0,
            taxAmount: 0,
            total: 10000,
            amountPaid: 10000,
            outstanding: 0,
            paymentMethod: 'cash',
            status: 'PARTIAL_RETURN',
            payments: [{ method: 'cash', amount: 10000 }],
            items: [],
          },
        ]),
      },
      saleReturn: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'ret-cash-1',
            originalSaleId: 'sale-orig',
            refundMethod: 'CASH',
            totalRefundAmount: 2500,
            netCashRefunded: 2500,
          },
        ]),
      },
    };

    const shiftsService = new RegisterShiftsService(shiftPrisma as never);
    const current = await shiftsService.getCurrentShift('biz-1', { storeRole: 'COMPANY_OWNER' });
    // Expected = 5000 opening float + 10000 cash sales - 2500 cash refund = 12500
    expect(current.shift?.cashSalesTotal).toBe(10000);
    expect(current.shift?.cashRefundsTotal).toBe(2500);
    expect(current.shift?.expectedCash).toBe(12500);
  });
});
