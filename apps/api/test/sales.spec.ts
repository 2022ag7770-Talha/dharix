import type { ExecutionContext } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SYSTEM_ROLES } from '../src/common/constants/app.constants';
import { Roles } from '../src/common/decorators/tenant.decorator';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TenantMembershipGuard } from '../src/common/guards/tenant-membership.guard';
import { CustomersService } from '../src/modules/customers/customers.module';
import { EmployeesService } from '../src/modules/employees/employees.module';
import { InventoryService } from '../src/modules/inventory/inventory.module';
import { ProductsService } from '../src/modules/products/products.module';
import { ReportsService } from '../src/modules/reports/reports.module';
import { FbrFiscalService } from '../src/modules/sales/fbr-fiscal.service';
import { SalesService } from '../src/modules/sales/sales.module';
import { StoresService } from '../src/modules/stores/stores.module';
import { SuppliersService } from '../src/modules/suppliers/suppliers.module';
import { TaxRulesService } from '../src/modules/tax-rules/tax-rules.module';
import { UsersService } from '../src/modules/users/services/users.service';

describe('SalesService', () => {
  it('calculates authoritative totals and stores historical item snapshots', async () => {
    const tx = {
      product: { findMany: vi.fn().mockResolvedValue([{ id: 'product-a', name: 'Rice', sku: 'RICE', salePrice: new Prisma.Decimal('10.10'), costPrice: new Prisma.Decimal('6.25'), inventoryItems: [{ id: 'inventory-a', available: 5, onHand: 5 }] }]), update: vi.fn() },
      customer: { findFirst: vi.fn() },
      sale: { create: vi.fn().mockResolvedValue({ id: 'sale-a', saleNumber: 'SALE-1' }), findUnique: vi.fn().mockResolvedValue({ id: 'sale-a' }) },
      saleItem: { create: vi.fn() }, inventoryItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) }, inventoryMovement: { create: vi.fn() }, payment: { create: vi.fn() },
    };
    const prisma = { $transaction: vi.fn((callback) => callback(tx)) };
    await new SalesService(prisma as never).createSale('business-a', { items: [{ productId: 'product-a', quantity: 2 }], amountPaid: 20.2, paymentMethod: 'cash' });
    expect(tx.saleItem.create).toHaveBeenCalledWith({ data: expect.objectContaining({ productName: 'Rice', unitPrice: new Prisma.Decimal('10.10'), unitCost: new Prisma.Decimal('6.25'), lineTotal: new Prisma.Decimal('20.20') }) });
    expect(tx.sale.create).toHaveBeenCalledWith({ data: expect.objectContaining({ subtotal: new Prisma.Decimal('20.20'), total: new Prisma.Decimal('20.20'), amountPaid: new Prisma.Decimal('20.2') }) });
    expect(tx.product.update).toHaveBeenCalledWith({ where: { id: 'product-a' }, data: { stockQuantity: { decrement: 2 } } });
  });

  it('accepts tendered cash greater than total, records amountPaid = total, and returns changeDue', async () => {
    const tx = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'product-a',
            name: 'Dalda Oil 1L',
            sku: 'OIL-1L',
            salePrice: new Prisma.Decimal('580.00'),
            costPrice: new Prisma.Decimal('520.00'),
            inventoryItems: [{ id: 'inventory-a', available: 10, onHand: 10 }],
          },
        ]),
        update: vi.fn(),
      },
      customer: { findFirst: vi.fn() },
      sale: {
        create: vi.fn().mockResolvedValue({ id: 'sale-cash-change', saleNumber: 'SALE-2' }),
        findUnique: vi.fn().mockResolvedValue({ id: 'sale-cash-change', total: new Prisma.Decimal('580.00'), amountPaid: new Prisma.Decimal('580.00') }),
      },
      saleItem: { create: vi.fn() },
      inventoryItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      inventoryMovement: { create: vi.fn() },
      payment: { create: vi.fn() },
    };
    const prisma = { $transaction: vi.fn((callback) => callback(tx)) };
    const result = await new SalesService(prisma as never).createSale('business-a', {
      items: [{ productId: 'product-a', quantity: 1 }],
      amountPaid: 1000,
      paymentMethod: 'cash',
    });

    expect(tx.sale.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        subtotal: new Prisma.Decimal('580.00'),
        total: new Prisma.Decimal('580.00'),
        amountPaid: new Prisma.Decimal('580.00'),
        outstanding: new Prisma.Decimal('0'),
      }),
    });
    expect(tx.payment.create).toHaveBeenCalledWith({
      data: { saleId: 'sale-cash-change', amount: new Prisma.Decimal('580.00'), method: 'cash' },
    });
    expect(result).toEqual(
      expect.objectContaining({
        id: 'sale-cash-change',
        changeDue: new Prisma.Decimal('420.00'),
      }),
    );
  });

  it('rejects discounts that exceed the subtotal and credit sales that exceed customer creditLimit', async () => {
    const tx = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'product-a',
            name: 'Headset',
            sku: 'SF164',
            salePrice: new Prisma.Decimal('1000.00'),
            costPrice: new Prisma.Decimal('700.00'),
            inventoryItems: [{ id: 'inventory-a', available: 5, onHand: 5 }],
          },
        ]),
        update: vi.fn(),
      },
      customer: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'cust-1',
          businessId: 'business-a',
          isActive: true,
          outstandingBalance: new Prisma.Decimal('4500.00'),
          creditLimit: new Prisma.Decimal('5000.00'),
        }),
        update: vi.fn(),
      },
      sale: { create: vi.fn(), findUnique: vi.fn() },
      saleItem: { create: vi.fn() },
      inventoryItem: { updateMany: vi.fn() },
      inventoryMovement: { create: vi.fn() },
      payment: { create: vi.fn() },
      customerLedgerEntry: { create: vi.fn() },
    };
    const prisma = { $transaction: vi.fn((callback) => callback(tx)) };
    const service = new SalesService(prisma as never);

    await expect(
      service.createSale('business-a', {
        items: [{ productId: 'product-a', quantity: 1 }],
        amountPaid: 0,
        discount: 1200,
        paymentMethod: 'cash',
      }),
    ).rejects.toThrow('Discount cannot exceed sale subtotal');

    await expect(
      service.createSale('business-a', {
        items: [{ productId: 'product-a', quantity: 1 }],
        customerId: 'cust-1',
        amountPaid: 200,
        paymentMethod: 'credit',
      }),
    ).rejects.toThrow('Sale exceeds customer credit limit');
  });

  it('propagates transaction failures so no partial sale is reported', async () => {
    const prisma = { $transaction: vi.fn().mockRejectedValue(new Error('rollback')) };
    await expect(new SalesService(prisma as never).createSale('business-a', { items: [{ productId: 'product-a', quantity: 1 }], amountPaid: 1, paymentMethod: 'cash' })).rejects.toThrow('rollback');
  });

  it('supports split payments and records createdById on sale and inventory movements', async () => {
    const tx = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'product-a',
            name: 'Tea 450g',
            sku: 'TEA-450',
            salePrice: new Prisma.Decimal('690.00'),
            costPrice: new Prisma.Decimal('620.00'),
            inventoryItems: [{ id: 'inventory-a', available: 10, onHand: 10 }],
          },
        ]),
        update: vi.fn(),
      },
      customer: { findFirst: vi.fn() },
      sale: {
        create: vi.fn().mockResolvedValue({ id: 'sale-split', saleNumber: 'SALE-3' }),
        findUnique: vi.fn().mockResolvedValue({ id: 'sale-split', total: new Prisma.Decimal('690.00') }),
      },
      saleItem: { create: vi.fn() },
      inventoryItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      inventoryMovement: { create: vi.fn() },
      payment: { create: vi.fn() },
    };
    const prisma = { $transaction: vi.fn((callback) => callback(tx)) };
    await new SalesService(prisma as never).createSale(
      'business-a',
      {
        items: [{ productId: 'product-a', quantity: 1 }],
        amountPaid: 690,
        paymentMethod: 'split',
        payments: [
          { method: 'cash', amount: 400 },
          { method: 'easypaisa', amount: 290, reference: 'EP-991' },
        ],
      },
      'cashier-user-1',
    );

    expect(tx.sale.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        createdById: 'cashier-user-1',
        paymentMethod: 'split',
      }),
    });
    expect(tx.payment.create).toHaveBeenCalledTimes(2);
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        createdById: 'cashier-user-1',
        type: 'DECREASE',
      }),
    });
  });

  it('processes sales returns, restocks inventory with RETURN movement, and credits customer khata balance', async () => {
    const tx = {
      sale: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sale-1',
          businessId: 'business-a',
          saleNumber: 'SALE-100',
          status: 'COMPLETED',
          subtotal: new Prisma.Decimal('1000.00'),
          total: new Prisma.Decimal('1000.00'),
          outstanding: new Prisma.Decimal('500.00'),
          customer: { id: 'cust-1', outstandingBalance: new Prisma.Decimal('1500.00') },
          items: [
            {
              id: 'item-1',
              productId: 'prod-1',
              productName: 'Headset',
              quantity: 2,
              returnedQuantity: 0,
              unitPrice: new Prisma.Decimal('500.00'),
              unitCost: new Prisma.Decimal('350.00'),
            },
          ],
        }),
        update: vi.fn().mockResolvedValue({ id: 'sale-1', status: 'PARTIAL_RETURN' }),
      },
      saleItem: {
        update: vi.fn(),
        findMany: vi.fn().mockResolvedValue([{ id: 'item-1', quantity: 2, returnedQuantity: 1 }]),
      },
      inventoryItem: {
        findUnique: vi.fn().mockResolvedValue({ id: 'inv-1', onHand: 10, available: 10 }),
        update: vi.fn(),
      },
      inventoryMovement: { create: vi.fn() },
      product: { update: vi.fn() },
      customer: { update: vi.fn() },
      customerLedgerEntry: { create: vi.fn() },
    };
    const prisma = { $transaction: vi.fn((callback) => callback(tx)) };
    const result = await new SalesService(prisma as never).returnSale(
      'business-a',
      'sale-1',
      { items: [{ productId: 'prod-1', quantity: 1 }], reason: 'Defective item' },
      'cashier-1',
    );

    expect(tx.saleItem.update).toHaveBeenCalledWith({
      where: { id: 'item-1' },
      data: { returnedQuantity: 1 },
    });
    expect(tx.inventoryItem.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: { onHand: { increment: 1 }, available: { increment: 1 } },
    });
    expect(tx.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        inventoryId: 'inv-1',
        type: 'RETURN',
        quantity: 1,
        createdById: 'cashier-1',
      }),
    });
    expect(tx.customer.update).toHaveBeenCalledWith({
      where: { id: 'cust-1' },
      data: { outstandingBalance: new Prisma.Decimal('1000.00') },
    });
    expect(result).toEqual({ id: 'sale-1', status: 'PARTIAL_RETURN' });
  });
});

