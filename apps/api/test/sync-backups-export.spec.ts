import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { BackupsService } from '../src/modules/backups/backups.module';
import { SyncService } from '../src/modules/sync/sync.module';

describe('Offline Sync Engine, Conflict Resolution, Backups & Tenant Exports', () => {
  it('enforces strict idempotency on clientTransactionId (no duplicate invoices or stock deductions)', async () => {
    const prisma = {
      sale: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'sale-existing-1',
          saleNumber: 'INV-881122-ABCD',
        }),
      },
    } as unknown as never;

    const service = new SyncService(prisma);
    const res = await service.processBatch(
      'biz-1',
      'user-1',
      {
        operations: [
          {
            clientTransactionId: '11111111-1111-4111-8111-111111111111',
            offlineReceiptNumber: 'OFF-REG1-1734091200',
            entityType: 'Sale',
            clientCreatedAt: new Date().toISOString(),
            payload: { items: [{ productId: 'prod-1', quantity: 1 }], amountPaid: 500, paymentMethod: 'cash' },
          },
        ],
      },
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
    );

    expect(res.duplicateCount).toBe(1);
    expect(res.syncedCount).toBe(0);
    expect(res.results[0]!.status).toBe('duplicate_ignored');
    expect(res.results[0]!.serverReceiptNumber).toBe('INV-881122-ABCD');
  });

  it('handles Case A (Duplicate IMEI), Case B (Negative Stock), and Case C (Khata Limit) deterministically without crashing sync', async () => {
    const createdConflicts: Array<{ data: Record<string, unknown> }> = [];
    const tx: Record<string, unknown> = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prod-phone',
            sku: 'DDR-PHN-64',
            name: 'Smartphone 4G 64GB',
            unit: 'pcs',
            costPrice: new Prisma.Decimal(28500),
            salePrice: new Prisma.Decimal(35000),
            taxRate: new Prisma.Decimal(0),
            pctCode: null,
            customCommissionPercent: null,
            category: null,
            inventoryItems: [{ id: 'inv-phone', onHand: 0, available: 0 }],
          },
        ]),
        update: vi.fn().mockResolvedValue({}),
      },
      business: {
        findUnique: vi.fn().mockResolvedValue({ id: 'biz-1', name: 'Super Mart', defaultTaxRate: new Prisma.Decimal(0) }),
      },
      customer: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'cust-tariq',
          name: 'Tariq Mehmood',
          creditLimit: new Prisma.Decimal(10000),
          outstandingBalance: new Prisma.Decimal(3200),
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      sale: {
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'sale-synced-1',
          ...data,
        })),
      },
      saleItem: {
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'si-synced-1',
          ...data,
        })),
      },
      productSerial: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'ps-1',
          serialNumber: '358582915802891',
          status: 'SOLD',
          saleId: 'other-register-sale',
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      inventoryItem: {
        update: vi.fn().mockResolvedValue({ id: 'inv-phone', onHand: -1, available: -1 }),
      },
      inventoryMovement: { create: vi.fn().mockResolvedValue({}) },
      payment: { create: vi.fn().mockResolvedValue({}) },
      customerLedgerEntry: { create: vi.fn().mockResolvedValue({ id: 'led-1' }) },
      storeUser: { findFirst: vi.fn().mockResolvedValue(null) },
      syncConflict: {
        create: vi.fn().mockImplementation(async (args) => {
          createdConflicts.push(args);
          return { id: `conf-${createdConflicts.length}`, ...args.data };
        }),
      },
    };

    const prisma = {
      sale: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
    } as unknown as never;

    const service = new SyncService(prisma);
    const res = await service.processBatch(
      'biz-1',
      'user-sales',
      {
        operations: [
          {
            clientTransactionId: '22222222-2222-4222-8222-222222222222',
            offlineReceiptNumber: 'OFF-REG1-1734091201',
            entityType: 'Sale',
            clientCreatedAt: new Date().toISOString(),
            payload: {
              customerId: 'cust-tariq',
              paymentMethod: 'credit',
              amountPaid: 0,
              items: [{ productId: 'prod-phone', quantity: 1, serialNumbers: ['358582915802891'] }],
            },
          },
        ],
      },
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
    );

    expect(res.syncedCount).toBe(1);
    expect(res.conflictCount).toBe(3);
    const types = createdConflicts.map((c) => c.data.conflictType);
    expect(types).toContain('DUPLICATE_IMEI_CONFLICT');
    expect(types).toContain('NEGATIVE_STOCK_CONFLICT');
    expect(types).toContain('KHATA_LIMIT_CONFLICT');
  });

  it('handles Case D (Expired Trial Window): allows pre-expiry offline sales while rejecting post-expiry ones', async () => {
    const trialEndsAt = new Date('2026-12-10T12:00:00.000Z');
    const prisma = {
      sale: {
        findUnique: vi.fn().mockResolvedValue({ id: 'sale-pre-1', saleNumber: 'INV-PRE-1' }),
      },
    } as unknown as never;

    const service = new SyncService(prisma);
    const res = await service.processBatch(
      'biz-trial',
      'user-trial',
      {
        operations: [
          {
            clientTransactionId: 'pre-expiry-uuid',
            offlineReceiptNumber: 'OFF-PRE-1',
            entityType: 'Sale',
            clientCreatedAt: '2026-12-10T10:00:00.000Z', // BEFORE trialEndsAt -> allowed!
            payload: { items: [{ productId: 'p1', quantity: 1 }], amountPaid: 100, paymentMethod: 'cash' },
          },
          {
            clientTransactionId: 'post-expiry-uuid',
            offlineReceiptNumber: 'OFF-POST-1',
            entityType: 'Sale',
            clientCreatedAt: '2026-12-11T10:00:00.000Z', // AFTER trialEndsAt -> rejected!
            payload: { items: [{ productId: 'p1', quantity: 1 }], amountPaid: 100, paymentMethod: 'cash' },
          },
        ],
      },
      {
        companyId: 'comp-trial',
        storeId: 'store-trial',
        storeRole: 'COMPANY_OWNER',
        company: {
          id: 'comp-trial',
          planTier: 'TRIAL',
          subscriptionStatus: 'EXPIRED',
          trialEndsAt,
          updatedAt: trialEndsAt,
        },
      },
    );

    expect(res.results[0]!.status).toBe('duplicate_ignored'); // Allowed through window!
    expect(res.results[1]!.status).toBe('rejected');
    expect(res.results[1]!.error).toContain('TRIAL_EXPIRED');
  });

  it('enforces COMPANY_OWNER RBAC and TRIAL export gating on tenant CSV & JSON archive exports', async () => {
    const prisma = {
      company: {
        findUnique: vi.fn().mockResolvedValue({ id: 'comp-1', name: 'Dharix Demo', planTier: 'PRO' }),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            sku: 'DDR-MLK-1L',
            barcode: '8964001001046',
            name: 'Olpers Milk 1L',
            category: { name: 'Dairy' },
            store: { name: 'Super Mart' },
            inventoryItems: [{ available: 120 }],
            stockQuantity: 120,
            unit: 'pack',
            costPrice: new Prisma.Decimal(270),
            salePrice: new Prisma.Decimal(310),
            taxRate: new Prisma.Decimal(0),
            requiresSerial: false,
          },
        ]),
      },
      sale: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as never;

    const backups = new BackupsService(prisma);

    // STORE_MANAGER and SALESPERSON blocked from tenant CSV exports
    await expect(
      backups.exportTenantCsv('biz-1', 'products', {}, { companyId: 'comp-1', storeRole: 'STORE_MANAGER' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      backups.exportTenantCsv('biz-1', 'products', {}, { companyId: 'comp-1', storeRole: 'SALESPERSON' }),
    ).rejects.toThrow(ForbiddenException);

    // COMPANY_OWNER on PRO gets UTF-8 BOM CSV
    const csvRes = await backups.exportTenantCsv('biz-1', 'products', {}, { companyId: 'comp-1', storeRole: 'COMPANY_OWNER' });
    expect(csvRes.fileName).toBe('Products_And_Stock_Inventory.csv');
    expect(csvRes.csv.startsWith('\uFEFF')).toBe(true);
    expect(csvRes.csv).toContain('DDR-MLK-1L');

    // TRIAL owner blocked from full archive & products CSV, allowed today's sales CSV preview
    const prismaTrial = {
      company: { findUnique: vi.fn().mockResolvedValue({ id: 'comp-trial', name: 'Trial Mart', planTier: 'TRIAL' }) },
      sale: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as never;
    const trialBackups = new BackupsService(prismaTrial);

    await expect(
      trialBackups.exportTenantArchiveJson('biz-trial', { companyId: 'comp-trial', storeRole: 'COMPANY_OWNER' }),
    ).rejects.toThrow(ForbiddenException);

    const trialSalesCsv = await trialBackups.exportTenantCsv(
      'biz-trial',
      'sales',
      {},
      { companyId: 'comp-trial', storeRole: 'COMPANY_OWNER' },
    );
    expect(trialSalesCsv.fileName).toBe('Sales_Today_Trial_Preview.csv');
    expect(trialSalesCsv.csv.startsWith('\uFEFF')).toBe(true);

    // Restore requires exact "RESTORE" confirmation string
    await expect(backups.restorePlatformBackup('snap-1', 'wrong', 'admin-1')).rejects.toThrow(BadRequestException);
  });
});
