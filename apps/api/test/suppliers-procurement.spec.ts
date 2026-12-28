import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { InventoryService } from '../src/modules/inventory/inventory.module';
import { ProductsService } from '../src/modules/products/products.module';
import { SuppliersService } from '../src/modules/suppliers/suppliers.module';

describe('Supplier Purchase Orders, GRN Bulk IMEI Intake, Weighted Average Cost & RBAC', () => {
  it('blocks SALESPERSON from all supplier, PO, GRN, and payment endpoints', async () => {
    const prismaMock = {} as never;
    const service = new SuppliersService(prismaMock);

    await expect(service.listSuppliers('biz-1', {}, { storeRole: 'SALESPERSON' })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.listPurchaseOrders('biz-1', { storeRole: 'SALESPERSON' })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.createPurchaseOrder(
        'biz-1',
        { supplierId: 'sup-1', items: [{ productId: 'p-1', orderedQty: 5, unitCost: 100 }] },
        'user-1',
        { storeRole: 'SALESPERSON' },
      ),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.createFullGrn(
        'biz-1',
        {
          supplierId: 'sup-1',
          paymentStatus: 'CREDIT_PAYABLE',
          items: [{ productId: 'p-1', quantityReceived: 2, unitCost: 100 }],
        },
        'user-1',
        { storeRole: 'SALESPERSON' },
      ),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.recordPayment('biz-1', { supplierId: 'sup-1', amount: 500 }, {
        storeRole: 'SALESPERSON',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('computes Weighted Average Cost accurately including zero-stock edge case', () => {
    const service = new SuppliersService({} as never);

    // ((10 * 28000) + (10 * 30000)) / 20 = 29000
    const avg = service.computeWeightedAverageCost(10, 28000, 10, 30000);
    expect(Number(avg)).toBe(29000);

    // ((5 * 1000) + (15 * 1200)) / 20 = 1150
    const weighted = service.computeWeightedAverageCost(5, 1000, 15, 1200);
    expect(Number(weighted)).toBe(1150);

    // When old stock is 0, new cost becomes the unit cost directly
    const zeroOld = service.computeWeightedAverageCost(0, 9999, 8, 2500);
    expect(Number(zeroOld)).toBe(2500);
  });

  it('enforces mandatory IMEI count, rejects duplicate IMEIs, updates WAC, PO partial->received status, serials, and payable balance', async () => {
    const serialInserts: unknown[] = [];
    const productUpdates: unknown[] = [];
    const poStatusUpdates: unknown[] = [];
    const supplierUpdates: unknown[] = [];

    let existingSerialRows: Array<{ serialNumber: string }> = [];
    let currentPoItemReceived = 0;

    const tx = {
      supplier: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sup-1',
          name: 'Al-Fatah Mobile Distributors',
          payableBalance: new Prisma.Decimal(10000),
          outstandingBalance: new Prisma.Decimal(10000),
        }),
        update: vi.fn().mockImplementation(async (args) => {
          supplierUpdates.push(args);
          return args;
        }),
      },
      purchaseOrder: {
        findFirst: vi.fn().mockImplementation(async () => ({
          id: 'po-1',
          poNumber: 'PO-2026-0001',
          orderNumber: 'PO-2026-0001',
          storeId: 'store-1',
          status: currentPoItemReceived > 0 ? 'PARTIALLY_RECEIVED' : 'ORDERED',
          items: [{ id: 'poi-1', productId: 'prod-phone', orderedQty: 4, quantity: 4, receivedQty: currentPoItemReceived }],
        })),
        update: vi.fn().mockImplementation(async (args) => {
          poStatusUpdates.push(args);
          return args;
        }),
      },
      purchaseOrderItem: {
        update: vi.fn().mockImplementation(async ({ data }) => {
          currentPoItemReceived += data.receivedQty.increment;
          return { id: 'poi-1', orderedQty: 4, quantity: 4, receivedQty: currentPoItemReceived };
        }),
        findMany: vi.fn().mockImplementation(async () => [
          { id: 'poi-1', orderedQty: 4, quantity: 4, receivedQty: currentPoItemReceived },
        ]),
      },
      product: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'prod-phone',
          name: 'Smartphone 4G 64GB',
          sku: 'DDR-PHN-64',
          costPrice: new Prisma.Decimal(28000),
          salePrice: new Prisma.Decimal(34999),
          stockQuantity: 2,
          requiresSerial: true,
          trackSerials: true,
          serialLabel: 'IMEI',
          inventoryItems: [{ id: 'inv-1', onHand: 2, available: 2 }],
        }),
        update: vi.fn().mockImplementation(async (args) => {
          productUpdates.push(args);
          return args;
        }),
      },
      productSerial: {
        findMany: vi.fn().mockImplementation(async () => existingSerialRows),
        createMany: vi.fn().mockImplementation(async (args) => {
          serialInserts.push(args);
          return { count: args.data.length };
        }),
      },
      goodsReceivedNote: {
        count: vi.fn().mockResolvedValue(1),
        create: vi.fn().mockImplementation(async ({ data }) => ({ id: 'grn-100', ...data })),
      },
      gRNItem: {
        create: vi.fn().mockResolvedValue({ id: 'grni-1' }),
      },
      inventoryItem: {
        update: vi.fn().mockResolvedValue({}),
      },
      inventoryMovement: {
        create: vi.fn().mockResolvedValue({}),
      },
      supplierLedgerEntry: {
        create: vi.fn().mockResolvedValue({}),
      },
      expense: {
        create: vi.fn().mockResolvedValue({}),
      },
    };

    const prismaMock = {
      $transaction: vi.fn().mockImplementation(async (fn) => fn(tx)),
    } as never;

    const service = new SuppliersService(prismaMock);

    // 1. Missing IMEI count must fail
    await expect(
      service.createFullGrn(
        'biz-1',
        {
          supplierId: 'sup-1',
          purchaseOrderId: 'po-1',
          paymentStatus: 'CREDIT_PAYABLE',
          items: [
            {
              poItemId: 'poi-1',
              productId: 'prod-phone',
              quantityReceived: 2,
              unitCost: 30000,
              capturedSerials: ['358582915809001'],
            },
          ],
        },
        'owner-1',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'COMPANY_OWNER' },
      ),
    ).rejects.toThrow(BadRequestException);

    // 2. Duplicate IMEI in same batch must fail
    await expect(
      service.createFullGrn(
        'biz-1',
        {
          supplierId: 'sup-1',
          purchaseOrderId: 'po-1',
          paymentStatus: 'CREDIT_PAYABLE',
          items: [
            {
              poItemId: 'poi-1',
              productId: 'prod-phone',
              quantityReceived: 2,
              unitCost: 30000,
              capturedSerials: ['358582915809001', '358582915809001'],
            },
          ],
        },
        'owner-1',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'COMPANY_OWNER' },
      ),
    ).rejects.toThrow(ConflictException);

    // 3. IMEI already existing in ProductSerial table must fail
    existingSerialRows = [{ serialNumber: '358582915809001' }];
    await expect(
      service.createFullGrn(
        'biz-1',
        {
          supplierId: 'sup-1',
          purchaseOrderId: 'po-1',
          paymentStatus: 'CREDIT_PAYABLE',
          items: [
            {
              poItemId: 'poi-1',
              productId: 'prod-phone',
              quantityReceived: 2,
              unitCost: 30000,
              capturedSerials: ['358582915809001', '358582915809002'],
            },
          ],
        },
        'owner-1',
        { companyId: 'comp-1', storeId: 'store-1', storeRole: 'COMPANY_OWNER' },
      ),
    ).rejects.toThrow(ConflictException);

    // 4. Valid Partial Delivery (2 of 4 ordered) -> PO becomes PARTIALLY_RECEIVED, WAC = ((2*28000)+(2*30000))/4 = 29000
    existingSerialRows = [];
    const partialRes = await service.createFullGrn(
      'biz-1',
      {
        supplierId: 'sup-1',
        purchaseOrderId: 'po-1',
        paymentStatus: 'PARTIAL',
        amountPaid: 20000,
        items: [
          {
            poItemId: 'poi-1',
            productId: 'prod-phone',
            quantityReceived: 2,
            unitCost: 30000,
            capturedSerials: ['358582915809001', '358582915809002'],
          },
        ],
      },
      'owner-1',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'COMPANY_OWNER' },
    );

    expect(partialRes.totalReceivedCost).toBe(60000);
    expect(partialRes.amountPaid).toBe(20000);
    expect(partialRes.unpaidAddedToPayable).toBe(40000);
    expect(partialRes.poStatus).toBe('PARTIALLY_RECEIVED');

    // Verify Weighted Average Cost updated to 29000
    const firstProdUpdate = productUpdates[0] as { data: { costPrice: Prisma.Decimal } };
    expect(Number(firstProdUpdate.data.costPrice)).toBe(29000);

    // Verify ProductSerial bulk insert carries grnId and supplierId
    const firstSerialBatch = serialInserts[0] as {
      data: Array<{ serialNumber: string; status: string; grnId: string; supplierId: string }>;
    };
    expect(firstSerialBatch.data).toHaveLength(2);
    expect(firstSerialBatch.data[0].grnId).toBe('grn-100');
    expect(firstSerialBatch.data[0].supplierId).toBe('sup-1');
    expect(firstSerialBatch.data[0].status).toBe('IN_STOCK');

    // Verify Supplier payable balance incremented by Rs. 40,000 (10000 -> 50000)
    const firstSupUpdate = supplierUpdates[0] as { data: { payableBalance: Prisma.Decimal } };
    expect(Number(firstSupUpdate.data.payableBalance)).toBe(50000);

    // 5. Remaining Delivery (2 of 4 remaining) -> PO transitions to RECEIVED
    const fullRes = await service.createFullGrn(
      'biz-1',
      {
        supplierId: 'sup-1',
        purchaseOrderId: 'po-1',
        paymentStatus: 'PAID_BANK',
        items: [
          {
            poItemId: 'poi-1',
            productId: 'prod-phone',
            quantityReceived: 2,
            unitCost: 30000,
            capturedSerials: ['358582915809003', '358582915809004'],
          },
        ],
      },
      'owner-1',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'COMPANY_OWNER' },
    );
    expect(fullRes.poStatus).toBe('RECEIVED');
    expect(poStatusUpdates[poStatusUpdates.length - 1]).toMatchObject({
      where: { id: 'po-1' },
      data: { status: 'RECEIVED' },
    });
  });

  it('strips costPrice from Products and Inventory responses for SALESPERSON accounts', async () => {
    const productsPrisma = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'p-1', name: 'Smartphone', sku: 'S1', costPrice: 28000, salePrice: 35000, variants: [{ id: 'v-1', costPrice: 28000 }] },
        ]),
        count: vi.fn().mockResolvedValue(1),
      },
    } as never;
    const productsService = new ProductsService(productsPrisma);
    const salesProdList = await productsService.listProducts('biz-1', undefined, undefined, 1, 25, {
      storeRole: 'SALESPERSON',
    });
    expect(salesProdList.items[0].costPrice).toBeNull();
    expect(salesProdList.items[0].variants?.[0].costPrice).toBeNull();

    const invPrisma = {
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'inv-1', onHand: 10, available: 10, product: { id: 'p-1', name: 'Smartphone', costPrice: 28000, salePrice: 35000 } },
        ]),
      },
    } as never;
    const invService = new InventoryService(invPrisma);
    const salesInvList = await invService.listInventory('biz-1', { storeRole: 'SALESPERSON' });
    expect(salesInvList[0].product.costPrice).toBeNull();
  });
});
