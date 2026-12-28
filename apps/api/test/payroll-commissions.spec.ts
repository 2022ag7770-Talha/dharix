import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { hashManagerPin } from '../src/common/utils/pin-hash';
import { EmployeesService } from '../src/modules/employees/employees.module';
import { RegisterShiftsService } from '../src/modules/pos-controls/pos-controls.module';
import { SaleReturnsService } from '../src/modules/sales/returns.module';
import { SalesService } from '../src/modules/sales/sales.module';

describe('Salesperson Commissions, Attendance & Monthly Payroll', () => {
  it('computes net-of-GST commission with product customCommissionPercent override & soldByUserId attribution', async () => {
    const commissionCreates: Array<{ data: Record<string, unknown> }> = [];
    const tx: Record<string, unknown> = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prod-1',
            sku: 'PHN-1',
            name: 'Smartphone 4G',
            costPrice: new Prisma.Decimal(20000),
            salePrice: new Prisma.Decimal(30000),
            taxRate: new Prisma.Decimal(18),
            customCommissionPercent: new Prisma.Decimal(3.5),
            pctCode: '8517.1300',
            requiresSerial: false,
            trackSerials: false,
            inventoryItems: [{ id: 'inv-1', available: 10, onHand: 10 }],
            category: { id: 'cat-1', name: 'Phones', customCommissionPercent: null },
          },
          {
            id: 'prod-2',
            sku: 'TEA-1',
            name: 'Tea Pack',
            costPrice: new Prisma.Decimal(800),
            salePrice: new Prisma.Decimal(1000),
            taxRate: new Prisma.Decimal(0),
            customCommissionPercent: null,
            pctCode: null,
            requiresSerial: false,
            trackSerials: false,
            inventoryItems: [{ id: 'inv-2', available: 20, onHand: 20 }],
            category: { id: 'cat-2', name: 'Grocery', customCommissionPercent: null },
          },
        ]),
        update: vi.fn().mockResolvedValue({}),
      },
      business: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'biz-1',
          name: 'Dharix Mart',
          defaultTaxRate: new Prisma.Decimal(0),
          isFbrEnabled: false,
          maxSalespersonDiscountPercent: new Prisma.Decimal(10),
          requireManagerPinForReturns: true,
        }),
      },
      storeUser: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'su-sales',
          userId: 'user-floor-sales',
          companyId: 'comp-1',
          isActive: true,
          commissionType: 'PERCENT_OF_NET_SALE',
          commissionRate: new Prisma.Decimal(2.0),
          commissionTargetThreshold: new Prisma.Decimal(0),
        }),
      },
      sale: {
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'sale-comm-1',
          ...data,
        })),
        findUnique: vi.fn().mockResolvedValue({
          id: 'sale-comm-1',
          saleNumber: 'SALE-COMM-1',
          items: [],
          payments: [],
        }),
      },
      saleItem: { create: vi.fn().mockResolvedValue({ id: 'si-1' }) },
      inventoryItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      inventoryMovement: { create: vi.fn().mockResolvedValue({}) },
      payment: { create: vi.fn().mockResolvedValue({}) },
      commissionLedger: {
        create: vi.fn().mockImplementation(async (args) => {
          commissionCreates.push(args);
          return { id: 'cl-1', ...args.data };
        }),
      },
    };

    const prisma = { $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as unknown as never;
    const service = new SalesService(prisma);

    await service.createSale(
      'biz-1',
      {
        items: [
          { productId: 'prod-1', quantity: 1 }, // 30,000 * 3.5% = 1,050 (GST 18% excluded from basis!)
          { productId: 'prod-2', quantity: 2 }, // 2,000 * 2.0% = 40
        ],
        amountPaid: 40000,
        paymentMethod: 'cash',
        soldByUserId: 'user-floor-sales',
      },
      'user-cashier',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'STORE_MANAGER' },
    );

    expect(commissionCreates).toHaveLength(1);
    expect(commissionCreates[0]!.data.staffUserId).toBe('user-floor-sales');
    expect(commissionCreates[0]!.data.entryType).toBe('EARNED_ON_SALE');
    expect(Number(commissionCreates[0]!.data.netSaleBasis)).toBe(32000);
    // 1050 + 40 = 1090 (GST 5400 on smartphone is strictly excluded from commission basis)
    expect(Number(commissionCreates[0]!.data.commissionAmount)).toBe(1090);
  });

  it('inserts proportional negative CLAWBACK_ON_RETURN entry when items are returned', async () => {
    const commissionCreates: Array<{ data: Record<string, unknown> }> = [];
    const tx: Record<string, unknown> = {
      sale: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sale-1',
          businessId: 'biz-1',
          saleNumber: 'SALE-100',
          status: 'COMPLETED',
          subtotal: new Prisma.Decimal(20000),
          discount: new Prisma.Decimal(0),
          taxAmount: new Prisma.Decimal(0),
          total: new Prisma.Decimal(20000),
          outstanding: new Prisma.Decimal(0),
          customer: null,
          business: { requireManagerPinForReturns: false, defaultTaxRate: new Prisma.Decimal(0) },
          items: [
            {
              id: 'si-1',
              productId: 'prod-1',
              productName: 'Earbuds Pro',
              sku: 'EAR-1',
              quantity: 2,
              quantityReturned: 0,
              returnedQuantity: 0,
              unitPrice: new Prisma.Decimal(10000),
              unitCost: new Prisma.Decimal(6000),
              taxAmount: new Prisma.Decimal(0),
              serialNumbers: [],
              serialNumber: null,
              returnItems: [],
            },
          ],
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([{ id: 'prod-1', requiresSerial: false, trackSerials: false, serialLabel: 'Serial' }]),
        update: vi.fn().mockResolvedValue({}),
      },
      saleReturn: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({ id: 'ret-1', returnReceiptNumber: 'RET-2026-0001' }),
        findUnique: vi.fn().mockResolvedValue({ id: 'ret-1', returnReceiptNumber: 'RET-2026-0001', items: [] }),
      },
      saleReturnItem: { create: vi.fn().mockResolvedValue({}) },
      saleItem: {
        update: vi.fn().mockResolvedValue({}),
        findMany: vi.fn().mockResolvedValue([{ id: 'si-1', quantity: 2, quantityReturned: 1, returnedQuantity: 1 }]),
      },
      inventoryItem: {
        findUnique: vi.fn().mockResolvedValue({ id: 'inv-1' }),
        update: vi.fn().mockResolvedValue({}),
      },
      inventoryMovement: { create: vi.fn().mockResolvedValue({}) },
      commissionLedger: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'cl-orig',
          staffUserId: 'user-sales-1',
          companyId: 'comp-1',
          storeId: 'store-1',
          netSaleBasis: new Prisma.Decimal(20000),
          commissionAmount: new Prisma.Decimal(400), // 2% of 20,000
        }),
        create: vi.fn().mockImplementation(async (args) => {
          commissionCreates.push(args);
          return { id: 'cl-cb', ...args.data };
        }),
      },
    };

    const prisma = { $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as unknown as never;
    const returnsService = new SaleReturnsService(prisma);

    await returnsService.processReturnOrExchange(
      'biz-1',
      {
        originalSaleId: 'sale-1',
        returnReason: 'DEFECTIVE',
        refundMethod: 'CASH',
        items: [{ originalSaleItemId: 'si-1', quantityReturned: 1, restockCondition: 'RESELLABLE' }],
      },
      'user-manager',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'STORE_MANAGER' },
    );

    expect(commissionCreates).toHaveLength(1);
    expect(commissionCreates[0]!.data.entryType).toBe('CLAWBACK_ON_RETURN');
    expect(commissionCreates[0]!.data.staffUserId).toBe('user-sales-1');
    // Returned 1 of 2 units (10,000 of 20,000) -> proportional clawback = -200
    expect(Number(commissionCreates[0]!.data.commissionAmount)).toBe(-200);
  });

  it('auto-creates PRESENT attendance on RegisterShift open and supports POS PIN clock-in/out', async () => {
    const attCreates: Array<{ data: Record<string, unknown> }> = [];
    const prismaShift = {
      registerShift: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({
          id: 'shift-1',
          registerNumber: 'Register #1',
          openingFloat: new Prisma.Decimal(5000),
          expectedCash: new Prisma.Decimal(5000),
          openedBy: { id: 'user-1', name: 'Usman Ali', email: 'sales@dharix.com' },
          store: { id: 'store-1', name: 'Super Mart', city: 'Islamabad', registerNumber: 'Register #1' },
        }),
      },
      store: { findUnique: vi.fn().mockResolvedValue({ registerNumber: 'Register #1' }) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
      staffAttendance: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async (args) => {
          attCreates.push(args);
          return { id: 'att-1', ...args.data };
        }),
      },
    } as unknown as never;

    const registerShifts = new RegisterShiftsService(prismaShift);
    await registerShifts.openShift('biz-1', 'user-1', { openingFloat: 5000 }, { companyId: 'comp-1', storeId: 'store-1' });
    expect(attCreates).toHaveLength(1);
    expect(attCreates[0]!.data.status).toBe('PRESENT');
    expect(attCreates[0]!.data.shiftId).toBe('shift-1');

    // Now test POS 4-digit PIN clock-in and clock-out
    const hashed = hashManagerPin('3333');
    let storedAttendance: Record<string, unknown> | null = null;
    const prismaEmp = {
      company: { findUnique: vi.fn().mockResolvedValue({ id: 'comp-1', planTier: 'PRO' }) },
      storeUser: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'su-1',
            userId: 'user-sales-1',
            storeId: 'store-1',
            pinCode: hashed,
            isActive: true,
            user: { id: 'user-sales-1', name: 'Usman Ali', email: 'sales@dharix.com' },
          },
        ]),
      },
      staffAttendance: {
        findUnique: vi.fn().mockImplementation(async () => storedAttendance),
        create: vi.fn().mockImplementation(async ({ data }) => {
          storedAttendance = {
            id: 'att-pin-1',
            ...data,
            clockOutAt: null,
            staffUser: { id: 'user-sales-1', name: 'Usman Ali', email: 'sales@dharix.com' },
          };
          return storedAttendance;
        }),
        update: vi.fn().mockImplementation(async ({ data }) => {
          storedAttendance = { ...storedAttendance, ...data };
          return storedAttendance;
        }),
      },
    } as unknown as never;

    const empService = new EmployeesService(prismaEmp);
    const punchIn = await empService.punchAttendance(
      'biz-1',
      'user-manager',
      { action: 'IN', pin: '3333' },
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'STORE_MANAGER' },
    );
    expect(punchIn.staffName).toBe('Usman Ali');
    expect(punchIn.action).toBe('IN');

    const punchOut = await empService.punchAttendance(
      'biz-1',
      'user-manager',
      { action: 'OUT', pin: '3333' },
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'STORE_MANAGER' },
    );
    expect(punchOut.action).toBe('OUT');
    expect(Number((punchOut.attendance as { totalWorkedMinutes: number }).totalWorkedMinutes)).toBeGreaterThanOrEqual(1);
  });

  it('blocks SALESPERSON from team payroll/commissions and gates TRIAL accounts from payroll generation', async () => {
    const prismaTrial = {
      company: { findUnique: vi.fn().mockResolvedValue({ id: 'comp-trial', planTier: 'TRIAL' }) },
      storeUser: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'su-1',
            userId: 'u-1',
            role: 'SALESPERSON',
            storeId: 's-1',
            baseMonthlySalary: new Prisma.Decimal(35000),
            commissionRate: new Prisma.Decimal(2),
            pinCode: 'hashed',
            user: { id: 'u-1', name: 'Usman', email: 'sales@dharix.com' },
            store: { id: 's-1', name: 'Super Mart', city: 'Islamabad' },
          },
        ]),
      },
    } as unknown as never;

    const empService = new EmployeesService(prismaTrial);

    // SALESPERSON gets sanitized staff profiles without salary/commission fields
    const sanitized = await empService.listStaffProfiles('biz-1', {
      companyId: 'comp-trial',
      storeId: 's-1',
      storeRole: 'SALESPERSON',
    });
    expect(sanitized).toHaveLength(1);
    expect((sanitized[0] as Record<string, unknown>).baseMonthlySalary).toBeUndefined();

    // SALESPERSON blocked from team commissions and payroll
    await expect(
      empService.getCommissionsOverview('biz-1', '2026-12', undefined, { storeRole: 'SALESPERSON' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      empService.listPayrollRuns('biz-1', undefined, { storeRole: 'SALESPERSON' }),
    ).rejects.toThrow(ForbiddenException);

    // TRIAL Owner blocked from generating monthly payroll
    await expect(
      empService.generatePayrollRun(
        'biz-1',
        'user-trial-owner',
        { periodMonth: '2026-12' },
        { companyId: 'comp-trial', storeRole: 'COMPANY_OWNER' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('generates monthly payroll with absence deductions + unsettled commissions, then posts expense & locks commissions on markPaid', async () => {
    const createdExpenses: Array<{ data: Record<string, unknown> }> = [];
    const settledUpdates: Array<{ where: Record<string, unknown>; data: Record<string, unknown> }> = [];

    const txGenerate: Record<string, unknown> = {
      storeUser: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'su-sales',
            userId: 'u-sales',
            baseMonthlySalary: new Prisma.Decimal(30000), // 1,000/day
            bankAccountOrWallet: 'EasyPaisa 0311-4455667',
            user: { id: 'u-sales', name: 'Usman Ali', email: 'sales@dharix.com' },
          },
        ]),
      },
      staffAttendance: {
        findMany: vi.fn().mockResolvedValue([
          { staffUserId: 'u-sales', status: 'PRESENT' },
          { staffUserId: 'u-sales', status: 'ABSENT' }, // -1,000
          { staffUserId: 'u-sales', status: 'HALF_DAY' }, // -500
        ]),
      },
      commissionLedger: {
        findMany: vi.fn().mockResolvedValue([
          { staffUserId: 'u-sales', commissionAmount: new Prisma.Decimal(1200) },
          { staffUserId: 'u-sales', commissionAmount: new Prisma.Decimal(-200) }, // net +1,000
        ]),
      },
      payrollRun: {
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'run-1',
          ...data,
          store: { id: 'store-1', name: 'Super Mart', city: 'Islamabad' },
          processedBy: { id: 'u-owner', name: 'Owner' },
          items: data.items.create.map((it: Record<string, unknown>, idx: number) => ({
            id: `item-${idx + 1}`,
            ...it,
            staffUser: { id: 'u-sales', name: 'Usman Ali', email: 'sales@dharix.com' },
          })),
        })),
      },
    };

    const txMarkPaid: Record<string, unknown> = {
      payrollRun: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'run-1',
          periodMonth: '2026-12',
          storeId: 'store-1',
          status: 'DRAFT',
          totalGrossPayroll: new Prisma.Decimal(31000),
          totalNetPayable: new Prisma.Decimal(29500),
          store: { id: 'store-1', name: 'Super Mart' },
          items: [
            {
              id: 'item-1',
              staffUserId: 'u-sales',
              daysPresent: 1,
              daysAbsent: 1,
              daysHalf: 1,
              baseSalary: new Prisma.Decimal(30000),
              absenceDeduction: new Prisma.Decimal(1500),
              earnedCommission: new Prisma.Decimal(1000),
              bonuses: new Prisma.Decimal(0),
              advanceOrLoanDeduction: new Prisma.Decimal(0),
              netPayable: new Prisma.Decimal(29500),
              paymentMethod: 'EASYPAISA',
              paymentRef: null,
              staffUser: { id: 'u-sales', name: 'Usman Ali', email: 'sales@dharix.com' },
            },
          ],
        }),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'run-1',
          periodMonth: '2026-12',
          status: data.status,
          paidAt: data.paidAt,
          expenseId: data.expenseId,
          totalGrossPayroll: new Prisma.Decimal(31000),
          totalNetPayable: new Prisma.Decimal(29500),
          store: { id: 'store-1', name: 'Super Mart', city: 'Islamabad' },
          processedBy: { id: 'u-owner', name: 'Owner' },
          items: [
            {
              id: 'item-1',
              staffUserId: 'u-sales',
              daysPresent: 1,
              daysAbsent: 1,
              daysHalf: 1,
              baseSalary: new Prisma.Decimal(30000),
              absenceDeduction: new Prisma.Decimal(1500),
              earnedCommission: new Prisma.Decimal(1000),
              bonuses: new Prisma.Decimal(0),
              advanceOrLoanDeduction: new Prisma.Decimal(0),
              netPayable: new Prisma.Decimal(29500),
              paymentMethod: 'EASYPAISA',
              paymentRef: null,
              staffUser: { id: 'u-sales', name: 'Usman Ali', email: 'sales@dharix.com' },
            },
          ],
        })),
      },
      commissionLedger: {
        updateMany: vi.fn().mockImplementation(async (args) => {
          settledUpdates.push(args);
          return { count: 2 };
        }),
      },
      expenseCategory: {
        findFirst: vi.fn().mockResolvedValue({ id: 'cat-sal', name: 'Staff Salaries & Wages' }),
      },
      expense: {
        create: vi.fn().mockImplementation(async (args) => {
          createdExpenses.push(args);
          return { id: 'exp-payroll-1', ...args.data };
        }),
      },
    };

    const prisma = {
      company: { findUnique: vi.fn().mockResolvedValue({ id: 'comp-1', planTier: 'PRO' }) },
      $transaction: vi
        .fn()
        .mockImplementationOnce((cb) => cb(txGenerate))
        .mockImplementationOnce((cb) => cb(txMarkPaid)),
    } as unknown as never;

    const empService = new EmployeesService(prisma);
    const run = await empService.generatePayrollRun(
      'biz-1',
      'u-owner',
      { periodMonth: '2026-12', deductAbsences: true },
      { companyId: 'comp-1', storeRole: 'COMPANY_OWNER' },
    );

    expect(run.items).toHaveLength(1);
    expect(run.items[0]!.baseSalary).toBe(30000);
    expect(run.items[0]!.absenceDeduction).toBe(1500); // 1 absent (1000) + 1 half (500)
    expect(run.items[0]!.earnedCommission).toBe(1000); // 1200 - 200 clawback
    expect(run.items[0]!.netPayable).toBe(29500);
    expect(run.items[0]!.paymentMethod).toBe('EASYPAISA');

    const paid = await empService.markPayrollPaid(
      'biz-1',
      'run-1',
      'u-owner',
      { expensePaymentMethod: 'BANK_RAAST' },
      { companyId: 'comp-1', storeRole: 'COMPANY_OWNER' },
    );

    expect(paid.status).toBe('PAID');
    expect(paid.expenseId).toBe('exp-payroll-1');
    expect(settledUpdates).toHaveLength(1);
    expect(settledUpdates[0]!.data.payrollRunItemId).toBe('item-1');
    expect(createdExpenses).toHaveLength(1);
    expect(createdExpenses[0]!.data.category).toBe('Staff Salaries & Wages');
    expect(Number(createdExpenses[0]!.data.amount)).toBe(29500);
  });
});