describe('ProductsService barcode & SKU lookup', () => {
  it('queries name, sku, and barcode and prioritizes exact barcode/SKU matches first', async () => {
    const rawItems = [
      { id: 'p-1', name: 'Generic Item 8964000123456 accessory', sku: 'ACC-1', barcode: '111111' },
      { id: 'p-2', name: 'Dalda Cooking Oil 1L', sku: 'OIL-DALDA-1L', barcode: '8964000123456' },
    ];
    const prisma = {
      product: {
        findMany: vi.fn().mockResolvedValue(rawItems),
        count: vi.fn().mockResolvedValue(2),
      },
    };
    const service = new ProductsService(prisma as never);
    const result = await service.listProducts('business-a', '8964000123456', undefined, 1, 25);

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          businessId: 'business-a',
          isActive: true,
          OR: expect.arrayContaining([
            { barcode: { equals: '8964000123456', mode: 'insensitive' } },
            { sku: { equals: '8964000123456', mode: 'insensitive' } },
            { name: { contains: '8964000123456', mode: 'insensitive' } },
          ]),
        }),
      }),
    );
    expect(result.items[0]?.id).toBe('p-2');
  });
});

describe('RolesGuard & DEFAULT_SYSTEM_ROLES', () => {
  function createMockContext(roleName: string | undefined, requiredRoles?: string[]): ExecutionContext {
    class TestController {}
    const handler = () => {};
    if (requiredRoles) {
      Roles(...requiredRoles)(TestController.prototype, 'test', { value: handler });
    }
    return {
      getHandler: () => handler,
      getClass: () => TestController,
      switchToHttp: () => ({
        getRequest: () => ({
          user: roleName ? { id: 'u-1', activeRole: { name: roleName } } : { id: 'u-1' },
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it('includes Store Manager in DEFAULT_SYSTEM_ROLES and matches roles case-insensitively via Reflector', () => {
    expect(DEFAULT_SYSTEM_ROLES.STORE_MANAGER.name).toBe('Store Manager');
    const guard = new RolesGuard();

    expect(guard.canActivate(createMockContext('Owner', ['OWNER', 'ADMIN']))).toBe(true);
    expect(guard.canActivate(createMockContext('Store Manager', ['STORE_MANAGER']))).toBe(true);
    expect(() => guard.canActivate(createMockContext('Cashier', ['OWNER', 'ADMIN']))).toThrow(
      ForbiddenException,
    );
    expect(() => guard.canActivate(createMockContext(undefined, ['OWNER']))).toThrow(
      ForbiddenException,
    );
  });
});

describe('ReportsService.dashboardSummary', () => {
  it('filters today sales by Asia/Karachi day boundaries and counts products at or below stockAlertLevel', async () => {
    const prisma = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          { stockQuantity: 3, stockAlertLevel: 5 },
          { stockQuantity: 12, stockAlertLevel: 10 },
          { stockQuantity: 10, stockAlertLevel: 10 },
        ]),
      },
      customer: { count: vi.fn().mockResolvedValue(4) },
      sale: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 's-1',
            saleNumber: 'SALE-101',
            total: new Prisma.Decimal('1500.00'),
            createdAt: new Date('2026-11-28T16:00:00.000Z'),
            customer: { name: 'Tariq' },
          },
        ]),
      },
    };

    const service = new ReportsService(prisma as never);
    // 2026-11-28T21:30:00+05:00 in Asia/Karachi is 2026-11-28T16:30:00.000Z
    const summary = await service.dashboardSummary('business-a', new Date('2026-11-28T16:30:00.000Z'));

    expect(prisma.sale.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          businessId: 'business-a',
          status: 'COMPLETED',
          createdAt: {
            gte: new Date('2026-11-27T19:00:00.000Z'),
            lte: new Date('2026-11-28T18:59:59.999Z'),
          },
        },
      }),
    );
    expect(summary.lowStockCount).toBe(2);
    expect(summary.todayRevenue).toBe(1500);
    expect(summary.saleCount).toBe(1);
  });
});

