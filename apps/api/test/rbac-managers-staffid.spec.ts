import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { StoresService } from '../src/modules/stores/stores.module';
import { SuperAdminService } from '../src/modules/super-admin/super-admin.module';

describe('Strict RBAC ACCESS_NOT_GRANTED, Store Staff IDs & Dharix Manager Hierarchy', () => {
  it('returns structured ACCESS_NOT_GRANTED payload from RolesGuard on unauthorized role', () => {
    const reflector: any = {
      getAllAndOverride: vi.fn().mockReturnValue(['OWNER', 'ADMIN']),
    };
    const guard = new RolesGuard(reflector);
    const ctx: any = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: { activeRole: { name: 'CASHIER' } },
        }),
      }),
    };

    try {
      guard.canActivate(ctx);
      expect.fail('Expected ForbiddenException');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ForbiddenException);
      const response = err.getResponse();
      expect(response.code).toBe('ACCESS_NOT_GRANTED');
      expect(response.message).toContain('Access not granted');
    }
  });

  it('blocks STORE_MANAGER from modifying Owner ID or Manager ID while allowing COMPANY_OWNER and assigned DHARIX_MANAGER', async () => {
    const prisma: any = {
      storeUser: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'su-owner',
          userId: 'u-owner',
          companyId: 'comp-1',
          storeId: null,
          role: 'COMPANY_OWNER',
          storeStaffCode: 'OWN-001',
          user: { id: 'u-owner', name: 'Owner' },
        }),
        update: vi.fn(),
      },
      managerCompanyAssignment: {
        findUnique: vi.fn(async ({ where }: any) =>
          where.dharixManagerUserId_companyId.dharixManagerUserId === 'u-dm-assigned'
            ? { id: 'assign-1' }
            : null,
        ),
      },
      user: { update: vi.fn() },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };

    const storesService = new StoresService(prisma);

    // STORE_MANAGER blocked from editing OWN-001
    await expect(
      storesService.updateStoreStaffId(
        'comp-1',
        'store-1',
        'su-owner',
        'u-mgr',
        { storeStaffCode: 'OWN-999' },
        { storeRole: 'STORE_MANAGER', assignedStoreId: 'store-1' },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Unassigned DHARIX_MANAGER blocked
    await expect(
      storesService.updateStoreStaffId(
        'comp-1',
        'store-1',
        'su-owner',
        'u-dm-unassigned',
        { storeStaffCode: 'OWN-999' },
        { isDharixManager: true },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Assigned DHARIX_MANAGER allowed to update/reset OWN-001
    prisma.storeUser.findFirst
      .mockResolvedValueOnce({
        id: 'su-owner',
        userId: 'u-owner',
        companyId: 'comp-1',
        storeId: null,
        role: 'COMPANY_OWNER',
        storeStaffCode: 'OWN-001',
        user: { id: 'u-owner', name: 'Owner' },
      })
      .mockResolvedValueOnce(null); // no duplicate code clash
    const ok = await storesService.updateStoreStaffId(
      'comp-1',
      'store-1',
      'su-owner',
      'u-dm-assigned',
      { storeStaffCode: 'OWN-002' },
      { isDharixManager: true },
    );
    expect(ok.success).toBe(true);
    expect(ok.storeStaffCode).toBe('OWN-002');
  });

  it('strictly scopes Dharix Manager portal to assigned companies only', async () => {
    const prisma: any = {
      managerCompanyAssignment: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([
          {
            company: {
              id: 'comp-assigned',
              name: 'Dharix Demo Retail Pvt Ltd',
              owner: { id: 'u-o', name: 'Hamza', email: 'owner@dharix.com' },
              planTier: 'PRO',
              subscriptionStatus: 'ACTIVE',
              trialEndsAt: new Date(),
              currentPeriodEndsAt: null,
              maxStores: 3,
              maxUsersPerStore: 5,
              stores: [],
              _count: { stores: 3, storeUsers: 4 },
            },
          },
        ]),
      },
    };

    const superAdminService = new SuperAdminService(prisma);

    // Listing returns ONLY assigned company
    const listed = await superAdminService.listAssignedCompaniesForManager('u-dm-1', false);
    expect(listed.companies).toHaveLength(1);
    expect(listed.companies[0].id).toBe('comp-assigned');

    // Accessing an unassigned company's staff IDs throws 403 ACCESS_NOT_GRANTED
    await expect(
      superAdminService.getCompanyStaffIdsForManager('u-dm-1', 'comp-other', false),
    ).rejects.toThrow(ForbiddenException);
  });
});
