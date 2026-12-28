import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { hashManagerPin } from '../src/common/utils/pin-hash';
import { CustomersService, normalizePkPhone } from '../src/modules/customers/customers.module';
import { RegisterShiftsService } from '../src/modules/pos-controls/pos-controls.module';
import { SalesService } from '../src/modules/sales/sales.module';

describe('Customer Khata Credit Ledger, Credit Limit PIN Override & Shift Cash Integration', () => {
  it('normalizes Pakistani mobile phone numbers cleanly', () => {
    expect(normalizePkPhone('+923001234567')).toBe('03001234567');
    expect(normalizePkPhone('923001234567')).toBe('03001234567');
    expect(normalizePkPhone('0300-123-4567')).toBe('03001234567');
  });

  it('blocks over-limit Khata checkout without Manager PIN and approves with valid 4-digit Manager PIN', async () => {
    const pinHash = hashManagerPin('2222');
    const ledgerCreates: unknown[] = [];

    const tx = {
      business: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'biz-1',
          defaultTaxRate: 0,
          maxSalespersonDiscountPercent: 5,
        }),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prod-1',
            name: 'Smartphone 4G 64GB',
            sku: 'DDR-PHN-64',
            salePrice: new Prisma.Decimal('8000.00'),
            costPrice: new Prisma.Decimal('6000.00'),
            taxRate: 0,
            inventoryItems: [{ id: 'inv-1', available: 10, onHand: 10 }],
          },
        ]),
        update: vi.fn(),
      },
      customer: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'cust-tariq',
          name: 'Tariq Mehmood',
          creditLimit: new Prisma.Decimal('10000.00'),
          outstandingBalance: new Prisma.Decimal('3200.00'),
          currentBalance: new Prisma.Decimal('3200.00'),
        }),
        update: vi.fn(),
      },
      storeUser: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'su-mgr',
            userId: 'mgr-1',
            companyId: 'comp-1',
            storeId: 'store-1',
            role: 'STORE_MANAGER',
            pinCode: pinHash,
            isActive: true,
          },
        ]),
      },
      sale: {
        create: vi.fn().mockImplementation(async ({ data }) => ({ id: 'sale-khata-1', ...data })),
        findUnique: vi.fn().mockResolvedValue({ id: 'sale-khata-1', saleNumber: 'SALE-KHATA-1' }),
      },
      saleItem: { create: vi.fn() },
      inventoryItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      inventoryMovement: { create: vi.fn() },
      payment: { create: vi.fn() },
      customerLedgerEntry: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          ledgerCreates.push(data);
          return data;
        }),
      },
    };

    const service = new SalesService({ $transaction: vi.fn((cb) => cb(tx)) } as never);

    // 3200 + 8000 = 11200 > 10000 limit (overage Rs. 1200) -> rejected without PIN
    await expect(
      service.createSale(
        'biz-1',
        {
          items: [{ productId: 'prod-1', quantity: 1 }],
          customerId: 'cust-tariq',
          amountPaid: 0,
          paymentMethod: 'credit',
        },
        'cashier-1',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toThrow(BadRequestException);

    // Same sale WITH valid Manager PIN '2222' -> approved & creates CREDIT_SALE ledger entry
    const approved = await service.createSale(
      'biz-1',
      {
        items: [{ productId: 'prod-1', quantity: 1 }],
        customerId: 'cust-tariq',
        amountPaid: 0,
        paymentMethod: 'credit',
        managerPin: '2222',
        overrideReason: 'Credit limit exceeded by Rs. 1,200 — approved by Manager',
      },
      'cashier-1',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
    );

    expect(approved).toBeTruthy();
    expect(tx.sale.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          approvedByUserId: 'mgr-1',
        }),
      }),
    );
    expect(ledgerCreates[0]).toMatchObject({
      entryType: 'CREDIT_SALE',
      debitAmount: new Prisma.Decimal('8000.00'),
      creditAmount: new Prisma.Decimal('0'),
      runningBalance: new Prisma.Decimal('11200.00'),
    });
  });

  it('collects partial Khata cash payment, links active RegisterShift, and adds it to Z-Report expectedCash', async () => {
    const customerUpdates: unknown[] = [];
    const ledgerCreates: unknown[] = [];

    const tx = {
      customer: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'cust-tariq',
          name: 'Tariq Mehmood',
          phone: '03001234567',
          whatsappNumber: '03001234567',
          creditLimit: new Prisma.Decimal('10000'),
          outstandingBalance: new Prisma.Decimal('3200'),
          currentBalance: new Prisma.Decimal('3200'),
        }),
        update: vi.fn().mockImplementation(async (args) => {
          customerUpdates.push(args);
          return args;
        }),
      },
      registerShift: {
        findFirst: vi.fn().mockResolvedValue({ id: 'shift-open-1' }),
      },
      customerLedgerEntry: {
        count: vi.fn().mockResolvedValue(1),
        create: vi.fn().mockImplementation(async ({ data }) => {
          ledgerCreates.push(data);
          return { id: 'cle-1', ...data };
        }),
      },
    };

    const customersService = new CustomersService({ $transaction: vi.fn((cb) => cb(tx)) } as never);
    const voucher = await customersService.collectKhataPayment(
      'biz-1',
      'cust-tariq',
      { amount: 1500, paymentMethod: 'CASH', notes: 'Counter collection' },
      'cashier-1',
      { companyId: 'comp-1', storeId: 'store-1' },
    );

    expect(voucher.previousBalance).toBe(3200);
    expect(voucher.amountPaid).toBe(1500);
    expect(voucher.remainingBalance).toBe(1700);
    expect(voucher.shiftLinked).toBe(true);
    expect(voucher.shiftId).toBe('shift-open-1');
    expect(ledgerCreates[0]).toMatchObject({
      entryType: 'PAYMENT_RECEIVED',
      paymentMethod: 'CASH',
      shiftId: 'shift-open-1',
      creditAmount: new Prisma.Decimal('1500'),
      runningBalance: new Prisma.Decimal('1700'),
    });

    // Verify RegisterShiftsService includes the Rs. 1,500 cash Khata collection in expectedCash
    const shiftsPrisma = {
      registerShift: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({
            id: 'shift-open-1',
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
            subtotal: new Prisma.Decimal('2000'),
            discount: new Prisma.Decimal('0'),
            taxAmount: new Prisma.Decimal('0'),
            total: new Prisma.Decimal('2000'),
            amountPaid: new Prisma.Decimal('2000'),
            outstanding: new Prisma.Decimal('0'),
            paymentMethod: 'cash',
            payments: [{ method: 'cash', amount: new Prisma.Decimal('2000') }],
          },
        ]),
      },
      saleReturn: { findMany: vi.fn().mockResolvedValue([]) },
      customerLedgerEntry: {
        findMany: vi.fn().mockResolvedValue([{ creditAmount: new Prisma.Decimal('1500'), amount: new Prisma.Decimal('1500') }]),
      },
    } as never;

    const shiftsService = new RegisterShiftsService(shiftsPrisma);
    const current = await shiftsService.getCurrentShift('biz-1', { storeId: 'store-1', storeRole: 'STORE_MANAGER' });
    // Opening Float 5000 + Cash Sales 2000 + Cash Khata Collection 1500 = 8500
    expect(current.shift?.expectedCash).toBe(8500);
  });
});
