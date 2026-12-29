import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { isCompanyTrialExpired, resolveEffectiveCompanySubscription } from '../constants/plan-tiers';
import { AppPrismaService } from '../services/prisma.service';

const BILLING_EXEMPT_PREFIXES = ['/api/subscriptions', '/api/v1/subscriptions', '/api/plans', '/api/v1/plans', '/api/auth', '/api/v1/auth', '/api/health', '/api/v1/health', '/api/sync', '/api/v1/sync'];

@Injectable()
export class TenantMembershipGuard implements CanActivate {
  constructor(private readonly prisma: AppPrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    if (!user.activeBusinessId) {
      if (user.isDharixManager || user.isSuperAdmin) {
        throw new HttpException(
          {
            statusCode: HttpStatus.FORBIDDEN,
            code: 'ACCESS_NOT_GRANTED',
            message: 'Access not granted for this user. Platform accounts cannot call tenant-scoped user endpoints directly.',
          },
          HttpStatus.FORBIDDEN,
        );
      }
      throw new UnauthorizedException('No active business context');
    }

    const membership = await this.prisma.businessMembership.findFirst({
      where: {
        userId: user.id,
        businessId: user.activeBusinessId,
        isActive: true,
      },
      include: {
        business: true,
        role: true,
      },
    });

    if (!membership) {
      throw new UnauthorizedException('Invalid business membership');
    }

    request.tenant = membership.business;
    request.membership = membership;

    // Resolve Company -> Store -> StoreUser hierarchy with safe fallback
    if (typeof this.prisma.company?.findUnique === 'function') {
      let company = await this.prisma.company.findUnique({
        where: { businessId: membership.business.id },
        include: {
          stores: {
            where: { isActive: true },
            orderBy: { createdAt: 'asc' },
          },
        },
      });

      if (!company) {
        company = await this.prisma.company.create({
          data: {
            businessId: membership.business.id,
            name: membership.business.name,
            ownerUserId: user.id,
            planTier: 'BASIC',
            subscriptionStatus: 'ACTIVE',
            maxStores: 1,
            maxUsersPerStore: 2,
          },
          include: {
            stores: { where: { isActive: true }, orderBy: { createdAt: 'asc' } },
          },
        });
      }

      let stores = company.stores;
      if (stores.length === 0 && typeof this.prisma.store?.create === 'function') {
        const defaultStore = await this.prisma.store.create({
          data: {
            companyId: company.id,
            name: membership.business.name,
            city: 'Lahore',
            address: membership.business.address ?? undefined,
            phone: membership.business.phone ?? undefined,
            registerNumber: 'Register #1',
            isActive: true,
          },
        });
        stores = [defaultStore];
      }

      let storeUser =
        typeof this.prisma.storeUser?.findUnique === 'function'
          ? await this.prisma.storeUser.findUnique({
              where: {
                userId_companyId: {
                  userId: user.id,
                  companyId: company.id,
                },
              },
            })
          : null;

      if (!storeUser && typeof this.prisma.storeUser?.create === 'function') {
        const roleLower = (membership.role?.name ?? '').toLowerCase();
        const mappedRole =
          roleLower === 'owner' || roleLower === 'admin'
            ? 'COMPANY_OWNER'
            : roleLower.includes('manager')
              ? 'STORE_MANAGER'
              : 'SALESPERSON';
        storeUser = await this.prisma.storeUser.create({
          data: {
            userId: user.id,
            companyId: company.id,
            storeId: mappedRole === 'COMPANY_OWNER' ? null : (stores[0]?.id ?? null),
            role: mappedRole,
            isActive: true,
          },
        });
      }

      const rawUrl = String(request.originalUrl || request.url || '');
      const isSyncBatchRoute = rawUrl.startsWith('/api/sync/batch') || rawUrl.startsWith('/api/v1/sync/batch');

      // Block suspended companies from POS/ERP access (unless Platform Super Admin or syncing pre-suspension offline sales)
      if (company.subscriptionStatus === 'SUSPENDED' && !user.isSuperAdmin && !isSyncBatchRoute) {
        throw new HttpException(
          {
            statusCode: HttpStatus.FORBIDDEN,
            code: 'COMPANY_SUSPENDED',
            message: company.suspendedReason || 'Your company account is currently suspended. Contact Dharix support.',
          },
          HttpStatus.FORBIDDEN,
        );
      }

      // Check 3-Day Free Trial expiration and enforce write lock on non-billing routes
      const expired = isCompanyTrialExpired(company);
      if (expired && company.subscriptionStatus !== 'EXPIRED' && company.subscriptionStatus !== 'SUSPENDED') {
        await this.prisma.company.update({
          where: { id: company.id },
          data: { subscriptionStatus: 'EXPIRED' },
        });
        company.subscriptionStatus = 'EXPIRED';
      }

      const method = String(request.method || 'GET').toUpperCase();
      const isBillingExempt = BILLING_EXEMPT_PREFIXES.some((prefix) => rawUrl.startsWith(prefix));
      const isWriteMethod = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';

      if (expired && isWriteMethod && !isBillingExempt) {
        throw new HttpException(
          {
            statusCode: HttpStatus.PAYMENT_REQUIRED,
            code: 'TRIAL_EXPIRED',
            message: company.isCustom
              ? 'Your custom subscription has expired — contact Dharix billing to renew'
              : 'Your 3-day free trial has ended — choose a plan to continue',
          },
          HttpStatus.PAYMENT_REQUIRED,
        );
      }

      // Resolve requested branch (x-store-id header -> JWT activeStoreId -> primary store)
      const headerStoreId = typeof request.headers?.['x-store-id'] === 'string' ? request.headers['x-store-id'].trim() : undefined;
      const requestedStoreId = headerStoreId || user.activeStoreId;

      let activeStore = stores[0] ?? null;
      let isConsolidatedView = false;

      if (storeUser && storeUser.role !== 'COMPANY_OWNER' && storeUser.storeId) {
        activeStore = stores.find((s) => s.id === storeUser.storeId) ?? stores[0] ?? null;
      } else if (requestedStoreId === 'all') {
        isConsolidatedView = true;
        activeStore = stores[0] ?? null;
      } else if (requestedStoreId) {
        activeStore = stores.find((s) => s.id === requestedStoreId) ?? stores[0] ?? null;
      }

      request.company = company;
      request.effectiveSubscription = resolveEffectiveCompanySubscription(company);
      request.store = activeStore;
      request.storeUser = storeUser;
      request.activeCompanyId = company.id;
      request.activeStoreId = isConsolidatedView ? undefined : activeStore?.id;
    }

    return true;
  }
}