describe('EmployeesService shifts & cash drawer reconciliation', () => {
  it('clocks out an open shift and computes floorTimeMinutes', async () => {
    const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000);
    const prisma = {
      employeeShift: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'shift-1',
          businessId: 'business-a',
          userId: 'user-1',
          clockInAt: thirtyMinsAgo,
          status: 'OPEN',
        }),
        update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'shift-1', ...data })),
      },
    };

    const service = new EmployeesService(prisma as never);
    const closed = await service.clockOut('business-a', 'shift-1', { notes: 'Done' });
    expect(closed.status).toBe('CLOSED');
    expect(closed.floorTimeMinutes).toBeGreaterThanOrEqual(29);
  });

  it('closes a cash drawer session and calculates expectedCash and variance from cash sales', async () => {
    const openedAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const prisma = {
      cashDrawerSession: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'drawer-1',
          businessId: 'business-a',
          openingFloat: new Prisma.Decimal('5000.00'),
          openedAt,
          status: 'OPEN',
        }),
        update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'drawer-1', ...data })),
      },
      payment: {
        findMany: vi.fn().mockResolvedValue([
          { amount: new Prisma.Decimal('1650.00') },
          { amount: new Prisma.Decimal('350.00') },
        ]),
      },
    };

    const service = new EmployeesService(prisma as never);
    const reconciled = await service.closeDrawer('business-a', 'drawer-1', {
      actualClosingCash: 6950,
    });

    expect(reconciled.cashSalesTotal).toEqual(new Prisma.Decimal('2000.00'));
    expect(reconciled.expectedCash).toEqual(new Prisma.Decimal('7000.00'));
    expect(reconciled.variance).toEqual(new Prisma.Decimal('-50.00'));
    expect(reconciled.status).toBe('CLOSED');
  });

  it('calculates GST tax and generates FBR invoice number and QR payload when fiscalized', async () => {
    const tx = {
      business: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'biz-1',
          name: 'Super Mart',
          ntn: '1234567-8',
          strn: '9876543-2',
          fbrPosId: '78601',
          isFbrEnabled: true,
          defaultTaxRate: new Prisma.Decimal('18.00'),
        }),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prod-1',
            name: 'Pure Milk 1L',
            sku: 'MILK-1L',
            salePrice: new Prisma.Decimal('100.00'),
            costPrice: new Prisma.Decimal('80.00'),
            inventoryItems: [{ id: 'inv-1', available: 10, onHand: 10 }],
          },
        ]),
        update: vi.fn(),
      },
      customer: { findFirst: vi.fn() },
      sale: {
        create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'sale-fbr-1', ...data })),
        findUnique: vi.fn().mockResolvedValue({ id: 'sale-fbr-1' }),
      },
      saleItem: { create: vi.fn() },
      inventoryItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      inventoryMovement: { create: vi.fn() },
      payment: { create: vi.fn() },
    };

    const prisma = { $transaction: vi.fn((callback) => callback(tx)) };
    await new SalesService(prisma as never).createSale('biz-1', {
      items: [{ productId: 'prod-1', quantity: 2 }],
      discount: 0,
      taxRate: 18,
      amountPaid: 236,
      paymentMethod: 'cash',
    });

    expect(tx.sale.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        subtotal: new Prisma.Decimal('200.00'),
        taxAmount: new Prisma.Decimal('36.00'),
        total: new Prisma.Decimal('236.00'),
        fbrStatus: 'FISCALIZED',
        fbrInvoiceNumber: expect.stringMatching(/^78601\d{10}$/),
        fbrQrData: expect.stringContaining('POSID:78601'),
      }),
    });
  });

  it('SuppliersService receives GRN, increments stock, and updates supplier payable balance', async () => {
    const tx = {
      product: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'prod-oil',
          name: 'Cooking Oil',
          sku: 'OIL-1',
          costPrice: new Prisma.Decimal('500.00'),
          salePrice: new Prisma.Decimal('580.00'),
          stockQuantity: 10,
          inventoryItems: [{ id: 'inv-oil', onHand: 10, available: 10 }],
        }),
        update: vi.fn(),
      },
      goodsReceivedNote: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({ id: 'grn-1', grnNumber: 'GRN-001' }),
      },
      gRNItem: { create: vi.fn() },
      inventoryItem: { update: vi.fn() },
      inventoryMovement: { create: vi.fn() },
      supplierLedgerEntry: { create: vi.fn() },
      expense: { create: vi.fn() },
      supplier: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sup-1',
          name: 'Dalda Foods Ltd',
          payableBalance: new Prisma.Decimal('5000.00'),
          outstandingBalance: new Prisma.Decimal('5000.00'),
        }),
        update: vi.fn(),
      },
    };

    const prisma = {
      supplier: tx.supplier,
      $transaction: vi.fn((callback) => callback(tx)),
    };

    const service = new SuppliersService(prisma as never);
    await service.receiveGrn('biz-1', {
      supplierId: 'sup-1',
      orderNumber: 'GRN-001',
      items: [{ productId: 'prod-oil', quantity: 50, unitCost: 500 }],
      paidAmount: 10000,
      paymentMethod: 'cash',
    });

    // 50 * 500 = 25,000 total. Current balance 5000 + 25000 - 10000 paid = 20,000
    expect(tx.supplier.update).toHaveBeenCalledWith({
      where: { id: 'sup-1' },
      data: {
        payableBalance: new Prisma.Decimal('20000.00'),
        outstandingBalance: new Prisma.Decimal('20000.00'),
      },
    });
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'prod-oil' },
      data: { stockQuantity: { increment: 50 }, costPrice: new Prisma.Decimal('500.00') },
    });
    expect(tx.expense.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        amount: new Prisma.Decimal('10000.00'),
        category: 'Supplier Payment',
      }),
    });
  });

  it('ReportsService calculates dead-stock stagnant capital and cashier sales summary', async () => {
    const prisma = {
      saleItem: {
        findMany: vi.fn().mockResolvedValue([{ productId: 'prod-sold-recently' }]),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prod-stagnant-1',
            name: 'Slow Headset',
            sku: 'HD-01',
            barcode: '8960001',
            stockQuantity: 20,
            unit: 'pcs',
            costPrice: new Prisma.Decimal('1000.00'),
            salePrice: new Prisma.Decimal('1500.00'),
            category: { name: 'Electronics' },
          },
        ]),
      },
      sale: {
        findMany: vi.fn().mockResolvedValue([
          {
            status: 'COMPLETED',
            subtotal: new Prisma.Decimal('3000.00'),
            discount: new Prisma.Decimal('200.00'),
            total: new Prisma.Decimal('2800.00'),
            createdBy: { id: 'cashier-ali', name: 'Ali Cashier', email: 'ali@dharix.pk' },
            items: [{ quantity: 3, returnedQuantity: 0 }],
          },
        ]),
      },
    };

    const service = new ReportsService(prisma as never);
    const deadStockResult = await service.deadStock('biz-1', 30);
    expect(deadStockResult.stagnantItemCount).toBe(1);
    expect(deadStockResult.totalTiedUpCapital).toBe(20000); // 20 * 1000

    const cashierResult = await service.cashierPerformance('biz-1', {});
    expect(cashierResult).toHaveLength(1);
    expect(cashierResult[0].cashierName).toBe('Ali Cashier');
    expect(cashierResult[0].netRevenue).toBe(2800);
    expect(cashierResult[0].unitsSold).toBe(3);
  });

  it('FbrFiscalService formats official FBR JSON payload and gracefully queues PENDING_RETRY when FBR endpoint is offline', async () => {
    const originalFetch = global.fetch;
    global.fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED')) as unknown as typeof fetch;

    try {
      const fiscalService = new FbrFiscalService({} as never);
      const breakdown = fiscalService.computeGstBreakdown({
        lines: [
          {
            productId: 'p-1',
            sku: 'OIL-1L',
            name: 'Dalda Oil 1L',
            pctCode: '1516.2010',
            productTaxRate: new Prisma.Decimal('18.00'),
            quantity: 2,
            unitPrice: new Prisma.Decimal('500.00'),
            lineTotal: new Prisma.Decimal('1000.00'),
          },
        ],
        discount: new Prisma.Decimal('0'),
      });

      expect(breakdown.totalTax).toEqual(new Prisma.Decimal('180.00'));
      expect(breakdown.grandTotal).toEqual(new Prisma.Decimal('1180.00'));

      const result = await fiscalService.fiscalizeSale({
        business: {
          id: 'biz-1',
          name: 'Super Mart',
          ntn: '1234567-8',
          fbrPosId: '78601',
          fbrApiUrl: 'https://fbr-offline.local/api/PostData',
          fbrToken: 'test-token',
          isFbrEnabled: true,
        },
        saleNumber: 'SALE-OFFLINE-1',
        items: [
          {
            itemCode: 'OIL-1L',
            itemName: 'Dalda Oil 1L',
            pctCode: '1516.2010',
            quantity: 2,
            unitPrice: new Prisma.Decimal('500.00'),
            lineSubtotal: new Prisma.Decimal('1000.00'),
            lineDiscount: new Prisma.Decimal('0'),
            taxRate: new Prisma.Decimal('18.00'),
            taxAmount: new Prisma.Decimal('180.00'),
          },
        ],
        subtotal: new Prisma.Decimal('1000.00'),
        discount: new Prisma.Decimal('0'),
        taxAmount: new Prisma.Decimal('180.00'),
        total: new Prisma.Decimal('1180.00'),
        paymentMethod: 'cash',
      });

      expect(result.fbrSyncStatus).toBe('PENDING_RETRY');
      expect(result.fbrError).toContain('ECONNREFUSED');
      expect(result.fbrPayload?.POSID).toBe(78601);
      expect(result.fbrPayload?.TotalTaxCharged).toBe(180);
      expect(result.fbrPayload?.Items[0]?.PCTCode).toBe('1516.2010');
      expect(result.fbrQrData).toContain('POSID:78601');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('ReportsService uses SQL aggregations ($queryRaw and groupBy) for overview, deadStock aging, and cashierPerformance', async () => {
    const queryRaw = vi
      .fn()
      // 1. overview salesRows
      .mockResolvedValueOnce([{ revenue: '50000.00', taxCollected: '7500.00', totalDiscounts: '500.00', salesCount: 12 }])
      // 2. overview cogsRows
      .mockResolvedValueOnce([{ cogs: '32000.00' }])
      // 3. deadStock rows
      .mockResolvedValueOnce([
        {
          id: 'p-old',
          name: 'Old Charger',
          sku: 'CHG-1',
          barcode: '896111',
          categoryName: 'Accessories',
          stockQuantity: 10,
          unit: 'pcs',
          costPrice: '400.00',
          salePrice: '650.00',
          createdAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
          lastSoldAt: new Date(Date.now() - 95 * 24 * 60 * 60 * 1000),
        },
      ])
      // 4. cashierPerformance rows
      .mockResolvedValueOnce([
        {
          cashierId: 'u-1',
          cashierName: 'Zainab',
          cashierEmail: 'zainab@dharix.pk',
          totalSalesCount: 8,
          completedCount: 7,
          returnCount: 1,
          voidCount: 0,
          grossRevenue: '25000.00',
          discountsGiven: '1000.00',
          netRevenue: '24000.00',
          unitsSold: 19,
          unitsReturned: 1,
        },
      ]);

    const prisma = {
      $queryRaw: queryRaw,
      expense: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: new Prisma.Decimal('4000.00') } }),
        groupBy: vi.fn().mockResolvedValue([{ category: 'Rent', _sum: { amount: new Prisma.Decimal('4000.00') } }]),
      },
    };

    const service = new ReportsService(prisma as never);
    const overview = await service.overview('biz-1', {});
    expect(overview.revenue).toEqual(new Prisma.Decimal('50000.00'));
    expect(overview.costOfGoodsSold).toEqual(new Prisma.Decimal('32000.00'));
    expect(overview.netProfit).toEqual(new Prisma.Decimal('14000.00'));

    const breakdown = await service.expenseBreakdown('biz-1', {});
    expect(breakdown).toEqual([{ category: 'Rent', amount: 4000 }]);

    const deadStock = await service.deadStock('biz-1', 60);
    expect(deadStock.totalTiedUpCapital).toBe(4000);
    expect(deadStock.items[0]?.agingBucket).toBe('90+ Days');

    const cashiers = await service.cashierPerformance('biz-1', {});
    expect(cashiers[0]?.cashierName).toBe('Zainab');
    expect(cashiers[0]?.discountsGiven).toBe(1000);
    expect(queryRaw).toHaveBeenCalledTimes(4);
  });

  it('InventoryService links inward GRN stock increase to Supplier Payable Ledger and auto-logs paid expense', async () => {
    const tx = {
      inventoryItem: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'inv-1',
          onHand: 5,
          available: 5,
          reserved: 0,
          product: { id: 'p-1', name: 'Basmati Rice 5kg', costPrice: new Prisma.Decimal('1500.00') },
        }),
        update: vi.fn().mockResolvedValue({ id: 'inv-1', onHand: 25, available: 25 }),
      },
      supplier: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sup-rice',
          name: 'Guard Rice Mills',
          outstandingBalance: new Prisma.Decimal('10000.00'),
        }),
        update: vi.fn(),
      },
      purchaseOrder: {
        create: vi.fn().mockResolvedValue({ id: 'po-inv-1', orderNumber: 'GRN-123' }),
      },
      purchaseOrderItem: { create: vi.fn() },
      supplierLedgerEntry: { create: vi.fn() },
      expense: { create: vi.fn() },
      inventoryMovement: { create: vi.fn() },
      product: { update: vi.fn() },
    };

    const prisma = { $transaction: vi.fn((cb) => cb(tx)) };
    const service = new InventoryService(prisma as never);
    await service.createMovement(
      'biz-1',
      {
        productId: 'p-1',
        type: 'INCREASE',
        quantity: 20,
        supplierId: 'sup-rice',
        unitCost: 1500,
        paidAmount: 5000,
        reason: 'Morning shipment',
      },
      'manager-1',
    );

    // 20 * 1500 = 30,000 GRN bill. 10,000 prior + 30,000 - 5,000 paid = 35,000 payable
    expect(tx.supplier.update).toHaveBeenCalledWith({
      where: { id: 'sup-rice' },
      data: { outstandingBalance: new Prisma.Decimal('35000.00') },
    });
    expect(tx.expense.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        category: 'Supplier Payment',
        amount: new Prisma.Decimal('5000.00'),
      }),
    });
  });

  it('StoresService blocks branch creation during TRIAL and when maxStores cap is reached', async () => {
    const prismaTrial = {
      company: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'comp-1',
          planTier: 'TRIAL',
          maxStores: 1,
          stores: [{ id: 'store-1' }],
        }),
      },
      storeUser: {
        findUnique: vi.fn().mockResolvedValue({ role: 'COMPANY_OWNER', storeId: null }),
      },
    };

    const trialService = new StoresService(prismaTrial as never);
    await expect(
      trialService.createStore('comp-1', 'owner-1', { name: 'Karachi Branch', city: 'Karachi' }),
    ).rejects.toThrow(/3-day free trial/i);

    const prismaBasicFull = {
      company: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'comp-2',
          planTier: 'BASIC',
          maxStores: 1,
          stores: [{ id: 'store-1' }],
        }),
      },
      storeUser: {
        findUnique: vi.fn().mockResolvedValue({ role: 'COMPANY_OWNER', storeId: null }),
      },
    };
    const basicService = new StoresService(prismaBasicFull as never);
    await expect(
      basicService.createStore('comp-2', 'owner-1', { name: 'Branch 2', city: 'Islamabad' }),
    ).rejects.toThrow(/Branch limit reached/i);
  });

  it('UsersService enforces maxUsersPerStore seat cap on inviteUser', async () => {
    const prisma = {
      company: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'comp-1',
          planTier: 'BASIC',
          maxUsersPerStore: 2,
          stores: [{ id: 'store-1', name: 'Main Store' }],
        }),
      },
      storeUser: {
        count: vi.fn().mockResolvedValue(2),
      },
    };

    const service = new UsersService(prisma as never);
    await expect(
      service.inviteUser('biz-1', { email: 'third@dharix.pk', name: 'Third Cashier' }, 'store-1'),
    ).rejects.toThrow(/Seat limit reached/i);
  });

  it('TenantMembershipGuard blocks write operations with 402 when 3-day trial is expired, but allows billing routes', async () => {
    const pastTrial = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const prisma = {
      businessMembership: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'mem-1',
          business: { id: 'biz-1', name: 'Expired Mart' },
          role: { name: 'Owner' },
        }),
      },
      company: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'comp-1',
          name: 'Expired Mart',
          planTier: 'TRIAL',
          subscriptionStatus: 'TRIALING',
          trialEndsAt: pastTrial,
          maxStores: 1,
          maxUsersPerStore: 2,
          stores: [{ id: 'store-1', name: 'Main', city: 'Lahore', registerNumber: 'Register #1' }],
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      storeUser: {
        findUnique: vi.fn().mockResolvedValue({ id: 'su-1', role: 'COMPANY_OWNER', storeId: null }),
      },
    };

    const guard = new TenantMembershipGuard(prisma as never);

    const posWriteCtx = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          originalUrl: '/api/v1/sales',
          headers: {},
          user: { id: 'u-1', activeBusinessId: 'biz-1' },
        }),
      }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(posWriteCtx)).rejects.toThrow(/3-day free trial has ended/i);

    const billingUpgradeCtx = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'PATCH',
          originalUrl: '/api/v1/subscriptions/switch-tier',
          headers: {},
          user: { id: 'u-1', activeBusinessId: 'biz-1' },
        }),
      }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(billingUpgradeCtx)).resolves.toBe(true);
  });

  it('TaxRulesService restricts GST rule creation to COMPANY_OWNER and STORE_MANAGER', async () => {
    const service = new TaxRulesService({} as never);
    await expect(
      service.createTaxRule(
        'biz-1',
        { name: 'Custom 9%', rate: 9 },
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toThrow(/Only Company Owners and Store Managers/i);
  });

  it('SalesService.getTodaySummary blocks SALESPERSON and aggregates payment breakdown for managers', async () => {
    const prisma = {
      sale: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 's-1',
            saleNumber: 'SALE-201',
            subtotal: new Prisma.Decimal('1000.00'),
            discount: new Prisma.Decimal('0.00'),
            taxAmount: new Prisma.Decimal('180.00'),
            total: new Prisma.Decimal('1180.00'),
            amountPaid: new Prisma.Decimal('1180.00'),
            outstanding: new Prisma.Decimal('0.00'),
            paymentMethod: 'cash',
            status: 'COMPLETED',
            createdAt: new Date(),
            payments: [{ method: 'cash', amount: new Prisma.Decimal('1180.00') }],
            customer: { name: 'Walk-in' },
            createdBy: { name: 'Ali' },
            _count: { items: 2 },
          },
          {
            id: 's-2',
            saleNumber: 'SALE-202',
            subtotal: new Prisma.Decimal('500.00'),
            discount: new Prisma.Decimal('0.00'),
            taxAmount: new Prisma.Decimal('0.00'),
            total: new Prisma.Decimal('500.00'),
            amountPaid: new Prisma.Decimal('200.00'),
            outstanding: new Prisma.Decimal('300.00'),
            paymentMethod: 'easypaisa',
            status: 'COMPLETED',
            createdAt: new Date(),
            payments: [{ method: 'easypaisa', amount: new Prisma.Decimal('200.00') }],
            customer: { name: 'Tariq' },
            createdBy: { name: 'Ali' },
            _count: { items: 1 },
          },
        ]),
      },
    };

    const service = new SalesService(prisma as never);
    await expect(
      service.getTodaySummary('biz-1', { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' }),
    ).rejects.toThrow(/Only Company Owners and Store Managers/i);

    const summary = await service.getTodaySummary('biz-1', {
      companyId: 'comp-1',
      storeId: 'store-1',
      storeRole: 'STORE_MANAGER',
    });
    expect(summary.grossSales).toBe(1500);
    expect(summary.netRevenue).toBe(1680);
    expect(summary.totalGstCollected).toBe(180);
    expect(summary.invoiceCount).toBe(2);
    expect(summary.paymentBreakdown.cash).toBe(1180);
    expect(summary.paymentBreakdown.easypaisa).toBe(200);
    expect(summary.paymentBreakdown.credit).toBe(300);
  });

  it('SalesService blocks SALESPERSON from using unapproved custom GST rate or removing locked product tax', async () => {
    const tx = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prod-taxed',
            name: 'Electronics Adapter',
            sku: 'AD-1',
            salePrice: new Prisma.Decimal('1000.00'),
            costPrice: new Prisma.Decimal('700.00'),
            taxRate: new Prisma.Decimal('18.00'),
            inventoryItems: [{ id: 'inv-1', available: 10, onHand: 10 }],
          },
        ]),
      },
      customer: { findFirst: vi.fn() },
      business: { findUnique: vi.fn().mockResolvedValue(null) },
      taxRule: {
        findMany: vi.fn().mockResolvedValue([
          { rate: new Prisma.Decimal('0') },
          { rate: new Prisma.Decimal('18') },
        ]),
      },
    };
    const prisma = { $transaction: vi.fn((cb) => cb(tx)) };
    const service = new SalesService(prisma as never);

    // 1. Unapproved custom rate (e.g., 7%) rejected for SALESPERSON
    await expect(
      service.createSale(
        'biz-1',
        { items: [{ productId: 'prod-taxed', quantity: 1 }], amountPaid: 1070, paymentMethod: 'cash', taxRate: 7 },
        'u-sales',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toThrow(/pre-approved GST slabs/i);

    // 2. Attempting to zero out locked 18% product tax rejected for SALESPERSON
    await expect(
      service.createSale(
        'biz-1',
        { items: [{ productId: 'prod-taxed', quantity: 1 }], amountPaid: 1000, paymentMethod: 'cash', taxRate: 0 },
        'u-sales',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toThrow(/locked GST/i);
  });

  it('CustomersService enforces unique phone number per company on createCustomer', async () => {
    const prisma = {
      customer: {
        findFirst: vi.fn().mockResolvedValue({ id: 'c-existing', phone: '0300-9999999' }),
        create: vi.fn(),
      },
    };
    const service = new CustomersService(prisma as never);
    await expect(
      service.createCustomer(
        'biz-1',
        { name: 'Duplicate Customer', phone: '0300-9999999' },
        { companyId: 'comp-1', storeId: 'store-1' },
      ),
    ).rejects.toThrow(/already exists/i);
  });
});
