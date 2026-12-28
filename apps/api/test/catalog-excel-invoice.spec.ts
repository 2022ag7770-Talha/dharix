import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { ProductsService } from '../src/modules/products/products.module';
import { FbrFiscalService } from '../src/modules/sales/fbr-fiscal.service';
import { SalesService } from '../src/modules/sales/sales.module';

describe('Catalog 3-Level Hierarchy, Excel Bulk Import & Public Digital Invoice', () => {
  it('enforces compulsory Item Name, Department, Collection, and Retail Price > 0 on createProduct', async () => {
    const prisma: any = {
      department: { findFirst: vi.fn().mockResolvedValue({ id: 'dept-1', name: 'iPhones' }) },
      collection: { findFirst: vi.fn().mockResolvedValue({ id: 'col-1', name: '17 Series', departmentId: 'dept-1' }) },
      $transaction: vi.fn(async (cb: any) =>
        cb({
          product: {
            create: vi.fn(async ({ data }: any) => ({ id: 'prod-1', ...data })),
          },
          inventoryItem: {
            create: vi.fn(async ({ data }: any) => ({ id: 'inv-1', ...data })),
          },
          inventoryMovement: {
            create: vi.fn(),
          },
        }),
      ),
    };

    const service = new ProductsService(prisma);

    await expect(
      service.createProduct('biz-1', { name: 'Test', departmentId: '', collectionId: 'col-1', salePrice: 100 } as any, 'u-1', { companyId: 'comp-1' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createProduct('biz-1', { name: 'Test', departmentId: 'dept-1', collectionId: '', salePrice: 100 } as any, 'u-1', { companyId: 'comp-1' }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createProduct('biz-1', { name: 'Test', departmentId: 'dept-1', collectionId: 'col-1', salePrice: 0 } as any, 'u-1', { companyId: 'comp-1' }),
    ).rejects.toThrow(BadRequestException);

    const created: any = await service.createProduct(
      'biz-1',
      { name: 'iPhone 17 Pro Max', departmentId: 'dept-1', collectionId: 'col-1', salePrice: 449999 } as any,
      'u-1',
      { companyId: 'comp-1', storeId: 'store-1' },
    );
    expect(created.sku).toBeTruthy();
    expect(created.barcode).toMatch(/^896\d{10}$/);
    expect(created.departmentId).toBe('dept-1');
    expect(created.collectionId).toBe('col-1');
  });

  it('auto-creates missing hierarchy case-insensitively and blocks SALESPERSON in importProductsBatch', async () => {
    const deptCreate = vi.fn(async ({ data }: any) => ({ id: 'dept-new', ...data }));
    const colCreate = vi.fn(async ({ data }: any) => ({ id: 'col-new', ...data }));
    const subCreate = vi.fn(async ({ data }: any) => ({ id: 'sub-new', ...data }));
    const prodCreate = vi.fn(async ({ data }: any) => ({ id: `prod-${Math.random()}`, ...data }));
    const invCreate = vi.fn(async ({ data }: any) => ({ id: 'inv-new', ...data }));
    const movCreate = vi.fn();

    const prisma: any = {
      $transaction: vi.fn(async (cb: any) =>
        cb({
          department: {
            findMany: vi.fn().mockResolvedValue([{ id: 'dept-existing', name: 'iPhones', code: 'IPHONES' }]),
            create: deptCreate,
          },
          collection: {
            findMany: vi.fn().mockResolvedValue([]),
            create: colCreate,
          },
          subcategory: {
            findMany: vi.fn().mockResolvedValue([]),
            create: subCreate,
          },
          product: {
            findMany: vi.fn().mockResolvedValue([{ id: 'p-dup', sku: 'DUP-1', barcode: 'DUP-1', stockQuantity: 5, costPrice: 100 }]),
            create: prodCreate,
            update: vi.fn(),
          },
          inventoryItem: { create: invCreate, findUnique: vi.fn(), update: vi.fn() },
          inventoryMovement: { create: movCreate },
        }),
      ),
    };

    const service = new ProductsService(prisma);

    await expect(
      service.importProductsBatch(
        'biz-1',
        { duplicateStrategy: 'SKIP', rows: [{ name: 'A', department: 'iPhones', collection: '17 Series', salePrice: 100 }] },
        'u-1',
        { companyId: 'comp-1', storeRole: 'SALESPERSON' },
      ),
    ).rejects.toThrow(ForbiddenException);

    const res = await service.importProductsBatch(
      'biz-1',
      {
        duplicateStrategy: 'SKIP',
        rows: [
          { name: 'iPhone 17 Pro Max', department: 'iphones', collection: '17 Series', subcategory: 'Pro Max', salePrice: 449999, openingStock: 3 },
          { name: 'Duplicate Item', department: 'iPhones', collection: '17 Series', sku: 'DUP-1', salePrice: 500 },
          { name: 'Invalid Row', department: 'iPhones', collection: '', salePrice: 100 },
        ],
      },
      'u-1',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'COMPANY_OWNER' },
    );

    expect(res.importedCount).toBe(1);
    expect(res.skippedCount).toBe(2);
    expect(res.createdDepartments).toBe(0); // "iphones" matched existing "iPhones" case-insensitively!
    expect(res.createdCollections).toBe(1);
    expect(res.createdSubcategories).toBe(1);
    expect(deptCreate).not.toHaveBeenCalled();
    expect(colCreate).toHaveBeenCalledTimes(1);
    expect(subCreate).toHaveBeenCalledTimes(1);
    expect(prodCreate).toHaveBeenCalledTimes(1);
  });

  it('returns public digital invoice by token without leaking fbrApiToken', async () => {
    const prisma: any = {
      sale: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.publicReceiptToken !== 'validtoken123456') return null;
          return {
            id: 'sale-1',
            saleNumber: 'INV-2026-9999',
            publicReceiptToken: 'validtoken123456',
            status: 'COMPLETED',
            createdAt: new Date('2026-12-13T10:00:00Z'),
            subtotal: new Prisma.Decimal(449999),
            discount: new Prisma.Decimal(0),
            taxAmount: new Prisma.Decimal(0),
            total: new Prisma.Decimal(449999),
            amountPaid: new Prisma.Decimal(449999),
            outstanding: new Prisma.Decimal(0),
            paymentMethod: 'cash',
            fbrInvoiceNumber: null,
            fbrQrData: null,
            fbrStatus: 'NOT_FISCALIZED',
            fbrSyncStatus: 'NOT_APPLICABLE',
            items: [
              {
                id: 'si-1',
                productName: 'iPhone 17 Pro Max 256GB',
                sku: 'PRC-IP17-PM256',
                quantity: 1,
                unitPrice: new Prisma.Decimal(449999),
                taxRate: new Prisma.Decimal(0),
                taxAmount: new Prisma.Decimal(0),
                lineTotal: new Prisma.Decimal(449999),
                serialNumbers: ['358582915802891'],
              },
            ],
            payments: [{ method: 'cash', amount: new Prisma.Decimal(449999), reference: null }],
            customer: null,
            createdBy: { id: 'u-1', name: 'Bilal' },
            soldBy: { id: 'u-2', name: 'Usman' },
            business: { id: 'biz-1', name: 'Dharix Retail' },
            store: {
              id: 'store-prince',
              name: 'Prince Store',
              displayName: 'Prince Store',
              primaryColor: '#B45309',
              accentColor: '#D97706',
              city: 'Rawalpindi',
              registerNumber: 'Register #3',
              showPoweredByDharix: true,
              receiptConfig: {
                selectedTemplateId: 'ELECTRONICS_PRO_80MM',
                enableDigitalInvoiceQr: true,
                fbrApiToken: 'SUPER_SECRET_FBR_TOKEN',
              },
            },
          };
        }),
      },
    };

    const salesService = new SalesService(prisma, new FbrFiscalService(prisma));
    await expect(salesService.getPublicInvoiceByToken('bad')).rejects.toThrow(NotFoundException);

    const invoice = await salesService.getPublicInvoiceByToken('validtoken123456');
    expect(invoice.saleNumber).toBe('INV-2026-9999');
    expect(invoice.store?.displayName).toBe('Prince Store');
    expect(invoice.store?.receiptConfig?.fbrApiToken).toBeUndefined();
    expect(invoice.items[0].serialNumbers).toEqual(['358582915802891']);
  });
});
