import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { isCompanyTrialExpired } from '../src/common/constants/plan-tiers';
import { SubscriptionsService } from '../src/modules/subscriptions/services/subscriptions.service';
import { SuperAdminService } from '../src/modules/super-admin/super-admin.module';

describe('Self-Serve Billing, Pakistani Wallets/Raast & Super-Admin Verification', () => {
  it('submits payment proof with annual discount pricing, enforces TID anti-reuse, and blocks non-owner roles', async () => {
    const createdReqs: Array<{ data: Record<string, unknown> }> = [];
    const prisma = {
      company: {
        findUnique: vi.fn().mockResolvedValue({ id: 'comp-1', name: 'Lahore Fresh Mart', planTier: 'TRIAL' }),
      },
      platformPlanConfig: {
        findMany: vi.fn().mockResolvedValue([
          {
            tier: 'PRO',
            name: 'Pro',
            displayName: 'Pro Multi-Branch',
            tagline: 'Multi-branch',
            pricePkr: new Prisma.Decimal(5500),
            monthlyPricePkr: new Prisma.Decimal(5500),
            annualPricePkr: new Prisma.Decimal(55000),
            maxStores: 3,
            maxUsersPerStore: 5,
            featuresList: ['3 Branches'],
            isActive: true,
          },
        ]),
      },
      subscriptionPaymentRequest: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce(null) // 1st submission: fresh TID
          .mockResolvedValueOnce({ invoiceNumber: 'SUB-2026-0001' }), // 2nd submission: duplicate approved TID
        count: vi.fn().mockResolvedValue(4),
        create: vi.fn().mockImplementation(async (args) => {
          createdReqs.push(args);
          return { id: 'req-1', createdAt: new Date(), ...args.data };
        }),
      },
    } as unknown as never;

    const service = new SubscriptionsService(prisma);

    // SALESPERSON blocked from viewing portal
    await expect(service.findCurrent('biz-1', { storeRole: 'SALESPERSON' })).rejects.toThrow(ForbiddenException);

    // STORE_MANAGER blocked from submitting payment
    await expect(
      service.submitPaymentRequest(
        'biz-1',
        'u-mgr',
        {
          targetPlanTier: 'PRO',
          billingCycle: 'ANNUAL',
          paymentMethod: 'JAZZCASH',
          senderPhoneOrAccount: '03001234567',
          transactionId: 'JC-10001',
        },
        { storeRole: 'STORE_MANAGER' },
      ),
    ).rejects.toThrow(ForbiddenException);

    // COMPANY_OWNER submits Annual Pro payment via JazzCash
    const created = await service.submitPaymentRequest(
      'biz-1',
      'u-owner',
      {
        targetPlanTier: 'PRO',
        billingCycle: 'ANNUAL',
        paymentMethod: 'JAZZCASH',
        senderAccountName: 'Bilal Ahmed',
        senderPhoneOrAccount: '03001234567',
        transactionId: 'JC-10001',
      },
      { storeRole: 'COMPANY_OWNER' },
    );
    expect(created.amountPkr).toBe(55000);
    expect(created.status).toBe('PENDING_VERIFICATION');
    expect(created.invoiceNumber).toContain('SUB-');

    // Duplicate approved TID blocked with 409 Conflict
    await expect(
      service.submitPaymentRequest(
        'biz-1',
        'u-owner',
        {
          targetPlanTier: 'PRO',
          billingCycle: 'MONTHLY',
          paymentMethod: 'JAZZCASH',
          senderPhoneOrAccount: '03001234567',
          transactionId: 'JC-10001',
        },
        { storeRole: 'COMPANY_OWNER' },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('activates 1-time 24h temporary grace unlock while payment is pending and keeps expired trial unlocked during grace window', async () => {
    const expiredTrialCompany = {
      id: 'comp-exp',
      planTier: 'TRIAL',
      subscriptionStatus: 'EXPIRED',
      trialEndsAt: new Date(Date.now() - 48 * 60 * 60 * 1000),
      gracePeriodActive: false,
      gracePeriodEndsAt: null,
      gracePeriodUsedCount: 0,
    };

    expect(isCompanyTrialExpired(expiredTrialCompany)).toBe(true);

    const prisma = {
      company: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(expiredTrialCompany)
          .mockResolvedValueOnce({ ...expiredTrialCompany, gracePeriodUsedCount: 1 }),
        update: vi.fn().mockImplementation(async ({ data }) => ({ ...expiredTrialCompany, ...data })),
      },
      subscriptionPaymentRequest: {
        findFirst: vi.fn().mockResolvedValue({ id: 'req-pend-1', status: 'PENDING_VERIFICATION' }),
      },
    } as unknown as never;

    const service = new SubscriptionsService(prisma);
    const grace = await service.requestTemporaryGrace('biz-exp', { storeRole: 'COMPANY_OWNER' });
    expect(grace.gracePeriodActive).toBe(true);

    // While grace period is active, trial expiry lock is bypassed for 24 hours
    expect(
      isCompanyTrialExpired({
        ...expiredTrialCompany,
        gracePeriodActive: true,
        gracePeriodEndsAt: grace.gracePeriodEndsAt,
      }),
    ).toBe(false);

    // Second grace request blocked with 409 Conflict
    await expect(service.requestTemporaryGrace('biz-exp', { storeRole: 'COMPANY_OWNER' })).rejects.toThrow(
      ConflictException,
    );
  });

  it('approves payment request atomically (upgrades Company tier/limits & clears grace) and supports rejection with reason', async () => {
    const companyUpdates: Array<{ data: Record<string, unknown> }> = [];
    const txApprove: Record<string, unknown> = {
      subscriptionPaymentRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'req-approve-1',
          invoiceNumber: 'SUB-2026-0002',
          companyId: 'comp-trial',
          targetPlanTier: 'PRO',
          billingCycle: 'ANNUAL',
          amountPkr: new Prisma.Decimal(55000),
          transactionId: 'RAAST-998877',
          status: 'PENDING_VERIFICATION',
          company: { id: 'comp-trial', businessId: 'biz-trial', gracePeriodActive: true },
        }),
        findFirst: vi.fn().mockResolvedValue(null),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'req-approve-1',
          invoiceNumber: 'SUB-2026-0002',
          targetPlanTier: 'PRO',
          billingCycle: 'ANNUAL',
          ...data,
        })),
      },
      platformPlanConfig: {
        findUnique: vi.fn().mockResolvedValue({ maxStores: 3, maxUsersPerStore: 5 }),
      },
      company: {
        update: vi.fn().mockImplementation(async (args) => {
          companyUpdates.push(args);
          return args.data;
        }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };

    const txReject: Record<string, unknown> = {
      subscriptionPaymentRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'req-rej-1',
          invoiceNumber: 'SUB-2026-0003',
          companyId: 'comp-trial',
          status: 'PENDING_VERIFICATION',
          company: { id: 'comp-trial', businessId: 'biz-trial', gracePeriodActive: true },
        }),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'req-rej-1',
          invoiceNumber: 'SUB-2026-0003',
          ...data,
        })),
      },
      company: {
        update: vi.fn().mockImplementation(async (args) => {
          companyUpdates.push(args);
          return args.data;
        }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };

    const prisma = {
      $transaction: vi
        .fn()
        .mockImplementationOnce((cb) => cb(txApprove))
        .mockImplementationOnce((cb) => cb(txReject)),
    } as unknown as never;

    const adminService = new SuperAdminService(prisma);
    const approved = await adminService.approvePaymentRequest('req-approve-1', 'admin-1');
    expect(approved.status).toBe('APPROVED');
    expect(companyUpdates[0]!.data.planTier).toBe('PRO');
    expect(companyUpdates[0]!.data.subscriptionStatus).toBe('ACTIVE');
    expect(companyUpdates[0]!.data.gracePeriodActive).toBe(false);
    expect(companyUpdates[0]!.data.maxStores).toBe(3);

    const rejected = await adminService.rejectPaymentRequest('req-rej-1', 'admin-1', 'Screenshot TID not found in statement');
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.rejectionReason).toContain('TID not found');
    expect(companyUpdates[1]!.data.gracePeriodActive).toBe(false);
  });
});
