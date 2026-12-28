import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import {
  computeLoyaltyTier,
  LoyaltyPromosService,
} from '../src/modules/loyalty-promos/loyalty-promos.module';
import { SalesService } from '../src/modules/sales/sales.module';

describe('Customer Loyalty Points, Promo Coupons & Store Gift Cards', () => {
  it('blocks SALESPERSON with ACCESS_NOT_GRANTED on coupon creation, config edits, manual point adjustments, and gift card voiding', async () => {
    const prisma: any = {
      company: { findUnique: vi.fn().mockResolvedValue({ id: 'comp-1' }) },
    };
    const service = new LoyaltyPromosService(prisma);
    const salesScope = { companyId: 'comp-1', storeRole: 'SALESPERSON', activeStoreId: 'store-1' };

    for (const action of [
      () => service.updateConfig('biz-1', { isEnabled: false }, salesScope),
      () =>
        service.createCoupon(
          'biz-1',
          { code: 'HACK50', title: 'Test', discountType: 'PERCENTAGE', discountValue: 50 },
          salesScope,
        ),
      () => service.adjustCustomerLoyalty('biz-1', 'cust-1', { pointsDelta: 500 }, salesScope),
      () => service.voidGiftCard('biz-1', 'gc-1', { reason: 'test' }, salesScope),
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

  it('validates percentage coupon with max cap and enforces department-scoped coupon eligibility', async () => {
    const prisma: any = {
      company: { findUnique: vi.fn().mockResolvedValue({ id: 'comp-1' }) },
      promoCoupon: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.companyId_code.code === 'WELCOME10') {
            return {
              id: 'c-1',
              code: 'WELCOME10',
              title: '10% Off Up to 1500',
              discountType: 'PERCENTAGE',
              discountValue: new Prisma.Decimal(10),
              minCartSubtotalPkr: new Prisma.Decimal(500),
              maxDiscountCapPkr: new Prisma.Decimal(1500),
              applicableDepartmentId: null,
              applicableCollectionId: null,
              validFrom: null,
              validUntil: null,
              totalUsageLimit: 100,
              perCustomerLimit: 5,
              timesUsed: 2,
              isActive: true,
            };
          }
          if (where.companyId_code.code === 'ACC500') {
            return {
              id: 'c-2',
              code: 'ACC500',
              title: 'Rs. 500 Off Accessories',
              discountType: 'FIXED_AMOUNT',
              discountValue: new Prisma.Decimal(500),
              minCartSubtotalPkr: new Prisma.Decimal(1500),
              maxDiscountCapPkr: new Prisma.Decimal(500),
              applicableDepartmentId: 'dept-acc',
              applicableDepartment: { id: 'dept-acc', name: 'Accessories' },
              applicableCollectionId: null,
              validFrom: null,
              validUntil: null,
              totalUsageLimit: 100,
              perCustomerLimit: 2,
              timesUsed: 0,
              isActive: true,
            };
          }
          return null;
        }),
      },
      couponRedemption: { count: vi.fn().mockResolvedValue(0) },
      product: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new LoyaltyPromosService(prisma);

    // 1. WELCOME10 on Rs. 30,000 cart -> capped at Rs. 1,500
    const res1 = await service.validateCoupon(
      'biz-1',
      {
        code: 'WELCOME10',
        items: [{ productId: 'p-1', lineSubtotal: 30000 }],
      },
      { companyId: 'comp-1' },
    );
    expect(res1.valid).toBe(true);
    expect(res1.discountAmountPkr).toBe(1500);

    // 2. ACC500 rejects cart with no Accessories items
    await expect(
      service.validateCoupon(
        'biz-1',
        {
          code: 'ACC500',
          items: [{ productId: 'p-phone', departmentId: 'dept-phones', lineSubtotal: 25000 }],
        },
        { companyId: 'comp-1' },
      ),
    ).rejects.toThrow(BadRequestException);

    // 3. ACC500 succeeds when Accessories item is present
    const res2 = await service.validateCoupon(
      'biz-1',
      {
        code: 'ACC500',
        items: [{ productId: 'p-charger', departmentId: 'dept-acc', lineSubtotal: 5500 }],
      },
      { companyId: 'comp-1' },
    );
    expect(res2.discountAmountPkr).toBe(500);
  });

  it('allows SALESPERSON to issue a Gift Card and links CASH payment to active RegisterShift', async () => {
    const shiftUpdates: any[] = [];
    const prisma: any = {
      company: { findUnique: vi.fn().mockResolvedValue({ id: 'comp-1' }) },
      giftCard: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(async ({ data }: any) => ({
          id: 'gc-new',
          ...data,
          initialBalancePkr: new Prisma.Decimal(data.initialBalancePkr),
          currentBalancePkr: new Prisma.Decimal(data.currentBalancePkr),
        })),
      },
      registerShift: {
        findFirst: vi.fn().mockResolvedValue({ id: 'shift-1', status: 'OPEN' }),
        update: vi.fn(async (arg: any) => {
          shiftUpdates.push(arg);
          return {};
        }),
      },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    const service = new LoyaltyPromosService(prisma);

    const card = await service.issueGiftCard(
      'biz-1',
      'u-sales',
      { initialBalancePkr: 2500, paymentMethod: 'CASH', recipientName: 'Ali' },
      { companyId: 'comp-1', activeStoreId: 'store-1', storeRole: 'SALESPERSON' },
    );

    expect(card.cardCode).toMatch(/^GC-\d{4}-\d{4}$/);
    expect(card.currentBalancePkr).toBe(2500);
    expect(card.shiftLinked).toBe(true);
    expect(shiftUpdates[0].data.expectedCash.increment).toBe(2500);
  });

  it('computes loyalty tiers accurately (BRONZE -> SILVER -> GOLD)', () => {
    expect(computeLoyaltyTier(0, 500, 2000)).toBe('BRONZE');
    expect(computeLoyaltyTier(450, 500, 2000)).toBe('BRONZE');
    expect(computeLoyaltyTier(500, 500, 2000)).toBe('SILVER');
    expect(computeLoyaltyTier(2100, 500, 2000)).toBe('GOLD');
  });

  it('applies Promo Coupon + Loyalty Points + Gift Card at POS without triggering SALESPERSON manual discount PIN', async () => {
    const giftCardUpdates: any[] = [];
    const loyaltyEntries: any[] = [];
    const saleCreates: any[] = [];

    const tx: any = {
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'p-acc',
            name: '20W USB-C Adapter',
            sku: 'ADPT-20W',
            salePrice: new Prisma.Decimal(5000),
            costPrice: new Prisma.Decimal(3500),
            taxRate: new Prisma.Decimal(0),
            departmentId: 'dept-acc',
            collectionId: null,
            inventoryItems: [{ id: 'inv-1', available: 10, onHand: 10 }],
          },
        ]),
        update: vi.fn().mockResolvedValue({}),
      },
      customer: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'cust-tariq',
          name: 'Tariq Mehmood',
          outstandingBalance: new Prisma.Decimal(0),
          loyaltyPointsBalance: 450,
          lifetimePointsEarned: 450,
          loyaltyTier: 'BRONZE',
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      business: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'biz-1',
          name: 'Super Mart',
          defaultTaxRate: new Prisma.Decimal(0),
          isFbrEnabled: false,
          maxSalespersonDiscountPercent: new Prisma.Decimal(5),
        }),
      },
      promoCoupon: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'c-1',
          code: 'WELCOME10',
          discountType: 'PERCENTAGE',
          discountValue: new Prisma.Decimal(10),
          minCartSubtotalPkr: new Prisma.Decimal(500),
          maxDiscountCapPkr: new Prisma.Decimal(1500),
          applicableDepartmentId: null,
          applicableCollectionId: null,
          validFrom: null,
          validUntil: null,
          totalUsageLimit: 100,
          perCustomerLimit: 5,
          timesUsed: 0,
          isActive: true,
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      couponRedemption: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({}),
      },
      loyaltyProgramConfig: {
        findUnique: vi.fn().mockResolvedValue({
          isEnabled: true,
          earnSpendUnitPkr: new Prisma.Decimal(100),
          earnPointsPerUnit: new Prisma.Decimal(1),
          redeemPointValuePkr: new Prisma.Decimal(1),
          minPointsToRedeem: 50,
          maxRedeemPercentOfBill: new Prisma.Decimal(50),
          excludeTaxFromPointsCalc: true,
          allowPointsOnKhataCredit: false,
          silverTierPoints: 500,
          goldTierPoints: 2000,
        }),
      },
      loyaltyLedgerEntry: {
        create: vi.fn(async (arg: any) => {
          loyaltyEntries.push(arg.data);
          return {};
        }),
      },
      giftCard: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'gc-1',
          cardCode: 'GC-1000-2026',
          status: 'ACTIVE',
          currentBalancePkr: new Prisma.Decimal(5000),
          expiresAt: null,
        }),
        update: vi.fn(async (arg: any) => {
          giftCardUpdates.push(arg.data);
          return {};
        }),
      },
      giftCardTransaction: { create: vi.fn().mockResolvedValue({}) },
      sale: {
        create: vi.fn(async (arg: any) => {
          saleCreates.push(arg.data);
          return { id: 'sale-1', ...arg.data };
        }),
        update: vi.fn().mockResolvedValue({}),
        findUnique: vi.fn().mockResolvedValue({ id: 'sale-1', saleNumber: 'SALE-1' }),
      },
      saleItem: { create: vi.fn().mockResolvedValue({ id: 'si-1' }) },
      inventoryItem: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      inventoryMovement: { create: vi.fn().mockResolvedValue({}) },
      payment: { create: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn(async (cb: any) => cb(tx)),
    };

    const salesService = new SalesService(tx);

    // Subtotal Rs. 5,000; WELCOME10 (-500, 10%) + 400 loyalty pts (-400) = Rs. 900 total promo/loyalty discount (18% of bill!)
    // Manual discount = 0 -> SALESPERSON succeeds WITHOUT needing Manager PIN!
    // Net Payable = Rs. 4,100 paid via GC-1000-2026 (balance 5,000 -> leaves Rs. 900 ACTIVE on card!)
    await salesService.createSale(
      'biz-1',
      {
        items: [{ productId: 'p-acc', quantity: 1 }],
        customerId: 'cust-tariq',
        couponCode: 'WELCOME10',
        loyaltyPointsToRedeem: 400,
        giftCardRedemptions: [{ cardCode: 'GC-1000-2026' }],
        paymentMethod: 'gift_card',
        amountPaid: 0,
      },
      'u-sales',
      { companyId: 'comp-1', storeId: 'store-1', storeRole: 'SALESPERSON' },
    );

    expect(saleCreates[0].couponCode).toBe('WELCOME10');
    expect(Number(saleCreates[0].couponDiscountPkr)).toBe(500);
    expect(saleCreates[0].loyaltyPointsRedeemed).toBe(400);
    expect(Number(saleCreates[0].total)).toBe(4100);
    expect(Number(saleCreates[0].giftCardAmountPkr)).toBe(4100);
    expect(Number(giftCardUpdates[0].currentBalancePkr)).toBe(900);
    expect(giftCardUpdates[0].status).toBe('ACTIVE');
    expect(loyaltyEntries.some((e) => e.entryType === 'REDEEMED_AT_POS' && e.pointsDelta === -400)).toBe(true);
  });
});
