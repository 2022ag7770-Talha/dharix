import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DEFAULT_SYSTEM_ROLES } from '../../../common/constants/app.constants';
import { resolveEffectiveCompanySubscription, type PlanTierKey } from '../../../common/constants/plan-tiers';
import { isMasterSuperAdminEmail } from '../../../common/security/security.utils';
import { AppPrismaService } from '../../../common/services/prisma.service';
import { HashService } from '../../auth/services/hash.service';

export interface InviteUserInput {
  email: string;
  name: string;
  roleId?: string;
  password?: string;
  storeId?: string;
  storeRole?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
  pinCode?: string;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() private readonly hashService: HashService = new HashService(),
  ) {}

  private async ensureDefaultRoles(businessId: string) {
    if (typeof this.prisma.role?.findMany !== 'function' || typeof this.prisma.role?.create !== 'function') {
      return;
    }
    const existing = await this.prisma.role.findMany({ where: { businessId } });
    const existingNames = new Set(existing.map((r) => r.name.toLowerCase()));

    for (const roleDef of Object.values(DEFAULT_SYSTEM_ROLES)) {
      if (!existingNames.has(roleDef.name.toLowerCase())) {
        await this.prisma.role.create({
          data: {
            businessId,
            name: roleDef.name,
            description: roleDef.description,
            isSystem: true,
            permissions: roleDef.permissions,
          },
        });
      }
    }
  }

  private mapLegacyRoleToStoreRole(roleName?: string): 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON' {
    const lower = (roleName || '').toLowerCase();
    if (lower === 'owner' || lower === 'admin') return 'COMPANY_OWNER';
    if (lower.includes('manager')) return 'STORE_MANAGER';
    return 'SALESPERSON';
  }

  async getSeatUsage(businessId: string, storeId?: string) {
    const company =
      typeof this.prisma.company?.findUnique === 'function'
        ? await this.prisma.company.findUnique({
            where: { businessId },
            include: { stores: { where: { isActive: true }, orderBy: { createdAt: 'asc' } } },
          })
        : null;

    if (!company) {
      const count = await this.prisma.businessMembership.count({ where: { businessId, isActive: true } });
      return {
        planTier: 'BASIC' as PlanTierKey,
        planName: 'Basic Retail',
        isCustom: false,
        maxUsersPerStore: 2,
        activeSeats: count,
        isSeatLimitReached: count >= 2,
        storeId: null,
        storeName: null,
      };
    }

    const targetStore = (storeId ? company.stores.find((s) => s.id === storeId) : null) ?? company.stores[0] ?? null;
    const effective = resolveEffectiveCompanySubscription(company);
    const maxUsersPerStore = effective.maxUsersPerStore;

    const activeSeats =
      typeof this.prisma.storeUser?.count === 'function'
        ? await this.prisma.storeUser.count({
            where: {
              companyId: company.id,
              isActive: true,
              role: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'] },
              user: { isSuperAdmin: false, isDharixManager: false },
              ...(targetStore ? { OR: [{ storeId: targetStore.id }, { storeId: null }] } : {}),
            },
          })
        : await this.prisma.businessMembership.count({
            where: { businessId, isActive: true, user: { isSuperAdmin: false, isDharixManager: false } },
          });

    return {
      planTier: effective.planTier,
      planName: effective.planName,
      isCustom: effective.isCustom,
      maxUsersPerStore,
      activeSeats,
      isSeatLimitReached: maxUsersPerStore !== null && activeSeats >= maxUsersPerStore,
      storeId: targetStore?.id ?? null,
      storeName: targetStore?.name ?? null,
    };
  }

  private async assertTargetNotPlatformAdmin(targetIdOrUserId: string, actorIsSuperAdmin?: boolean) {
    const directUser = await this.prisma.user.findUnique({
      where: { id: targetIdOrUserId },
      select: { id: true, email: true, isSuperAdmin: true, isDharixManager: true },
    });
    // Self-Protection Lock: talhakhaliddhariwal@gmail.com can NEVER be modified/deleted/downgraded via tenant endpoints
    if (directUser && isMasterSuperAdminEmail(directUser.email)) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted. The master platform Super Admin account is permanently protected.',
      });
    }
    if (!actorIsSuperAdmin && directUser && (directUser.isSuperAdmin || directUser.isDharixManager)) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Platform Super-Admin and Dharix Manager accounts are protected.',
      });
    }
    const byMembership = await this.prisma.businessMembership.findUnique({
      where: { id: targetIdOrUserId },
      include: { user: { select: { id: true, email: true, isSuperAdmin: true, isDharixManager: true } } },
    });
    if (byMembership?.user && isMasterSuperAdminEmail(byMembership.user.email)) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted. The master platform Super Admin account is permanently protected.',
      });
    }
    if (!actorIsSuperAdmin && byMembership?.user && (byMembership.user.isSuperAdmin || byMembership.user.isDharixManager)) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Platform Super-Admin and Dharix Manager accounts are protected.',
      });
    }
  }

  async findAll(businessId: string) {
    const [memberships, company] = await Promise.all([
      this.prisma.businessMembership.findMany({
        where: {
          businessId,
          isActive: true,
          user: { isSuperAdmin: false, isDharixManager: false },
        },
        include: {
          user: { select: { id: true, email: true, name: true, createdAt: true } },
          role: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      typeof this.prisma.company?.findUnique === 'function'
        ? this.prisma.company.findUnique({
            where: { businessId },
            include: {
              storeUsers: {
                where: {
                  isActive: true,
                  role: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'] },
                  user: { isSuperAdmin: false, isDharixManager: false },
                },
                include: { store: { select: { id: true, name: true, city: true } } },
              },
            },
          })
        : Promise.resolve(null),
    ]);

    const storeUserMap = new Map((company?.storeUsers ?? []).map((su) => [su.userId, su]));

    return memberships.map((m) => {
      const su = storeUserMap.get(m.userId);
      return {
        ...m,
        storeUser: su
          ? {
              id: su.id,
              role: su.role,
              storeId: su.storeId,
              store: su.store,
              hasPin: Boolean(su.pinCode),
            }
          : null,
      };
    });
  }

  async findOne(businessId: string, membershipId: string, actorIsSuperAdmin?: boolean) {
    await this.assertTargetNotPlatformAdmin(membershipId, actorIsSuperAdmin);
    return this.prisma.businessMembership.findFirst({
      where: {
        id: membershipId,
        businessId,
        isActive: true,
        user: { isSuperAdmin: false, isDharixManager: false },
      },
      include: {
        user: { select: { id: true, email: true, name: true, createdAt: true } },
        role: true,
      },
    });
  }

  async inviteUser(businessId: string, data: InviteUserInput, activeStoreId?: string) {
    await this.ensureDefaultRoles(businessId);

    const targetStoreId = data.storeId || activeStoreId;
    const seatUsage = await this.getSeatUsage(businessId, targetStoreId);

    if (seatUsage.isSeatLimitReached) {
      throw new ForbiddenException(
        `Seat limit reached (${seatUsage.activeSeats}/${seatUsage.maxUsersPerStore} users per store on ${seatUsage.planName}). Upgrade your plan to add more staff.`,
      );
    }

    if (data.pinCode && !/^\d{4}$/.test(data.pinCode.trim())) {
      throw new BadRequestException('Manager override PIN must be exactly 4 numeric digits');
    }

    const cleanEmail = data.email.trim().toLowerCase();
    let targetRole = data.roleId
      ? await this.prisma.role.findFirst({ where: { id: data.roleId, businessId } })
      : null;

    if (!targetRole) {
      const desiredLegacyName =
        data.storeRole === 'COMPANY_OWNER'
          ? DEFAULT_SYSTEM_ROLES.OWNER.name
          : data.storeRole === 'STORE_MANAGER'
            ? DEFAULT_SYSTEM_ROLES.STORE_MANAGER.name
            : DEFAULT_SYSTEM_ROLES.CASHIER.name;
      targetRole = await this.prisma.role.findFirst({
        where: { businessId, name: desiredLegacyName },
      });
    }

    if (!targetRole) {
      targetRole = await this.prisma.role.findFirst({ where: { businessId } });
    }

    if (!targetRole) {
      throw new NotFoundException('No valid role found for this business');
    }

    let user = await this.prisma.user.findFirst({
      where: { email: cleanEmail },
    });

    if (!user) {
      const passwordHash = await this.hashService.hash(data.password || 'changeme123!');
      user = await this.prisma.user.create({
        data: {
          email: cleanEmail,
          name: data.name.trim(),
          passwordHash,
          isActive: true,
        },
      });
    }

    const existingMembership = await this.prisma.businessMembership.findFirst({
      where: { userId: user.id, businessId },
    });

    if (existingMembership && existingMembership.isActive) {
      throw new ConflictException('User is already an active member of this business');
    }

    const hashedPin = data.pinCode ? await this.hashService.hash(data.pinCode.trim()) : undefined;
    const resolvedStoreRole = data.storeRole ?? this.mapLegacyRoleToStoreRole(targetRole.name);

    // Sync StoreUser membership for the company/branch
    if (typeof this.prisma.company?.findUnique === 'function' && typeof this.prisma.storeUser?.upsert === 'function') {
      const company = await this.prisma.company.findUnique({
        where: { businessId },
        include: { stores: { where: { isActive: true }, orderBy: { createdAt: 'asc' } } },
      });
      if (company) {
        const assignedStoreId =
          resolvedStoreRole === 'COMPANY_OWNER'
            ? null
            : (targetStoreId ?? company.stores[0]?.id ?? null);

        await this.prisma.storeUser.upsert({
          where: { userId_companyId: { userId: user.id, companyId: company.id } },
          create: {
            userId: user.id,
            companyId: company.id,
            storeId: assignedStoreId,
            role: resolvedStoreRole,
            ...(hashedPin ? { pinCode: hashedPin } : {}),
            isActive: true,
          },
          update: {
            storeId: assignedStoreId,
            role: resolvedStoreRole,
            ...(hashedPin ? { pinCode: hashedPin } : {}),
            isActive: true,
          },
        });
      }
    }

    if (existingMembership && !existingMembership.isActive) {
      return this.prisma.businessMembership.update({
        where: { id: existingMembership.id },
        data: { isActive: true, roleId: targetRole.id },
        include: {
          user: { select: { id: true, email: true, name: true, createdAt: true } },
          role: true,
        },
      });
    }

    return this.prisma.businessMembership.create({
      data: {
        userId: user.id,
        businessId,
        roleId: targetRole.id,
        isActive: true,
      },
      include: {
        user: { select: { id: true, email: true, name: true, createdAt: true } },
        role: true,
      },
    });
  }

  async updateRole(
    businessId: string,
    membershipId: string,
    roleId: string,
    requesterId: string,
    actorIsSuperAdmin?: boolean,
  ) {
    await this.assertTargetNotPlatformAdmin(membershipId, actorIsSuperAdmin);
    const membership = await this.prisma.businessMembership.findFirst({
      where: { id: membershipId, businessId },
    });

    if (!membership) {
      throw new NotFoundException('Membership not found');
    }

    if (membership.userId === requesterId) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Cannot change your own role',
      });
    }

    const role = await this.prisma.role.findFirst({
      where: { id: roleId, businessId },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    if (typeof this.prisma.company?.findUnique === 'function' && typeof this.prisma.storeUser?.updateMany === 'function') {
      const company = await this.prisma.company.findUnique({ where: { businessId } });
      if (company) {
        const mappedStoreRole = this.mapLegacyRoleToStoreRole(role.name);
        await this.prisma.storeUser.updateMany({
          where: { userId: membership.userId, companyId: company.id },
          data: { role: mappedStoreRole },
        });
      }
    }

    return this.prisma.businessMembership.update({
      where: { id: membershipId },
      data: { roleId },
      include: {
        user: { select: { id: true, email: true, name: true, createdAt: true } },
        role: true,
      },
    });
  }

  async updateUser(
    businessId: string,
    targetId: string,
    data: { name?: string; roleId?: string; isActive?: boolean },
    requesterId: string,
    actorIsSuperAdmin?: boolean,
  ) {
    await this.assertTargetNotPlatformAdmin(targetId, actorIsSuperAdmin);
    const membership = await this.prisma.businessMembership.findFirst({
      where: {
        businessId,
        OR: [{ id: targetId }, { userId: targetId }],
      },
      include: { user: { select: { id: true, isSuperAdmin: true, isDharixManager: true } } },
    });
    if (!membership) {
      throw new NotFoundException('User membership not found in this business');
    }
    if (!actorIsSuperAdmin && (membership.user.isSuperAdmin || membership.user.isDharixManager)) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Platform accounts cannot be modified here.',
      });
    }
    if (membership.userId === requesterId && (data.roleId || data.isActive === false)) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Cannot escalate your own role or deactivate your own account',
      });
    }
    if (data.name?.trim()) {
      await this.prisma.user.update({ where: { id: membership.userId }, data: { name: data.name.trim() } });
    }
    if (data.roleId) {
      return this.updateRole(businessId, membership.id, data.roleId, requesterId, actorIsSuperAdmin);
    }
    if (data.isActive === false) {
      return this.deactivate(businessId, membership.id, requesterId, actorIsSuperAdmin);
    }
    return this.findOne(businessId, membership.id, actorIsSuperAdmin);
  }

  async resetUserPassword(
    businessId: string,
    targetId: string,
    newPassword: string,
    actorIsSuperAdmin?: boolean,
  ) {
    await this.assertTargetNotPlatformAdmin(targetId, actorIsSuperAdmin);
    if (!newPassword || newPassword.trim().length < 6) {
      throw new BadRequestException('New password must be at least 6 characters');
    }
    const membership = await this.prisma.businessMembership.findFirst({
      where: { businessId, OR: [{ id: targetId }, { userId: targetId }] },
      include: { user: { select: { id: true, isSuperAdmin: true, isDharixManager: true } } },
    });
    if (!membership) {
      throw new NotFoundException('User membership not found in this business');
    }
    if (!actorIsSuperAdmin && (membership.user.isSuperAdmin || membership.user.isDharixManager)) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Platform accounts cannot be reset here.',
      });
    }
    const passwordHash = await this.hashService.hash(newPassword.trim());
    await this.prisma.user.update({ where: { id: membership.userId }, data: { passwordHash } });
    await this.prisma.refreshToken.deleteMany({ where: { userId: membership.userId } });
    return { success: true };
  }

  async deactivate(
    businessId: string,
    membershipId: string,
    requesterId: string,
    actorIsSuperAdmin?: boolean,
  ) {
    await this.assertTargetNotPlatformAdmin(membershipId, actorIsSuperAdmin);
    const membership = await this.prisma.businessMembership.findFirst({
      where: { businessId, OR: [{ id: membershipId }, { userId: membershipId }] },
    });

    if (!membership) {
      throw new NotFoundException('Membership not found');
    }

    if (membership.userId === requesterId) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Cannot deactivate your own account',
      });
    }

    if (typeof this.prisma.company?.findUnique === 'function' && typeof this.prisma.storeUser?.updateMany === 'function') {
      const company = await this.prisma.company.findUnique({ where: { businessId } });
      if (company) {
        await this.prisma.storeUser.updateMany({
          where: { userId: membership.userId, companyId: company.id },
          data: { isActive: false },
        });
      }
    }

    await this.prisma.refreshToken.deleteMany({ where: { userId: membership.userId } });

    return this.prisma.businessMembership.update({
      where: { id: membership.id },
      data: { isActive: false },
      include: {
        user: { select: { id: true, email: true, name: true, createdAt: true } },
        role: true,
      },
    });
  }
}
