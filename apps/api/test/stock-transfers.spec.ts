import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { StockTransfersService } from '../src/modules/stock-transfers/stock-transfers.module';

describe('Inter-Branch Stock Transfers, In-Transit IMEI Locking & Receiving Verification', () => {
  const twoBranchCompany = {
    id: 'comp-1',
    planTier: 'PRO',
    stores: [
      { id: 'store-isb', name: 'Super Mart - Islamabad', displayName: 'Super Mart - Islamabad', city: 'Islamabad' },
      { id: 'store-lhr', name: 'Prince Store', displayName: 'Prince Store', city: 'Lahore' },
    ],
  };

  it('blocks SALESPERSON with ACCESS_NOT_GRANTED and blocks STORE_MANAGER from dispatching out of another branch', async () => {
    const prisma: any = {
      company: { findUnique: vi.fn().mockResolvedValue(twoBranchCompany) },
    };
    const service = new StockTransfersService(prisma);

    // 1. Salesperson blocked
    try {
      await service.createTransfer(
        'biz-1',
        'u-sales',
        { fromStoreId: 'store-isb', toStoreId: 'store-lhr', items: [{ productId: 'p-1', dispatchedQty: 1 }] },
        { companyId: 'comp-1', storeRole: 'SALESPERSON', assignedStoreId: 'store-isb' },
      );
      expect.fail('Expected ForbiddenException for SALESPERSON');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ForbiddenException);
      expect(err.getResponse().code).toBe('ACCESS_NOT_GRANTED');
    }

    // 2. Store Manager assigned to store-lhr cannot dispatch FROM store-isb
    try {
      await service.createTransfer(
        'biz-1',
        'u-mgr-lhr',
        { fromStoreId: 'store-isb', toStoreId: 'store-lhr', items: [{ productId: 'p-1', dispatchedQty: 1 }] },
        { companyId: 'comp-1', storeRole: 'STORE_MANAGER', assignedStoreId: 'store-lhr' },
      );
      expect.fail('Expected ForbiddenException for cross-branch manager dispatch');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ForbiddenException);
      expect(err.getResponse().code).toBe('ACCESS_NOT_GRANTED');
    }
  });

  it('blocks single-branch TRIAL account with MULTI_BRANCH_UPGRADE_REQUIRED', async () => {
    const prisma: any = {
      company: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'comp-trial',
          planTier: 'TRIAL',
          stores: [{ id: 'store-1', name: 'Trial Store', city: 'Islamabad' }],
        }),
      },
    };
    const service = new StockTransfersService(prisma);

    try {
      await service.createTransfer(
        'biz-trial',
        'u-trial',
        { fromStoreId: 'store-1', toStoreId: 'store-2', items: [{ productId: 'p-1', dispatchedQty: 1 }] },
        { companyId: 'comp-trial', storeRole: 'COMPANY_OWNER' },
      );
      expect.fail('Expected ForbiddenException for single-store TRIAL');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ForbiddenException);
      expect(err.getResponse().code).toBe('MULTI_BRANCH_UPGRADE_REQUIRED');
    }
  });

  it('enforces exact IMEI/Serial count when dispatching serialized products', async () => {
    const prisma: any = {
      company: { findUnique: vi.fn().mockResolvedValue(twoBranchCompany) },
      stockTransfer: {
        count: vi.fn().mockResolvedValue(1),
        findUnique: vi.fn().mockResolvedValue(null),
      },
      product: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'p-phone',
          name: 'Smartphone 4G 64GB',
          sku: 'PHONE-4G',
          requiresSerial: true,
          trackSerials: true,
          serialLabel: 'IMEI',
          stockQuantity: 10,
          costPrice: 20000,
          inventoryItems: [{ id: 'inv-1', available: 10, onHand: 10 }],
        }),
      },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    const service = new StockTransfersService(prisma);

    await expect(
      service.createTransfer(
        'biz-1',
        'u-owner',
        {
          fromStoreId: 'store-isb',
          toStoreId: 'store-lhr',
          items: [{ productId: 'p-phone', dispatchedQty: 2, dispatchedSerials: ['358901245678901'] }],
        },
        { companyId: 'comp-1', storeRole: 'COMPANY_OWNER' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects unexpected IMEIs during destination receiving verification', async () => {
    const prisma: any = {
      company: { findUnique: vi.fn().mockResolvedValue(twoBranchCompany) },
      stockTransfer: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'trf-1',
          transferNumber: 'TRF-2026-0001',
          companyId: 'comp-1',
          fromStoreId: 'store-isb',
          toStoreId: 'store-lhr',
          status: 'IN_TRANSIT',
          fromStore: twoBranchCompany.stores[0],
          toStore: twoBranchCompany.stores[1],
          items: [
            {
              id: 'ti-1',
              productId: 'p-phone-isb',
              destinationProductId: 'p-phone-lhr',
              dispatchedQty: 2,
              unitCost: 20000,
              dispatchedSerials: ['358901245678901', '358901245678902'],
              product: { id: 'p-phone-isb', name: 'Smartphone 4G 64GB', requiresSerial: true },
            },
          ],
        }),
      },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    const service = new StockTransfersService(prisma);

    await expect(
      service.receiveTransfer(
        'biz-1',
        'trf-1',
        'u-owner',
        {
          items: [
            {
              transferItemId: 'ti-1',
              receivedQty: 2,
              receivedSerials: ['358901245678901', '999999999999999'],
            },
          ],
        },
        { companyId: 'comp-1', storeRole: 'COMPANY_OWNER' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('marks transfer DISCREPANCY_HOLD and missing IMEI DISCREPANCY_MISSING on partial receipt, and COMPLETED on full match', async () => {
    const serialUpdates: any[] = [];
    const transferUpdates: any[] = [];
    const auditLogs: any[] = [];

    const makePrisma = () => {
      const p: any = {
        company: { findUnique: vi.fn().mockResolvedValue(twoBranchCompany) },
        stockTransfer: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'trf-1',
            transferNumber: 'TRF-2026-0001',
            companyId: 'comp-1',
            fromStoreId: 'store-isb',
            toStoreId: 'store-lhr',
            status: 'IN_TRANSIT',
            fromStore: twoBranchCompany.stores[0],
            toStore: twoBranchCompany.stores[1],
            items: [
              {
                id: 'ti-1',
                productId: 'p-phone-isb',
                destinationProductId: 'p-phone-lhr',
                dispatchedQty: 2,
                unitCost: 20000,
                dispatchedSerials: ['358901245678901', '358901245678902'],
                product: { id: 'p-phone-isb', name: 'Smartphone 4G 64GB', requiresSerial: true },
              },
            ],
          }),
          update: vi.fn(async (arg: any) => {
            transferUpdates.push(arg);
            return { ...arg.data, id: 'trf-1', transferNumber: 'TRF-2026-0001', totalCostValuation: 40000, items: [] };
          }),
        },
        stockTransferItem: { update: vi.fn().mockResolvedValue({}) },
        inventoryItem: {
          findUnique: vi.fn().mockResolvedValue({ id: 'inv-lhr', inTransitInQty: 2, onHand: 0, available: 0 }),
          update: vi.fn().mockResolvedValue({}),
        },
        inventoryMovement: { create: vi.fn().mockResolvedValue({}) },
        product: { update: vi.fn().mockResolvedValue({}) },
        productSerial: {
          updateMany: vi.fn(async (arg: any) => {
            serialUpdates.push(arg);
            return { count: 1 };
          }),
        },
        auditLog: {
          create: vi.fn(async (arg: any) => {
            auditLogs.push(arg);
            return {};
          }),
        },
        $transaction: vi.fn(async (cb: any) => cb(p)),
      };
      return p;
    };

    // Case 1: Only 1 of 2 IMEIs arrived -> DISCREPANCY_HOLD + DISCREPANCY_MISSING
    const servicePartial = new StockTransfersService(makePrisma());
    await servicePartial.receiveTransfer(
      'biz-1',
      'trf-1',
      'u-mgr-lhr',
      {
        items: [{ transferItemId: 'ti-1', receivedQty: 1, receivedSerials: ['358901245678901'] }],
        discrepancyNotes: 'Second box seal tampered',
      },
      { companyId: 'comp-1', storeRole: 'STORE_MANAGER', assignedStoreId: 'store-lhr' },
    );

    expect(transferUpdates[0].data.status).toBe('DISCREPANCY_HOLD');
    expect(serialUpdates.find((u) => u.where.serialNumber === '358901245678901')?.data.status).toBe('IN_STOCK');
    expect(serialUpdates.find((u) => u.where.serialNumber === '358901245678901')?.data.storeId).toBe('store-lhr');
    expect(serialUpdates.find((u) => u.where.serialNumber === '358901245678902')?.data.status).toBe(
      'DISCREPANCY_MISSING',
    );
    expect(auditLogs.length).toBe(1);

    // Case 2: Both IMEIs verified -> COMPLETED
    serialUpdates.length = 0;
    transferUpdates.length = 0;
    const serviceComplete = new StockTransfersService(makePrisma());
    await serviceComplete.receiveTransfer(
      'biz-1',
      'trf-1',
      'u-mgr-lhr',
      {
        items: [
          {
            transferItemId: 'ti-1',
            receivedQty: 2,
            receivedSerials: ['358901245678901', '358901245678902'],
          },
        ],
      },
      { companyId: 'comp-1', storeRole: 'STORE_MANAGER', assignedStoreId: 'store-lhr' },
    );
    expect(transferUpdates[0].data.status).toBe('COMPLETED');
    expect(serialUpdates.every((u) => u.data.status === 'IN_STOCK' && u.data.storeId === 'store-lhr')).toBe(true);
  });
});
