import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import {
  normalizePakistanWhatsApp,
  NotificationsService,
} from '../src/modules/notifications/notifications.module';

describe('Automated Notification & Alert Engine (Closing Summaries, Low-Stock & Trial Reminders)', () => {
  it('hides sensitive alerts from SALESPERSON and blocks preferences/PO actions with ACCESS_NOT_GRANTED', async () => {
    const prisma: any = {};
    const service = new NotificationsService(prisma);
    const salesScope = { companyId: 'comp-1', activeStoreId: 'store-1', storeRole: 'SALESPERSON' };

    const feed = await service.listNotifications('biz-1', 'u-sales', salesScope);
    expect(feed.restrictedForRole).toBe(true);
    expect(feed.unreadCount).toBe(0);
    expect(feed.notifications).toEqual([]);

    for (const action of [
      () => service.updatePreferences('biz-1', { ownerWhatsAppNumber: '03001122334' }, salesScope),
      () => service.sendTestAlert('biz-1', 'u-sales', salesScope),
      () => service.createDraftPoFromLowStock('biz-1', 'u-sales', { productIds: ['p-1'] }, salesScope),
    ]) {
      try {
        await action();
        expect.fail('Expected ForbiddenException');
      } catch (err: any) {
        expect(err).toBeInstanceOf(ForbiddenException);
        expect(err.getResponse().code).toBe('ACCESS_NOT_GRANTED');
      }
    }
  });

  it('normalizes Pakistani WhatsApp numbers to 923XXXXXXXXX', () => {
    expect(normalizePakistanWhatsApp('0300-1122334')).toBe('923001122334');
    expect(normalizePakistanWhatsApp('+92 321 8899441')).toBe('923218899441');
    expect(normalizePakistanWhatsApp('')).toBeNull();
  });

  it('triggers CRITICAL out-of-stock and WARNING low-stock alerts while deduplicating within 24 hours', async () => {
    const createdNotifs: any[] = [];
    const prisma: any = {
      company: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'comp-1',
          name: 'Dharix Demo',
          owner: { email: 'owner@dharix.com' },
          stores: [{ id: 'store-1', name: 'Prince Store', displayName: 'Prince Store', city: 'Rawalpindi' }],
        }),
      },
      notificationPreference: {
        findUnique: vi.fn().mockResolvedValue({
          companyId: 'comp-1',
          storeId: 'store-1',
          lowStockAlertEnabled: true,
          webhookUrl: null,
        }),
      },
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'inv-1',
            onHand: 0,
            lowStockThreshold: 5,
            preferredReorderQty: 8,
            product: { id: 'p-out', name: 'iPhone 18 Pro', sku: 'IP18', unit: 'pcs', isActive: true, stockAlertLevel: 5 },
          },
          {
            id: 'inv-2',
            onHand: 3,
            lowStockThreshold: 5,
            preferredReorderQty: 10,
            product: { id: 'p-low', name: 'USB-C Adapter', sku: 'USBC', unit: 'pcs', isActive: true, stockAlertLevel: 5 },
          },
          {
            id: 'inv-3',
            onHand: 2,
            lowStockThreshold: 5,
            preferredReorderQty: 10,
            product: { id: 'p-dup', name: 'Already Alerted', sku: 'DUP1', unit: 'pcs', isActive: true, stockAlertLevel: 5 },
          },
        ]),
      },
      systemNotification: {
        findFirst: vi.fn(async ({ where }: any) =>
          where.dedupeKey === 'low-stock:store-1:p-dup' ? { id: 'existing-unread' } : null,
        ),
        create: vi.fn(async ({ data }: any) => {
          createdNotifs.push(data);
          return { id: `notif-${createdNotifs.length}`, ...data };
        }),
      },
    };

    const service = new NotificationsService(prisma);
    const alerts = await service.checkAndNotifyLowStock({
      businessId: 'biz-1',
      companyId: 'comp-1',
      storeId: 'store-1',
    });

    expect(alerts.length).toBe(2);
    expect(createdNotifs.find((n) => n.metadataJson.productId === 'p-out')?.severity).toBe('CRITICAL');
    expect(createdNotifs.find((n) => n.metadataJson.productId === 'p-low')?.severity).toBe('WARNING');
    expect(createdNotifs.find((n) => n.metadataJson.productId === 'p-dup')).toBeUndefined();
  });

  it('creates DRAFT Purchase Order grouped by last supplier with preferredReorderQty from low-stock items', async () => {
    const poCreates: any[] = [];
    const prisma: any = {
      company: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'comp-1',
          stores: [{ id: 'store-1', name: 'Super Mart' }],
          owner: { email: 'owner@dharix.com' },
        }),
      },
      supplier: { findFirst: vi.fn().mockResolvedValue({ id: 'sup-default', name: 'Fallback Supplier' }) },
      inventoryItem: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'inv-1',
            productId: 'p-1',
            preferredReorderQty: 12,
            product: { id: 'p-1', name: 'iPhone 18 Pro', costPrice: new Prisma.Decimal(400000) },
          },
        ]),
      },
      gRNItem: { findFirst: vi.fn().mockResolvedValue({ grn: { supplierId: 'sup-mobile' } }) },
      purchaseOrderItem: { findFirst: vi.fn().mockResolvedValue(null) },
      purchaseOrder: {
        count: vi.fn().mockResolvedValue(3),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(async ({ data }: any) => {
          poCreates.push(data);
          return { id: 'po-new', poNumber: data.poNumber, orderNumber: data.orderNumber };
        }),
      },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };

    const service = new NotificationsService(prisma);
    const res = await service.createDraftPoFromLowStock(
      'biz-1',
      'u-owner',
      { productIds: ['p-1'] },
      { companyId: 'comp-1', activeStoreId: 'store-1', storeRole: 'COMPANY_OWNER' },
    );

    expect(res.createdCount).toBe(1);
    expect(poCreates[0].supplierId).toBe('sup-mobile');
    expect(poCreates[0].status).toBe('DRAFT');
    expect(poCreates[0].items.create[0].orderedQty).toBe(12);
    expect(poCreates[0].totalAmount).toBe(4800000);
  });

  it('triggers CRITICAL <3h trial alert for both COMPANY_OWNER and assigned DHARIX_MANAGER', async () => {
    const createdNotifs: any[] = [];
    const twoHoursFromNow = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const prisma: any = {
      company: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'comp-trial',
          name: 'Lahore Fresh Mart',
          planTier: 'TRIAL',
          subscriptionStatus: 'TRIALING',
          trialEndsAt: twoHoursFromNow,
          currentPeriodEndsAt: null,
          owner: { id: 'u-trial', name: 'Bilal', email: 'trial@dharix.com' },
          stores: [{ id: 'st-1' }],
          managerAssignments: [{ dharixManagerUserId: 'u-dm-1' }],
        }),
      },
      systemNotification: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(async ({ data }: any) => {
          createdNotifs.push(data);
          return { id: `n-${createdNotifs.length}`, ...data };
        }),
      },
    };

    const service = new NotificationsService(prisma);
    await service.evaluateSubscriptionMilestones('comp-trial');

    expect(createdNotifs.length).toBe(2);
    expect(createdNotifs.find((n) => n.targetRole === 'COMPANY_OWNER')?.severity).toBe('CRITICAL');
    expect(createdNotifs.find((n) => n.targetRole === 'DHARIX_MANAGER')?.actionUrl).toBe('/manager-admin');
  });
});
