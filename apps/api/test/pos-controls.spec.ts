import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { hashManagerPin } from '../src/common/utils/pin-hash';
import { PosControlsService, RegisterShiftsService } from '../src/modules/pos-controls/pos-controls.module';
import { SalesService } from '../src/modules/sales/sales.module';

describe('POS Controls: Manager PIN Override, Register Shifts & Mandatory Serials', () => {
  it('verifies valid 4-digit Manager PIN, rejects invalid PIN, and blocks SALESPERSON from changing security settings', async () => {
    const auditCreates: unknown[] = [];
    const managerPinHash = hashManagerPin('2580');

    const prisma = {
      storeUser: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'su-1',
            userId: 'mgr-1',
            companyId: 'comp-1',
            storeId: 'store-1',
            role: 'STORE_MANAGER',
            pinCode: managerPinHash,
            isActive: true,
            user: { id: 'mgr-1', name: 'Ahsan Manager', email: 'ahsan@test.pk', isActive: true },
          },
        ]),
      },
      auditLog: {
        create: vi.fn().mockImplementation(async (args) => {
          auditCreates.push(args);
          return args;
        }),
      },
      business: {
        update: vi.fn(),
      },
    };

    const service = new PosControlsService(prisma as never);

    // SALESPERSON cannot update security settings
    await expect(
      service.updateSecuritySettings('biz-1', { maxSalespersonDiscountPercent: 20 }, { storeRole: 'SALESPERSON' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Invalid PIN rejected
    await expect(
      service.verifyPinForCompanyStore('biz-1', '9999', 'cashier-1', 'POS_DISCOUNT_OVERRIDE', 'Test', undefined, {
        companyId: 'comp-1',
        storeId: 'store-1',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Valid PIN approved & audited
    const result = await service.verifyPinForCompanyStore(
      'biz-1',
      '2580',
      'cashier-1',
      'POS_DISCOUNT_OVERRIDE',
      'Discount 15% over 5% limit',
      { discountPercent: 15 },
      { companyId: 'comp-1', storeId: 'store-1' },
    );
    expect(result.approved).toBe(true);
    expect(result.approvedByUserId).toBe('mgr-1');
    expect(result.approvedByName).toBe('Ahsan Manager');
    expect(auditCreates).toHaveLength(1);
  });

  it('computes RegisterShift expected cash, masks during blind-close for SALESPERSON, and calculates variance on close', async () => {
    const openedAt = new Date('2026-12-06T08:00:00Z');
    const openShiftRecord = {
      id: 'shift-1',
      businessId: 'biz-1',
      companyId: 'comp-1',
      storeId: 'store-1',
      registerNumber: 'Register #1',
      openedByUserId: 'user-1',
      openedAt,
      openingFloat: 5000,
      status: 'OPEN',
      notes: null,
      openedBy: { id: 'user-1', name: 'Ali Cashier', email: 'ali@test.pk' },
      store: { id: 'store-1', name: 'Main Branch', city: 'Lahore', registerNumber: 'Register #1' },
    };

    const prisma = {
      registerShift: {
        findFirst: vi.fn().mockImplementation(async (args) => {
          if (args.where.status === 'OPEN') return openShiftRecord;
          if (args.where.id === 'shift-1') return openShiftRecord;
          return null;
        }),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          ...openShiftRecord,
          ...data,
          closedBy: { id: 'mgr-1', name: 'Ahsan Manager', email: 'ahsan@test.pk' },
        })),
      },
      business: {
        findUnique: vi.fn().mockResolvedValue({ blindShiftClose: true }),
      },
      sale: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 's1',
            subtotal: 3000,
            discount: 0,
            taxAmount: 0,
            total: 3000,
            amountPaid: 3000,
            outstanding: 0,
            paymentMethod: 'cash',
            status: 'COMPLETED',
            payments: [{ method: 'cash', amount: 3000 }],
            items: [],
          },
          {
            id: 's2',
            subtotal: 500,
            discount: 0,
            taxAmount: 0,
            total: 500,
            amountPaid: 500,
            outstanding: 0,
            paymentMethod: 'cash',
            status: 'RETURNED',
            payments: [{ method: 'cash', amount: 500 }],
            items: [],
          },
        ]),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };

    const shiftsService = new RegisterShiftsService(prisma as never);

    // Blind close hides expectedCash from SALESPERSON
    const spView = await shiftsService.getCurrentShift('biz-1', {
      companyId: 'comp-1',
      storeId: 'store-1',
      storeRole: 'SALESPERSON',
    });
    expect(spView.blindShiftClose).toBe(true);
    expect(spView.shift?.expectedCash).toBeNull();

    // Manager sees exact expectedCash = 5000 + 3000 - 500 = 7500
    const mgrView = await shiftsService.getCurrentShift('biz-1', {
      companyId: 'comp-1',
      storeId: 'store-1',
      storeRole: 'STORE_MANAGER',
    });
    expect(mgrView.shift?.expectedCash).toBe(7500);

    // Closing shift with 7400 counted produces variance = -100
    const zReport = await shiftsService.closeShift(
      'biz-1',
      'shift-1',
      'mgr-1',
      { countedCash: 7400, notes: 'Evening close' },
      { companyId: 'comp-1', storeId: 'store-1' },
    );
    expect(zReport.expectedCash).toBe(7500);
    expect(zReport.countedCash).toBe(7400);
    expect(zReport.cashVariance).toBe(-100);
  });

  it('enforces mandatory IMEI/serial capture and SALESPERSON discount PIN override in SalesService.createSale', async () => {
    const managerPinHash = hashManagerPin('4321');
    const createdSerials: unknown[] = [];
    const createdSales: unknown[] = [];

    const tx = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prod-phone',
            name: 'Smartphone 4G 64GB',
            sku: 'PHONE-64',
            salePrice: 40000,
            costPrice: 32000,
            taxRate: 0,
            requiresSerial: true,
            trackSerials: true,
            serialLabel: 'IMEI',
            inventoryItems: [{ id: 'inv-1', available: 10 }],
          },
        ]),
        update: vi.fn().mockResolvedValue({}),
      },
      business: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'biz-1',
          name: 'Super Mart',
          defaultTaxRate: 0,
          isFbrEnabled: false,
          maxSalespersonDiscountPercent: 5,
          requireManagerPinForReturns: true,
        }),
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
      sale: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          createdSales.push(data);
          return { id: 'sale-1', ...data };
        }),
        findUnique: vi.fn().mockResolvedValue({ id: 'sale-1', saleNumber: 'SALE-1', items: [], payments: [] }),
      },
      saleItem: {
        create: vi.fn().mockImplementation(async ({ data }) => ({ id: 'si-1', ...data })),
      },
      productSerial: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async ({ data }) => {
          createdSerials.push(data);
          return data;
        }),
      },
      inventoryItem: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      inventoryMovement: {
        create: vi.fn().mockResolvedValue({}),
      },
      payment: {
        create: vi.fn().mockResolvedValue({}),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({}),
      },
    };

    const prisma = {
      $transaction: vi.fn().mockImplementation(async (fn) => fn(tx)),
    };

    const salesService = new SalesService(prisma as never);

    // Missing required IMEI blocks checkout
    await expect(
      salesService.createSale(
        'biz-1',
        {
          items: [{ productId: 'prod-phone', quantity: 1 }],
          amountPaid: 40000,
          paymentMethod: 'cash',
        },
        'cashier-1',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Discount > 5% without manager approval blocks SALESPERSON
    await expect(
      salesService.createSale(
        'biz-1',
        {
          items: [{ productId: 'prod-phone', quantity: 1, serialNumbers: ['356938035643809'] }],
          discount: 4000, // 10%
          amountPaid: 36000,
          paymentMethod: 'cash',
        },
        'cashier-1',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // With valid managerPin + IMEI + shiftId -> succeeds, creates ad-hoc ProductSerial, records approvedByUserId
    await salesService.createSale(
      'biz-1',
      {
        items: [{ productId: 'prod-phone', quantity: 1, serialNumbers: ['356938035643809'] }],
        discount: 4000,
        amountPaid: 36000,
        paymentMethod: 'cash',
        shiftId: 'shift-1',
        managerPin: '4321',
        overrideReason: 'VIP customer discount',
      },
      'cashier-1',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
    );

    expect(createdSerials).toHaveLength(1);
    expect((createdSerials[0] as { serialNumber: string }).serialNumber).toBe('356938035643809');
    expect((createdSales[0] as { approvedByUserId?: string; shiftId?: string }).approvedByUserId).toBe('mgr-1');
    expect((createdSales[0] as { shiftId?: string }).shiftId).toBe('shift-1');
  });
});
