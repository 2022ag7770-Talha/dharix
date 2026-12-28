import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { SuperAdminGuard } from '../src/common/guards/super-admin.guard';
import { SuperAdminService } from '../src/modules/super-admin/super-admin.module';

describe('Platform Super-Admin Guard & Service', () => {
  it('blocks tenant roles (COMPANY_OWNER / STORE_MANAGER / SALESPERSON) and allows only isSuperAdmin users', async () => {
    const prisma = {
      user: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ id: 'owner-1', isSuperAdmin: false, isActive: true })
          .mockResolvedValueOnce({ id: 'sa-1', isSuperAdmin: true, isActive: true }),
      },
    };
    const guard = new SuperAdminGuard(prisma as never);

    const makeContext = (userId: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: userId } }),
        }),
      }) as never;

    await expect(guard.canActivate(makeContext('owner-1'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(guard.canActivate(makeContext('sa-1'))).resolves.toBe(true);
  });

  it('computes accurate MRR & KPIs and executes plan upgrade, limit override, and suspension cleanly', async () => {
    const mockPlans = [
      { id: 'p1', tier: 'TRIAL', name: '3-Day Free Trial', tagline: '', pricePkr: 0, maxStores: 1, maxUsersPerStore: 2, featureFlags: {}, isActive: true },
      { id: 'p2', tier: 'BASIC', name: 'Basic', tagline: '', pricePkr: 2500, maxStores: 1, maxUsersPerStore: 2, featureFlags: {}, isActive: true },
      { id: 'p3', tier: 'PRO', name: 'Pro', tagline: '', pricePkr: 6500, maxStores: 3, maxUsersPerStore: 5, featureFlags: {}, isActive: true },
      { id: 'p4', tier: 'ENTERPRISE', name: 'Enterprise', tagline: '', pricePkr: 14500, maxStores: null, maxUsersPerStore: null, featureFlags: {}, isActive: true },
    ];

    const companies = [
      {
        id: 'comp-pro',
        businessId: 'biz-1',
        name: 'Dharix Demo Retail Pvt Ltd',
        planTier: 'PRO',
        subscriptionStatus: 'ACTIVE',
        trialEndsAt: new Date(Date.now() + 86400000),
        subscriptionExpiresAt: new Date(Date.now() + 30 * 86400000),
        suspendedReason: null,
        maxStores: 3,
        maxUsersPerStore: 5,
        createdAt: new Date(),
        owner: { id: 'u1', name: 'Owner', email: 'owner@dharix.com' },
        stores: [{ id: 's1', name: 'Super Mart - Islamabad', city: 'Islamabad', registerNumber: 'Register #1', _count: { products: 5, sales: 12, storeUsers: 2 } }],
        storeUsers: [{ id: 'su1', userId: 'u1', role: 'COMPANY_OWNER', storeId: null, isActive: true, user: { id: 'u1', name: 'Owner', email: 'owner@dharix.com', isActive: true }, store: null }],
      },
      {
        id: 'comp-trial',
        businessId: 'biz-2',
        name: 'Lahore Fresh Trial Mart',
        planTier: 'TRIAL',
        subscriptionStatus: 'TRIALING',
        trialEndsAt: new Date(Date.now() + 48 * 3600000),
        subscriptionExpiresAt: null,
        suspendedReason: null,
        maxStores: 1,
        maxUsersPerStore: 2,
        createdAt: new Date(),
        owner: { id: 'u2', name: 'Trial Owner', email: 'trial@dharix.com' },
        stores: [{ id: 's2', name: 'Main Branch', city: 'Lahore', registerNumber: 'Register #1', _count: { products: 2, sales: 1, storeUsers: 1 } }],
        storeUsers: [],
      },
      {
        id: 'comp-susp',
        businessId: 'biz-3',
        name: 'Suspended Mart',
        planTier: 'BASIC',
        subscriptionStatus: 'SUSPENDED',
        trialEndsAt: new Date(),
        subscriptionExpiresAt: null,
        suspendedReason: 'Non-payment',
        maxStores: 1,
        maxUsersPerStore: 2,
        createdAt: new Date(),
        owner: { id: 'u3', name: 'Test', email: 'susp@dharix.com' },
        stores: [],
        storeUsers: [],
      },
    ];

    const prisma = {
      platformPlanConfig: {
        findMany: vi.fn().mockResolvedValue(mockPlans),
        update: vi.fn().mockImplementation(async ({ where, data }) => ({
          ...mockPlans.find((p) => p.tier === where.tier),
          ...data,
        })),
      },
      company: {
        findMany: vi.fn().mockResolvedValue(companies),
        findUnique: vi.fn().mockResolvedValue(companies[1]),
        update: vi.fn().mockImplementation(async ({ data }) => ({ ...companies[1], ...data })),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({}),
      },
    };

    const service = new SuperAdminService(prisma as never);
    const overview = await service.getOverview();

    expect(overview.kpis.totalCompanies).toBe(3);
    expect(overview.kpis.activePaidSubscriptions).toBe(1);
    expect(overview.kpis.activeTrials).toBe(1);
    expect(overview.kpis.expiredOrSuspended).toBe(1);
    expect(overview.kpis.totalMrrPkr).toBe(6500);

    // Activate 30-day manual JazzCash subscription on Trial company
    const upgraded = await service.updateCompanyPlan('comp-trial', {
      planTier: 'PRO',
      activateDays: 30,
      paymentChannel: 'JazzCash',
      paymentReference: 'JC-998811',
    });
    expect(upgraded.planTier).toBe('PRO');
    expect(upgraded.subscriptionStatus).toBe('ACTIVE');

    // Override limits to unlimited
    const customLimits = await service.updateCompanyLimits('comp-trial', {
      maxStores: null,
      maxUsersPerStore: 25,
    });
    expect(customLimits.maxStores).toBeNull();
    expect(customLimits.maxUsersPerStore).toBe(25);

    // Suspend company
    const suspended = await service.updateCompanyStatus('comp-trial', {
      status: 'SUSPENDED',
      reason: 'Invoice overdue',
    });
    expect(suspended.subscriptionStatus).toBe('SUSPENDED');
  });
});
