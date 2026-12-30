import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import argon2 from 'argon2';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  PLAN_TIER_CONFIG,
  normalizeCustomFeatureFlags,
  resolveEffectiveCompanySubscription,
  type PlanTierKey,
} from '../../common/constants/plan-tiers';
import { DharixManagerGuard } from '../../common/guards/dharix-manager.guard';
import { SuperAdminGuard } from '../../common/guards/super-admin.guard';
import { isMasterSuperAdminEmail, sendSecurityNotification } from '../../common/security/security.utils';
import { AppPrismaService } from '../../common/services/prisma.service';
import { getClientIp, type ClientIpRequestLike } from '../../common/utils/client-ip.util';
import { hashManagerPin } from '../../common/utils/pin-hash';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { RealtimeEventsService } from '../events/realtime-events.module';

export class CreateDharixManagerDto {
  @IsString() @MinLength(2) name!: string;
  @IsString() @MinLength(4) email!: string;
  @IsString() @MinLength(6) password!: string;
  @IsOptional() @IsArray() @IsString({ each: true }) companyIds?: string[];
}

export class AssignCompanyToManagerDto {
  @IsString() companyId!: string;
}

export class ManagerUpdateStaffIdDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() storeStaffCode?: string;
  @IsOptional() @IsIn(['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON']) role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
  @IsOptional() @IsString() @MinLength(6) newPassword?: string;
  @IsOptional() @Matches(/^\d{4}$/, { message: 'PIN must be exactly 4 digits' }) newPinCode?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ManagerCreateStaffIdDto {
  @IsString() @MinLength(2) name!: string;
  @IsString() @MinLength(3) email!: string;
  @IsString() @MinLength(6) password!: string;
  @IsIn(['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON']) role!: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsString() storeStaffCode?: string;
  @IsOptional() @Matches(/^\d{4}$/, { message: 'PIN must be exactly 4 digits' }) pinCode?: string;
}

export class ManagerCreateBranchDto {
  @IsString() @MinLength(2) name!: string;
  @IsOptional() @IsString() displayName?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() registerNumber?: string;
  @IsOptional() @IsString() themePreset?: string;
}

export class ManagerUpdateBranchDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() displayName?: string;
  @IsOptional() @IsString() tagline?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() registerNumber?: string;
  @IsOptional() @IsString() themePreset?: string;
  @IsOptional() @IsString() primaryColor?: string;
  @IsOptional() @IsString() accentColor?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsObject() receiptConfig?: Record<string, unknown>;
}

export class ManagerUpdateTaxSecurityDto {
  @IsOptional() @IsString() ntn?: string;
  @IsOptional() @IsString() strn?: string;
  @IsOptional() @IsString() fbrPosId?: string;
  @IsOptional() @IsBoolean() isFbrEnabled?: boolean;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) defaultTaxRate?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) maxSalespersonDiscountPercent?: number;
  @IsOptional() @IsBoolean() requireManagerPinForReturns?: boolean;
  @IsOptional() @IsBoolean() blindShiftClose?: boolean;
  @IsOptional() @IsObject() addTaxSlab?: { name: string; rate: number; storeId?: string; isDefault?: boolean };
  @IsOptional() @IsString() deleteTaxSlabId?: string;
  @IsOptional() @IsString() setDefaultTaxSlabId?: string;
}

export class AdminUpdateCompanyPlanDto {
  @IsOptional()
  @IsIn(['TRIAL', 'SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'])
  planTier?: PlanTierKey;

  @IsOptional()
  @IsInt()
  @Min(1)
  extendTrialDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  activateDays?: number;

  @IsOptional()
  @IsString()
  paymentChannel?: string;

  @IsOptional()
  @IsString()
  paymentReference?: string;
}

export class AdminUpdateCompanyLimitsDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  maxStores?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  maxUsersPerStore?: number | null;
}

export class UpsertCustomSubscriptionDto {
  @IsOptional()
  @IsBoolean()
  isCustom?: boolean;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  customPlanName?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  customPricePkr?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  customMaxStores?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  customMaxUsersPerStore?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsObject()
  customFeatureFlags?: Record<string, boolean> | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  customBillingNotes?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  customExpiresAt?: string | null;
}

export class AdminUpdateCompanyStatusDto {
  @IsIn(['ACTIVE', 'TRIALING', 'EXPIRED', 'SUSPENDED'])
  status!: 'ACTIVE' | 'TRIALING' | 'EXPIRED' | 'SUSPENDED';

  @IsOptional()
  @IsString()
  reason?: string;
}

export class AdminUpdatePlanConfigDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  displayName?: string;

  @IsOptional()
  @IsString()
  tagline?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  pricePkr?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  monthlyPricePkr?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  annualPricePkr?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  trialDurationDays?: number;

  @IsOptional()
  maxStores?: number | null;

  @IsOptional()
  maxUsersPerStore?: number | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  featuresList?: string[];

  @IsOptional()
  @IsObject()
  featureFlags?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AdminDeleteCompanyDto {
  @IsString()
  confirmText!: string;
}

export class AdminUpdateStoreStatusDto {
  @IsBoolean()
  isActive!: boolean;
}

export class AdminUpdateDharixManagerDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() @MinLength(6) newPassword?: string;
}

export class AdminUpdatePaymentSettingsDto {
  @IsOptional() @IsString() jazzcashAccountTitle?: string;
  @IsOptional() @IsString() jazzcashNumber?: string;
  @IsOptional() @IsString() easypaisaAccountTitle?: string;
  @IsOptional() @IsString() easypaisaNumber?: string;
  @IsOptional() @IsString() bankName?: string;
  @IsOptional() @IsString() bankAccountTitle?: string;
  @IsOptional() @IsString() bankAccountNumber?: string;
  @IsOptional() @IsString() raastIban?: string;
  @IsOptional() @IsString() billingSupportWhatsApp?: string;
  @IsOptional() @IsString() paymentInstructionsNote?: string;
}

export class CreatePlatformPaymentAccountDto {
  @IsString() @MinLength(2) label!: string;
  @IsIn(['LOCAL_PK', 'INTERNATIONAL', 'CRYPTO']) category!: 'LOCAL_PK' | 'INTERNATIONAL' | 'CRYPTO';
  @IsString() @MinLength(2) accountType!: string;
  @IsString() @MinLength(1) accountTitle!: string;
  @IsString() @MinLength(2) accountNumber!: string;
  @IsOptional() @IsString() ibanOrNetwork?: string;
  @IsOptional() @IsString() bankOrProvider?: string;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsString() instructions?: string;
  @IsOptional() @IsIn(['PAKISTAN_ONLY', 'INTERNATIONAL_ONLY', 'ALL']) audience?:
    | 'PAKISTAN_ONLY'
    | 'INTERNATIONAL_ONLY'
    | 'ALL';
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsNumber() sortOrder?: number;
}

export class UpdatePlatformPaymentAccountDto {
  @IsOptional() @IsString() @MinLength(2) label?: string;
  @IsOptional() @IsIn(['LOCAL_PK', 'INTERNATIONAL', 'CRYPTO']) category?: 'LOCAL_PK' | 'INTERNATIONAL' | 'CRYPTO';
  @IsOptional() @IsString() @MinLength(2) accountType?: string;
  @IsOptional() @IsString() @MinLength(1) accountTitle?: string;
  @IsOptional() @IsString() @MinLength(2) accountNumber?: string;
  @IsOptional() @IsString() ibanOrNetwork?: string;
  @IsOptional() @IsString() bankOrProvider?: string;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsString() instructions?: string;
  @IsOptional() @IsIn(['PAKISTAN_ONLY', 'INTERNATIONAL_ONLY', 'ALL']) audience?:
    | 'PAKISTAN_ONLY'
    | 'INTERNATIONAL_ONLY'
    | 'ALL';
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsNumber() sortOrder?: number;
}

export class AdminRejectPaymentDto {
  @IsString() rejectionReason!: string;
}

@Injectable()
export class SuperAdminService {
  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  private buildDefaultFeatureFlags(tier: PlanTierKey) {
    const isSimple = tier === 'SIMPLE_SHOP';
    const isMulti = tier === 'PRO' || tier === 'ENTERPRISE';
    const isFullPaid = tier === 'BASIC' || tier === 'PRO' || tier === 'ENTERPRISE';
    return {
      simpleRegisterMode: isSimple,
      allowQuickAddAtCheckout: true,
      allowMultiBranch: isMulti,
      allowImeiTracking: !isSimple,
      allowFbrIntegration: isFullPaid,
      allowPurchaseOrders: isFullPaid,
      allowPayroll: isFullPaid,
      allowExcelImport: isFullPaid,
      allowDataExport: isFullPaid || isSimple,
      allowLoyaltyAndCoupons: isMulti,
      allowStockTransfers: isMulti,
      trialDurationDays: 3,
      // Legacy aliases for backward compatibility
      multiBranch: isMulti,
      fbrPos: isFullPaid,
      advancedReports: isFullPaid,
      managerPin: true,
      serialTracking: !isSimple,
    };
  }

  private normalizePlanRow(p: {
    id?: string;
    tier: string;
    name: string;
    displayName?: string | null;
    tagline?: string | null;
    pricePkr: Prisma.Decimal | number;
    monthlyPricePkr?: Prisma.Decimal | number | null;
    annualPricePkr?: Prisma.Decimal | number | null;
    maxStores: number | null;
    maxUsersPerStore: number | null;
    featuresList?: string[];
    featureFlags?: unknown;
    isActive: boolean;
  }) {
    const tier = p.tier as PlanTierKey;
    const defaults = this.buildDefaultFeatureFlags(tier);
    const rawFlags = (p.featureFlags && typeof p.featureFlags === 'object' ? p.featureFlags : {}) as Record<string, unknown>;
    const monthly = Number(p.monthlyPricePkr ?? p.pricePkr ?? 0) || Number(p.pricePkr ?? 0);
    const annual = Number(p.annualPricePkr ?? 0) || (monthly > 0 ? monthly * 10 : 0);
    const trialDurationDays = Math.max(1, Number(rawFlags.trialDurationDays ?? defaults.trialDurationDays) || 3);

    const normalizedFlags: Record<string, boolean> = {
      simpleRegisterMode: Boolean(rawFlags.simpleRegisterMode ?? defaults.simpleRegisterMode),
      allowQuickAddAtCheckout: Boolean(rawFlags.allowQuickAddAtCheckout ?? defaults.allowQuickAddAtCheckout),
      allowMultiBranch: Boolean(rawFlags.allowMultiBranch ?? rawFlags.multiBranch ?? defaults.allowMultiBranch),
      allowImeiTracking: Boolean(rawFlags.allowImeiTracking ?? rawFlags.serialTracking ?? defaults.allowImeiTracking),
      allowFbrIntegration: Boolean(rawFlags.allowFbrIntegration ?? rawFlags.fbrPos ?? defaults.allowFbrIntegration),
      allowPurchaseOrders: Boolean(rawFlags.allowPurchaseOrders ?? defaults.allowPurchaseOrders),
      allowPayroll: Boolean(rawFlags.allowPayroll ?? defaults.allowPayroll),
      allowExcelImport: Boolean(rawFlags.allowExcelImport ?? defaults.allowExcelImport),
      allowDataExport: Boolean(rawFlags.allowDataExport ?? rawFlags.advancedReports ?? defaults.allowDataExport),
      allowLoyaltyAndCoupons: Boolean(rawFlags.allowLoyaltyAndCoupons ?? defaults.allowLoyaltyAndCoupons),
      allowStockTransfers: Boolean(rawFlags.allowStockTransfers ?? rawFlags.multiBranch ?? defaults.allowStockTransfers),
    };

    const fallbackDef = PLAN_TIER_CONFIG[tier] ?? PLAN_TIER_CONFIG.BASIC;

    return {
      id: p.id,
      tier,
      name: p.displayName || p.name,
      displayName: p.displayName || p.name,
      tagline: p.tagline ?? fallbackDef.tagline,
      pricePkr: monthly,
      monthlyPricePkr: monthly,
      annualPricePkr: annual,
      maxStores: p.maxStores,
      maxUsersPerStore: p.maxUsersPerStore,
      trialDurationDays,
      featuresList: p.featuresList?.length ? p.featuresList : fallbackDef.featuresList,
      featureFlags: normalizedFlags,
      isActive: p.isActive,
    };
  }

  async ensurePlanConfigs() {
    if (typeof this.prisma.platformPlanConfig?.findMany !== 'function') {
      return Object.values(PLAN_TIER_CONFIG).map((def) =>
        this.normalizePlanRow({
          tier: def.tier,
          name: def.name,
          displayName: def.displayName,
          tagline: def.tagline,
          pricePkr: def.pricePkr,
          monthlyPricePkr: def.monthlyPricePkr,
          annualPricePkr: def.annualPricePkr,
          maxStores: def.maxStores,
          maxUsersPerStore: def.maxUsersPerStore,
          featuresList: def.featuresList,
          featureFlags: this.buildDefaultFeatureFlags(def.tier),
          isActive: true,
        }),
      );
    }

    const existing = await this.prisma.platformPlanConfig.findMany({
      orderBy: { pricePkr: 'asc' },
    });

    if (existing.length >= 5) {
      return existing.map((p) => this.normalizePlanRow(p));
    }

    const seeded = [];
    for (const def of Object.values(PLAN_TIER_CONFIG)) {
      const row = await this.prisma.platformPlanConfig.upsert({
        where: { tier: def.tier },
        update: {},
        create: {
          tier: def.tier,
          name: def.name,
          displayName: def.displayName,
          tagline: def.tagline,
          pricePkr: new Prisma.Decimal(def.pricePkr),
          monthlyPricePkr: new Prisma.Decimal(def.monthlyPricePkr),
          annualPricePkr: new Prisma.Decimal(def.annualPricePkr),
          maxStores: def.maxStores,
          maxUsersPerStore: def.maxUsersPerStore,
          featuresList: def.featuresList,
          featureFlags: this.buildDefaultFeatureFlags(def.tier) as Prisma.InputJsonValue,
          isActive: true,
        },
      });
      seeded.push(this.normalizePlanRow(row));
    }
    return seeded;
  }

  async getOverview() {
    const [plans, companies] = await Promise.all([
      this.ensurePlanConfigs(),
      this.prisma.company.findMany({
        include: {
          owner: { select: { id: true, name: true, email: true } },
          stores: {
            orderBy: { createdAt: 'asc' },
            include: {
              _count: { select: { products: true, sales: true, storeUsers: true } },
            },
          },
          storeUsers: {
            where: {
              role: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'] },
              user: { isSuperAdmin: false, isDharixManager: false },
            },
            include: {
              user: { select: { id: true, name: true, email: true, isActive: true } },
              store: { select: { id: true, name: true, city: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const planByTier = new Map(plans.map((p) => [p.tier, p]));

    let activePaidSubscriptions = 0;
    let activeTrials = 0;
    let expiredOrSuspended = 0;
    let totalMrrPkr = 0;

    const mappedCompanies = companies.map((c) => {
      const basePlan = planByTier.get(c.planTier as PlanTierKey) ?? null;
      const effective = resolveEffectiveCompanySubscription(c, basePlan);
      const effectiveStatus =
        c.subscriptionStatus === 'SUSPENDED'
          ? 'SUSPENDED'
          : effective.isExpired
            ? 'EXPIRED'
            : c.subscriptionStatus;

      if (effectiveStatus === 'ACTIVE' && (c.isCustom || c.planTier !== 'TRIAL')) {
        activePaidSubscriptions += 1;
        totalMrrPkr += effective.monthlyPricePkr;
      } else if (effectiveStatus === 'TRIALING') {
        activeTrials += 1;
      } else if (effectiveStatus === 'EXPIRED' || effectiveStatus === 'SUSPENDED') {
        expiredOrSuspended += 1;
      }

      const activeStaff = c.storeUsers.filter((su) => su.isActive && su.user?.isActive !== false);

      return {
        id: c.id,
        businessId: c.businessId,
        name: c.name,
        owner: c.owner,
        planTier: c.planTier as PlanTierKey,
        planName: effective.planName,
        subscriptionStatus: effectiveStatus,
        trialEndsAt: c.trialEndsAt,
        subscriptionExpiresAt: c.subscriptionExpiresAt,
        suspendedReason: c.suspendedReason,
        maxStores: effective.maxStores,
        maxUsersPerStore: effective.maxUsersPerStore,
        isCustom: effective.isCustom,
        customPlanName: c.customPlanName ?? null,
        customPricePkr:
          c.customPricePkr !== null && c.customPricePkr !== undefined ? Number(c.customPricePkr) : null,
        customMaxStores: c.customMaxStores ?? null,
        customMaxUsersPerStore: c.customMaxUsersPerStore ?? null,
        customFeatureFlags: effective.featureFlags,
        customBillingNotes: c.customBillingNotes ?? null,
        customExpiresAt: c.customExpiresAt ? c.customExpiresAt.toISOString() : null,
        effectiveMonthlyPricePkr: effective.monthlyPricePkr,
        activeStoresCount: c.stores.filter((s) => s.isActive).length,
        staffSeatsUsed: activeStaff.length,
        createdAt: c.createdAt,
        stores: c.stores.map((s) => ({
          id: s.id,
          name: s.displayName || s.name,
          city: s.city,
          address: s.address,
          phone: s.phone,
          registerNumber: s.registerNumber,
          isActive: s.isActive,
          productsCount: s._count?.products ?? 0,
          salesCount: s._count?.sales ?? 0,
          staffCount: s._count?.storeUsers ?? 0,
        })),
        staff: c.storeUsers.map((su) => ({
          id: su.id,
          userId: su.userId,
          name: su.user?.name ?? 'Staff',
          email: su.user?.email ?? '',
          role: su.role,
          storeId: su.storeId,
          storeName: su.store ? `${su.store.name} (${su.store.city})` : 'All Branches',
          isActive: su.isActive && su.user?.isActive !== false,
        })),
      };
    });

    const pendingPaymentsCount =
      typeof this.prisma.subscriptionPaymentRequest?.count === 'function'
        ? await this.prisma.subscriptionPaymentRequest.count({ where: { status: 'PENDING_VERIFICATION' } })
        : 0;

    return {
      kpis: {
        totalCompanies: companies.length,
        activePaidSubscriptions,
        activeTrials,
        expiredOrSuspended,
        totalMrrPkr,
        pendingPaymentsCount,
      },
      companies: mappedCompanies,
      plans,
    };
  }

  async updateCompanyPlan(companyId: string, data: AdminUpdateCompanyPlanDto) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      throw new NotFoundException('Company not found');
    }

    const plans = await this.ensurePlanConfigs();
    const updateData: Prisma.CompanyUpdateInput = {};

    if (data.planTier) {
      const planCfg = plans.find((p) => p.tier === data.planTier) ?? PLAN_TIER_CONFIG[data.planTier];
      updateData.planTier = data.planTier;
      updateData.maxStores = planCfg.maxStores;
      updateData.maxUsersPerStore = planCfg.maxUsersPerStore;
      if (data.planTier !== 'TRIAL' && !data.extendTrialDays) {
        updateData.subscriptionStatus = 'ACTIVE';
        updateData.suspendedReason = null;
      }
    }

    if (data.extendTrialDays && data.extendTrialDays > 0) {
      const baseTime = Math.max(Date.now(), new Date(company.trialEndsAt).getTime());
      updateData.trialEndsAt = new Date(baseTime + data.extendTrialDays * 24 * 60 * 60 * 1000);
      updateData.subscriptionStatus = 'TRIALING';
      updateData.suspendedReason = null;
    }

    if (data.activateDays && data.activateDays > 0) {
      const baseTime = Math.max(
        Date.now(),
        company.subscriptionExpiresAt ? new Date(company.subscriptionExpiresAt).getTime() : Date.now(),
      );
      updateData.subscriptionExpiresAt = new Date(baseTime + data.activateDays * 24 * 60 * 60 * 1000);
      updateData.subscriptionStatus = 'ACTIVE';
      updateData.suspendedReason = null;
      if ((data.planTier ?? company.planTier) === 'TRIAL') {
        updateData.planTier = 'BASIC';
        const basicCfg = plans.find((p) => p.tier === 'BASIC') ?? PLAN_TIER_CONFIG.BASIC;
        updateData.maxStores = basicCfg.maxStores;
        updateData.maxUsersPerStore = basicCfg.maxUsersPerStore;
      }
    }

    const updated = await this.prisma.company.update({
      where: { id: company.id },
      data: updateData,
    });

    this.realtimeEvents?.emit({
      type: 'SUBSCRIPTION_UPDATED',
      businessId: company.businessId,
      companyId: company.id,
      scopes: ['subscription', 'super-admin', 'auth-me'],
    });

    if (company.businessId && typeof this.prisma.auditLog?.create === 'function') {
      await this.prisma.auditLog.create({
        data: {
          businessId: company.businessId,
          companyId: company.id,
          action: 'SUPER_ADMIN_PLAN_UPDATE',
          entityType: 'company',
          entityId: company.id,
          reason: data.paymentReference
            ? `Manual ${data.paymentChannel || 'Bank/Mobile'} payment (${data.paymentReference})`
            : `Updated plan/trial via Platform Super Admin`,
          metadata: data as unknown as Prisma.InputJsonValue,
        },
      });
    }

    return updated;
  }

  async updateCompanyLimits(companyId: string, data: AdminUpdateCompanyLimitsDto) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      throw new NotFoundException('Company not found');
    }

    const maxStores =
      data.maxStores === null ? null : data.maxStores !== undefined ? Math.max(1, Number(data.maxStores)) : undefined;
    const maxUsersPerStore =
      data.maxUsersPerStore === null
        ? null
        : data.maxUsersPerStore !== undefined
          ? Math.max(1, Number(data.maxUsersPerStore))
          : undefined;

    return this.prisma.company.update({
      where: { id: company.id },
      data: {
        ...(maxStores !== undefined ? { maxStores } : {}),
        ...(maxUsersPerStore !== undefined ? { maxUsersPerStore } : {}),
      },
    });
  }

  private async resolveTenantCompany(tenantId: string) {
    const cleanId = String(tenantId || '').trim();
    if (!cleanId) {
      throw new NotFoundException('Company / tenant not found');
    }
    const company = await this.prisma.company.findFirst({
      where: { OR: [{ id: cleanId }, { businessId: cleanId }] },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        stores: { where: { isActive: true }, select: { id: true, name: true, city: true } },
      },
    });
    if (!company) {
      throw new NotFoundException('Company / tenant not found');
    }
    return company;
  }

  async getTenantSubscription(tenantId: string) {
    const [company, plans] = await Promise.all([
      this.resolveTenantCompany(tenantId),
      this.ensurePlanConfigs(),
    ]);
    const basePlan = plans.find((p) => p.tier === company.planTier) ?? null;
    const effective = resolveEffectiveCompanySubscription(company, basePlan);

    return {
      tenantId: company.id,
      businessId: company.businessId,
      companyName: company.name,
      owner: company.owner,
      basePlan: {
        tier: company.planTier as PlanTierKey,
        name: basePlan?.displayName || PLAN_TIER_CONFIG[company.planTier as PlanTierKey]?.displayName || company.planTier,
        monthlyPricePkr: Number(basePlan?.monthlyPricePkr ?? basePlan?.pricePkr ?? 0),
        maxStores: basePlan?.maxStores ?? null,
        maxUsersPerStore: basePlan?.maxUsersPerStore ?? null,
        featureFlags: normalizeCustomFeatureFlags(basePlan?.featureFlags, company.planTier as PlanTierKey),
      },
      customOverride: {
        isCustom: Boolean(company.isCustom),
        customPlanName: company.customPlanName ?? null,
        customPricePkr:
          company.customPricePkr !== null && company.customPricePkr !== undefined
            ? Number(company.customPricePkr)
            : null,
        customMaxStores: company.customMaxStores ?? null,
        customMaxUsersPerStore: company.customMaxUsersPerStore ?? null,
        customFeatureFlags: normalizeCustomFeatureFlags(
          company.customFeatureFlags,
          company.planTier as PlanTierKey,
          normalizeCustomFeatureFlags(basePlan?.featureFlags, company.planTier as PlanTierKey),
        ),
        customBillingNotes: company.customBillingNotes ?? null,
        customExpiresAt: company.customExpiresAt ? company.customExpiresAt.toISOString() : null,
      },
      effective: {
        ...effective,
        expiresAt: effective.expiresAt ? effective.expiresAt.toISOString() : null,
      },
      subscriptionStatus: company.subscriptionStatus,
      activeStoresCount: company.stores.length,
    };
  }

  async upsertTenantCustomSubscription(
    tenantId: string,
    data: UpsertCustomSubscriptionDto,
    actorUserId?: string,
    meta?: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const [company, plans] = await Promise.all([
      this.resolveTenantCompany(tenantId),
      this.ensurePlanConfigs(),
    ]);

    const enableCustom = data.isCustom ?? true;
    if (!enableCustom) {
      return this.deleteTenantCustomSubscription(tenantId, actorUserId, meta);
    }

    const basePlan = plans.find((p) => p.tier === company.planTier) ?? null;
    const baseFlags = normalizeCustomFeatureFlags(basePlan?.featureFlags, company.planTier as PlanTierKey);

    const parsedPlanName =
      data.customPlanName !== undefined
        ? data.customPlanName?.trim() || null
        : company.customPlanName ?? `Custom ${company.name}`;

    const parsedPrice =
      data.customPricePkr !== undefined
        ? data.customPricePkr === null
          ? null
          : Number(data.customPricePkr)
        : company.customPricePkr !== null && company.customPricePkr !== undefined
          ? Number(company.customPricePkr)
          : Number(basePlan?.monthlyPricePkr ?? basePlan?.pricePkr ?? 0);

    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      throw new BadRequestException('Custom monthly price (PKR) must be a valid non-negative number.');
    }

    const parsedMaxStores =
      data.customMaxStores !== undefined
        ? data.customMaxStores === null
          ? null
          : Math.max(1, Math.floor(Number(data.customMaxStores)))
        : company.customMaxStores ?? null;

    const parsedMaxUsersPerStore =
      data.customMaxUsersPerStore !== undefined
        ? data.customMaxUsersPerStore === null
          ? null
          : Math.max(1, Math.floor(Number(data.customMaxUsersPerStore)))
        : company.customMaxUsersPerStore ?? null;

    let parsedExpiresAt: Date | null = company.customExpiresAt ?? null;
    if (data.customExpiresAt !== undefined) {
      if (!data.customExpiresAt || !String(data.customExpiresAt).trim()) {
        parsedExpiresAt = null;
      } else {
        const dt = new Date(data.customExpiresAt);
        if (Number.isNaN(dt.getTime())) {
          throw new BadRequestException('Invalid customExpiresAt date format. Use ISO date (YYYY-MM-DD or ISO-8601).');
        }
        parsedExpiresAt = dt;
      }
    }

    const normalizedFlags = normalizeCustomFeatureFlags(
      data.customFeatureFlags !== undefined ? data.customFeatureFlags : company.customFeatureFlags,
      company.planTier as PlanTierKey,
      baseFlags,
    );

    const parsedNotes =
      data.customBillingNotes !== undefined
        ? data.customBillingNotes?.trim() || null
        : company.customBillingNotes ?? null;

    const shouldActivate =
      (company.subscriptionStatus === 'TRIALING' || company.subscriptionStatus === 'EXPIRED') &&
      (!parsedExpiresAt || parsedExpiresAt.getTime() > Date.now());

    await this.prisma.company.update({
      where: { id: company.id },
      data: {
        isCustom: true,
        customPlanName: parsedPlanName,
        customPricePkr: parsedPrice !== null ? new Prisma.Decimal(parsedPrice) : null,
        customMaxStores: parsedMaxStores,
        customMaxUsersPerStore: parsedMaxUsersPerStore,
        customFeatureFlags: normalizedFlags as unknown as Prisma.InputJsonValue,
        customBillingNotes: parsedNotes,
        customExpiresAt: parsedExpiresAt,
        maxStores: parsedMaxStores,
        maxUsersPerStore: parsedMaxUsersPerStore,
        ...(parsedExpiresAt ? { subscriptionExpiresAt: parsedExpiresAt, currentPeriodEndsAt: parsedExpiresAt } : {}),
        ...(shouldActivate ? { subscriptionStatus: 'ACTIVE', suspendedReason: null } : {}),
      },
    });

    if (company.businessId && typeof this.prisma.auditLog?.create === 'function') {
      await this.prisma.auditLog.create({
        data: {
          businessId: company.businessId,
          companyId: company.id,
          actorUserId: actorUserId ?? null,
          action: 'CUSTOM_SUBSCRIPTION_SAVED',
          entityType: 'company_subscription',
          entityId: company.id,
          reason: `Custom subscription saved: ${parsedPlanName || 'Custom Deal'} (Rs. ${(parsedPrice ?? 0).toLocaleString()}/mo)`,
          ipAddress: meta?.ipAddress ?? null,
          userAgent: meta?.userAgent ?? null,
          metadata: {
            isCustom: true,
            customPlanName: parsedPlanName,
            customPricePkr: parsedPrice,
            customMaxStores: parsedMaxStores,
            customMaxUsersPerStore: parsedMaxUsersPerStore,
            customFeatureFlags: normalizedFlags,
            customBillingNotes: parsedNotes,
            customExpiresAt: parsedExpiresAt ? parsedExpiresAt.toISOString() : null,
          } as unknown as Prisma.InputJsonValue,
        },
      });
    }

    this.realtimeEvents?.emit({
      type: 'SUBSCRIPTION_UPDATED',
      businessId: company.businessId,
      companyId: company.id,
      scopes: ['super-admin', 'subscription', 'auth-me', 'audit'],
    });

    return this.getTenantSubscription(company.id);
  }

  async deleteTenantCustomSubscription(
    tenantId: string,
    actorUserId?: string,
    meta?: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const [company, plans] = await Promise.all([
      this.resolveTenantCompany(tenantId),
      this.ensurePlanConfigs(),
    ]);

    const basePlan =
      plans.find((p) => p.tier === company.planTier) ??
      PLAN_TIER_CONFIG[company.planTier as PlanTierKey] ??
      PLAN_TIER_CONFIG.BASIC;

    await this.prisma.company.update({
      where: { id: company.id },
      data: {
        isCustom: false,
        customPlanName: null,
        customPricePkr: null,
        customMaxStores: null,
        customMaxUsersPerStore: null,
        customFeatureFlags: Prisma.DbNull,
        customBillingNotes: null,
        customExpiresAt: null,
        maxStores: basePlan.maxStores,
        maxUsersPerStore: basePlan.maxUsersPerStore,
      },
    });

    if (company.businessId && typeof this.prisma.auditLog?.create === 'function') {
      await this.prisma.auditLog.create({
        data: {
          businessId: company.businessId,
          companyId: company.id,
          actorUserId: actorUserId ?? null,
          action: 'CUSTOM_SUBSCRIPTION_REVERTED',
          entityType: 'company_subscription',
          entityId: company.id,
          reason: `Reverted "${company.name}" to standard ${company.planTier} plan`,
          ipAddress: meta?.ipAddress ?? null,
          userAgent: meta?.userAgent ?? null,
          metadata: {
            restoredTier: company.planTier,
            restoredMaxStores: basePlan.maxStores,
            restoredMaxUsersPerStore: basePlan.maxUsersPerStore,
          } as unknown as Prisma.InputJsonValue,
        },
      });
    }

    this.realtimeEvents?.emit({
      type: 'SUBSCRIPTION_UPDATED',
      businessId: company.businessId,
      companyId: company.id,
      scopes: ['super-admin', 'subscription', 'auth-me', 'audit'],
    });

    return this.getTenantSubscription(company.id);
  }

  async updateCompanyStatus(companyId: string, data: AdminUpdateCompanyStatusDto) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: { storeUsers: { select: { userId: true } } },
    });
    if (!company) {
      throw new NotFoundException('Company not found');
    }

    const updated = await this.prisma.company.update({
      where: { id: company.id },
      data: {
        subscriptionStatus: data.status,
        suspendedReason: data.status === 'SUSPENDED' ? data.reason?.trim() || 'Suspended by Platform Super Admin' : null,
      },
    });

    // Immediately invalidate refresh tokens of non-SuperAdmin company staff on suspension
    if (data.status === 'SUSPENDED') {
      const userIds = Array.from(new Set(company.storeUsers.map((su) => su.userId)));
      if (userIds.length > 0) {
        const nonAdminUsers = await this.prisma.user.findMany({
          where: { id: { in: userIds }, isSuperAdmin: false },
          select: { id: true },
        });
        if (nonAdminUsers.length > 0) {
          await this.prisma.refreshToken.deleteMany({
            where: { userId: { in: nonAdminUsers.map((u) => u.id) } },
          });
        }
      }
    }

    this.realtimeEvents?.emit({
      type: data.status === 'SUSPENDED' ? 'SESSION_REVOKED' : 'SUBSCRIPTION_UPDATED',
      businessId: company.businessId,
      companyId: company.id,
      scopes: ['subscription', 'super-admin', 'auth-me'],
    });

    return updated;
  }

  async deleteCompany(companyId: string, confirmText: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        storeUsers: { select: { userId: true } },
        business: { select: { id: true, name: true } },
      },
    });
    if (!company) {
      throw new NotFoundException('Company not found');
    }

    const cleanConfirm = String(confirmText || '').trim();
    if (
      cleanConfirm.toUpperCase() !== 'DELETE' &&
      cleanConfirm.toLowerCase() !== company.name.trim().toLowerCase()
    ) {
      throw new BadRequestException(
        `Confirmation mismatch. Type "${company.name}" or "DELETE" to permanently delete this company.`,
      );
    }

    const businessId = company.businessId;
    const companyUserIds = Array.from(new Set(company.storeUsers.map((su) => su.userId)));

    await this.prisma.$transaction(async (tx) => {
      // Revoke refresh tokens for non-SuperAdmin users linked to this company
      if (companyUserIds.length > 0) {
        const nonAdmins = await tx.user.findMany({
          where: { id: { in: companyUserIds }, isSuperAdmin: false },
          select: { id: true },
        });
        if (nonAdmins.length > 0) {
          await tx.refreshToken.deleteMany({
            where: { userId: { in: nonAdmins.map((u) => u.id) } },
          });
        }
      }

      if (businessId) {
        // Delete child operational tables that reference Business without ON DELETE CASCADE
        await tx.saleReturnItem.deleteMany({ where: { saleReturn: { businessId } } });
        await tx.saleReturn.deleteMany({ where: { businessId } });
        await tx.payment.deleteMany({ where: { sale: { businessId } } });
        await tx.saleItem.deleteMany({ where: { sale: { businessId } } });
        await tx.productSerial.deleteMany({ where: { businessId } });
        await tx.productVariant.deleteMany({ where: { businessId } });
        await tx.sale.deleteMany({ where: { businessId } });
        await tx.inventoryMovement.deleteMany({ where: { inventory: { businessId } } });
        await tx.inventoryItem.deleteMany({ where: { businessId } });
        await tx.stockTransferItem.deleteMany({ where: { stockTransfer: { businessId } } });
        await tx.stockTransfer.deleteMany({ where: { businessId } });
        await tx.gRNItem.deleteMany({ where: { grn: { businessId } } });
        await tx.goodsReceivedNote.deleteMany({ where: { businessId } });
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrder: { businessId } } });
        await tx.purchaseOrder.deleteMany({ where: { businessId } });
        await tx.supplierLedgerEntry.deleteMany({ where: { businessId } });
        await tx.supplier.deleteMany({ where: { businessId } });
        await tx.customerLedgerEntry.deleteMany({ where: { businessId } });
        await tx.customer.deleteMany({ where: { businessId } });
        await tx.expense.deleteMany({ where: { businessId } });
        await tx.expenseCategory.deleteMany({ where: { businessId } });
        await tx.employeeShift.deleteMany({ where: { businessId } });
        await tx.cashDrawerSession.deleteMany({ where: { businessId } });
        await tx.registerShift.deleteMany({ where: { businessId } });
        await tx.product.deleteMany({ where: { businessId } });
        await tx.category.deleteMany({ where: { businessId } });
        await tx.subscription.deleteMany({ where: { businessId } });
        await tx.businessMembership.deleteMany({ where: { businessId } });
        await tx.role.deleteMany({ where: { businessId } });
      }

      await tx.company.delete({ where: { id: company.id } });
      if (businessId) {
        await tx.business.delete({ where: { id: businessId } }).catch(() => {});
      }
    });

    return { deleted: true, id: company.id, name: company.name };
  }

  async updateStoreStatus(storeId: string, isActive: boolean) {
    const store = await this.prisma.store.findUnique({ where: { id: storeId } });
    if (!store) throw new NotFoundException('Store branch not found');

    const updated = await this.prisma.store.update({
      where: { id: store.id },
      data: { isActive },
    });
    return { id: updated.id, name: updated.displayName || updated.name, isActive: updated.isActive };
  }

  async deleteStore(storeId: string) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      include: { company: { include: { stores: { select: { id: true } } } } },
    });
    if (!store) throw new NotFoundException('Store branch not found');
    if (store.company.stores.length <= 1) {
      throw new BadRequestException(
        'Cannot remove the only branch of a company. Suspend or delete the company instead.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.sale.updateMany({ where: { storeId: store.id }, data: { storeId: null } });
      await tx.saleReturn.updateMany({ where: { storeId: store.id }, data: { storeId: null } });
      await tx.product.updateMany({ where: { storeId: store.id }, data: { storeId: null } });
      await tx.inventoryItem.updateMany({ where: { storeId: store.id }, data: { storeId: null } });
      await tx.customer.updateMany({ where: { storeId: store.id }, data: { storeId: null } });
      await tx.expense.updateMany({ where: { storeId: store.id }, data: { storeId: null } });
      await tx.registerShift.updateMany({ where: { storeId: store.id }, data: { storeId: null } });
      await tx.storeUser.updateMany({ where: { storeId: store.id }, data: { storeId: null } });
      await tx.store.delete({ where: { id: store.id } });
    });

    return { deleted: true, id: store.id, name: store.displayName || store.name };
  }

  async updatePlanConfig(tier: string, data: AdminUpdatePlanConfigDto) {
    const upperTier = tier.toUpperCase() as PlanTierKey;
    if (!['TRIAL', 'SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'].includes(upperTier)) {
      throw new BadRequestException('Invalid plan tier');
    }

    await this.ensurePlanConfigs();
    const existing = await this.prisma.platformPlanConfig.findUnique({ where: { tier: upperTier } });
    const existingFlags = (existing?.featureFlags && typeof existing.featureFlags === 'object'
      ? existing.featureFlags
      : {}) as Record<string, unknown>;

    const maxStores =
      data.maxStores === null ? null : data.maxStores !== undefined ? Math.max(1, Number(data.maxStores)) : undefined;
    const maxUsersPerStore =
      data.maxUsersPerStore === null
        ? null
        : data.maxUsersPerStore !== undefined
          ? Math.max(1, Number(data.maxUsersPerStore))
          : undefined;

    const effectiveMonthly = data.monthlyPricePkr ?? data.pricePkr;
    const effectiveDisplayName = (data.displayName ?? data.name)?.trim();

    const mergedFlags: Record<string, unknown> = {
      ...existingFlags,
      ...(data.featureFlags ?? {}),
      ...(data.trialDurationDays !== undefined ? { trialDurationDays: Math.max(1, Number(data.trialDurationDays)) } : {}),
    };
    // Keep legacy aliases synced
    if (mergedFlags.allowMultiBranch !== undefined) mergedFlags.multiBranch = Boolean(mergedFlags.allowMultiBranch);
    if (mergedFlags.allowFbrIntegration !== undefined) mergedFlags.fbrPos = Boolean(mergedFlags.allowFbrIntegration);
    if (mergedFlags.allowDataExport !== undefined) mergedFlags.advancedReports = Boolean(mergedFlags.allowDataExport);
    if (mergedFlags.allowImeiTracking !== undefined) mergedFlags.serialTracking = Boolean(mergedFlags.allowImeiTracking);

    // Rebuild concise human-readable featuresList from limits + active toggles unless explicitly provided
    let nextFeaturesList = data.featuresList;
    if (!nextFeaturesList && (data.featureFlags !== undefined || maxStores !== undefined || maxUsersPerStore !== undefined || data.trialDurationDays !== undefined)) {
      const nextStores = maxStores !== undefined ? maxStores : existing?.maxStores ?? 1;
      const nextUsers = maxUsersPerStore !== undefined ? maxUsersPerStore : existing?.maxUsersPerStore ?? 2;
      const built: string[] = [
        nextStores === null ? 'Unlimited City Branches' : `Up to ${nextStores} Store Branch${nextStores === 1 ? '' : 'es'}`,
        nextUsers === null ? 'Unlimited Staff Seats / Store' : `Up to ${nextUsers} Staff Seats per Store`,
      ];
      if (upperTier === 'TRIAL') {
        built.unshift(`${Number(mergedFlags.trialDurationDays || 3)}-Day Free Trial Access`);
      }
      if (mergedFlags.allowImeiTracking) built.push('IMEI / Serial Number Tracking');
      if (mergedFlags.allowFbrIntegration) built.push('FBR POS Fiscalization & GST Rules');
      if (mergedFlags.allowExcelImport) built.push('Bulk Excel (.xlsx) Catalog Import');
      if (mergedFlags.allowDataExport) built.push('P&L Reports & JSON/CSV/Excel Exports');
      if (mergedFlags.allowMultiBranch) built.push('Multi-Branch Consolidated Switching');
      if (mergedFlags.allowStockTransfers) built.push('Inter-Branch Stock Transfers');
      if (mergedFlags.allowLoyaltyAndCoupons) built.push('Loyalty Points, Coupons & Gift Cards');
      nextFeaturesList = built;
    }

    const updated = await this.prisma.platformPlanConfig.update({
      where: { tier: upperTier },
      data: {
        ...(effectiveDisplayName ? { name: effectiveDisplayName, displayName: effectiveDisplayName } : {}),
        ...(data.tagline !== undefined ? { tagline: data.tagline.trim() } : {}),
        ...(effectiveMonthly !== undefined
          ? { pricePkr: new Prisma.Decimal(effectiveMonthly), monthlyPricePkr: new Prisma.Decimal(effectiveMonthly) }
          : {}),
        ...(data.annualPricePkr !== undefined ? { annualPricePkr: new Prisma.Decimal(data.annualPricePkr) } : {}),
        ...(maxStores !== undefined ? { maxStores } : {}),
        ...(maxUsersPerStore !== undefined ? { maxUsersPerStore } : {}),
        ...(nextFeaturesList ? { featuresList: nextFeaturesList } : {}),
        featureFlags: mergedFlags as Prisma.InputJsonValue,
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });

    return this.normalizePlanRow(updated);
  }

  // ── Platform Receiving Payment Settings & Subscription Payment Verification Queue ──

  async getPaymentSettings() {
    const existing = await this.prisma.platformPaymentSettings.findUnique({ where: { id: 1 } });
    if (existing) return existing;
    return this.prisma.platformPaymentSettings.create({ data: { id: 1 } });
  }

  async updatePaymentSettings(data: AdminUpdatePaymentSettingsDto) {
    await this.getPaymentSettings();
    const updated = await this.prisma.platformPaymentSettings.update({
      where: { id: 1 },
      data: {
        ...(data.jazzcashAccountTitle !== undefined ? { jazzcashAccountTitle: data.jazzcashAccountTitle.trim() } : {}),
        ...(data.jazzcashNumber !== undefined ? { jazzcashNumber: data.jazzcashNumber.trim() } : {}),
        ...(data.easypaisaAccountTitle !== undefined ? { easypaisaAccountTitle: data.easypaisaAccountTitle.trim() } : {}),
        ...(data.easypaisaNumber !== undefined ? { easypaisaNumber: data.easypaisaNumber.trim() } : {}),
        ...(data.bankName !== undefined ? { bankName: data.bankName.trim() } : {}),
        ...(data.bankAccountTitle !== undefined ? { bankAccountTitle: data.bankAccountTitle.trim() } : {}),
        ...(data.bankAccountNumber !== undefined ? { bankAccountNumber: data.bankAccountNumber.trim() } : {}),
        ...(data.raastIban !== undefined ? { raastIban: data.raastIban.trim() } : {}),
        ...(data.billingSupportWhatsApp !== undefined ? { billingSupportWhatsApp: data.billingSupportWhatsApp.trim() } : {}),
        ...(data.paymentInstructionsNote !== undefined ? { paymentInstructionsNote: data.paymentInstructionsNote.trim() } : {}),
      },
    });
    this.realtimeEvents?.emit({
      type: 'payment-settings:updated',
      scopes: ['super-admin', 'subscription'],
    });
    return updated;
  }

  private async writePaymentAccountAudit(params: {
    actorUserId?: string;
    action: string;
    entityId: string;
    reason: string;
    ipAddress?: string | null;
    userAgent?: string | null;
  }) {
    try {
      const firstBiz = await this.prisma.business.findFirst({ select: { id: true } });
      if (!firstBiz) return;
      await this.prisma.auditLog.create({
        data: {
          businessId: firstBiz.id,
          actorUserId: params.actorUserId ?? null,
          actorRole: 'SUPER_ADMIN',
          action: params.action,
          entityType: 'PlatformPaymentAccount',
          entityId: params.entityId,
          reason: params.reason,
          ipAddress: params.ipAddress ?? null,
          userAgent: params.userAgent?.slice(0, 300) ?? null,
        },
      });
      this.realtimeEvents?.emit({
        type: 'audit:created',
        businessId: firstBiz.id,
        scopes: ['audit', 'super-admin', 'subscription'],
      });
    } catch {
      // Never break payment account mutations on audit failure
    }
  }

  async ensureDefaultPaymentAccounts() {
    const count = await this.prisma.platformPaymentAccount.count();
    if (count > 0) return;
    const legacy = await this.getPaymentSettings();
    await this.prisma.platformPaymentAccount.createMany({
      data: [
        {
          label: 'JazzCash Account',
          category: 'LOCAL_PK',
          accountType: 'Mobile Wallet',
          accountTitle: legacy.jazzcashAccountTitle || 'Dharix Technologies Pvt Ltd',
          accountNumber: legacy.jazzcashNumber || '0301-8854210',
          ibanOrNetwork: 'JazzCash Mobile Wallet',
          bankOrProvider: 'JazzCash',
          currency: 'PKR',
          instructions: 'Send exact PKR amount via JazzCash app and enter your 11/12-digit TID below.',
          audience: 'PAKISTAN_ONLY',
          isActive: true,
          sortOrder: 1,
        },
        {
          label: 'EasyPaisa Account',
          category: 'LOCAL_PK',
          accountType: 'Mobile Wallet',
          accountTitle: legacy.easypaisaAccountTitle || 'Dharix Technologies Pvt Ltd',
          accountNumber: legacy.easypaisaNumber || '0345-8854210',
          ibanOrNetwork: 'EasyPaisa Mobile Wallet',
          bankOrProvider: 'EasyPaisa',
          currency: 'PKR',
          instructions: 'Send exact PKR amount via EasyPaisa app and upload the confirmation screenshot.',
          audience: 'PAKISTAN_ONLY',
          isActive: true,
          sortOrder: 2,
        },
        {
          label: `${legacy.bankName || 'Meezan Bank'} (PKR)`,
          category: 'LOCAL_PK',
          accountType: 'Bank Transfer',
          accountTitle: legacy.bankAccountTitle || 'Dharix Technologies (Pvt) Ltd',
          accountNumber: legacy.bankAccountNumber || '02010104512345',
          ibanOrNetwork: legacy.raastIban || 'PK44MEZN0002010104512345',
          bankOrProvider: legacy.bankName || 'Meezan Bank Limited',
          currency: 'PKR',
          instructions: 'Instant Raast IBAN or inter-bank IBFT transfer supported 24/7.',
          audience: 'ALL',
          isActive: true,
          sortOrder: 3,
        },
      ],
    });
  }

  async listPaymentAccounts() {
    await this.ensureDefaultPaymentAccounts();
    return this.prisma.platformPaymentAccount.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async createPaymentAccount(
    data: CreatePlatformPaymentAccountDto,
    actorUserId?: string,
    meta?: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const maxSort = await this.prisma.platformPaymentAccount.aggregate({ _max: { sortOrder: true } });
    const created = await this.prisma.platformPaymentAccount.create({
      data: {
        label: data.label.trim(),
        category: data.category,
        accountType: data.accountType.trim(),
        accountTitle: data.accountTitle.trim(),
        accountNumber: data.accountNumber.trim(),
        ibanOrNetwork: data.ibanOrNetwork?.trim() || null,
        bankOrProvider: data.bankOrProvider?.trim() || null,
        currency: (data.currency || (data.category === 'CRYPTO' ? 'USDT' : data.category === 'INTERNATIONAL' ? 'USD' : 'PKR')).trim().toUpperCase(),
        instructions: data.instructions?.trim() || null,
        audience: data.audience || 'ALL',
        isActive: data.isActive ?? true,
        sortOrder: data.sortOrder ?? (maxSort._max.sortOrder ?? 0) + 1,
      },
    });
    await this.writePaymentAccountAudit({
      actorUserId,
      action: 'PAYMENT_ACCOUNT_CREATED',
      entityId: created.id,
      reason: `Added platform receiving account "${created.label}" (${created.category} · ${created.currency}, ${created.isActive ? 'Visible' : 'Hidden'})`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });
    return created;
  }

  async updatePaymentAccount(
    id: string,
    data: UpdatePlatformPaymentAccountDto,
    actorUserId?: string,
    meta?: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const existing = await this.prisma.platformPaymentAccount.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Platform payment account not found');

    const updated = await this.prisma.platformPaymentAccount.update({
      where: { id },
      data: {
        ...(data.label !== undefined ? { label: data.label.trim() } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.accountType !== undefined ? { accountType: data.accountType.trim() } : {}),
        ...(data.accountTitle !== undefined ? { accountTitle: data.accountTitle.trim() } : {}),
        ...(data.accountNumber !== undefined ? { accountNumber: data.accountNumber.trim() } : {}),
        ...(data.ibanOrNetwork !== undefined ? { ibanOrNetwork: data.ibanOrNetwork.trim() || null } : {}),
        ...(data.bankOrProvider !== undefined ? { bankOrProvider: data.bankOrProvider.trim() || null } : {}),
        ...(data.currency !== undefined ? { currency: data.currency.trim().toUpperCase() } : {}),
        ...(data.instructions !== undefined ? { instructions: data.instructions.trim() || null } : {}),
        ...(data.audience !== undefined ? { audience: data.audience } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    });

    const isToggleOnly =
      data.isActive !== undefined &&
      Object.keys(data).filter((k) => data[k as keyof UpdatePlatformPaymentAccountDto] !== undefined).length === 1;

    await this.writePaymentAccountAudit({
      actorUserId,
      action: isToggleOnly ? 'PAYMENT_ACCOUNT_TOGGLED' : 'PAYMENT_ACCOUNT_UPDATED',
      entityId: updated.id,
      reason: isToggleOnly
        ? `Set receiving account "${updated.label}" visibility to ${updated.isActive ? 'Visible' : 'Hidden'}`
        : `Updated receiving account "${updated.label}" (${updated.category} · ${updated.currency}, ${updated.isActive ? 'Visible' : 'Hidden'})`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });
    return updated;
  }

  async deletePaymentAccount(
    id: string,
    actorUserId?: string,
    meta?: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const existing = await this.prisma.platformPaymentAccount.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Platform payment account not found');
    await this.prisma.platformPaymentAccount.delete({ where: { id } });
    await this.writePaymentAccountAudit({
      actorUserId,
      action: 'PAYMENT_ACCOUNT_DELETED',
      entityId: existing.id,
      reason: `Deleted platform receiving account "${existing.label}" (${existing.category} · ${existing.currency})`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });
    return { deleted: true, id: existing.id, label: existing.label };
  }

  async listPaymentRequests() {
    const all = await this.prisma.subscriptionPaymentRequest.findMany({
      include: {
        company: {
          select: {
            id: true,
            name: true,
            planTier: true,
            subscriptionStatus: true,
            gracePeriodActive: true,
            business: { select: { phone: true } },
            owner: { select: { id: true, name: true, email: true } },
          },
        },
        submittedBy: { select: { id: true, name: true, email: true } },
        reviewedByAdmin: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // Detect duplicate TIDs across submissions to warn Super Admin immediately
    const tidCounts = new Map<string, string[]>();
    for (const r of all) {
      const key = r.transactionId.trim().toLowerCase();
      const list = tidCounts.get(key) ?? [];
      list.push(r.invoiceNumber);
      tidCounts.set(key, list);
    }

    const mapped = all.map((r) => {
      const key = r.transactionId.trim().toLowerCase();
      const matchingInvoices = (tidCounts.get(key) ?? []).filter((inv) => inv !== r.invoiceNumber);
      return {
        id: r.id,
        invoiceNumber: r.invoiceNumber,
        companyId: r.companyId,
        companyName: r.company.name,
        companyCurrentTier: r.company.planTier,
        companyStatus: r.company.subscriptionStatus,
        companyPhone: r.company.business?.phone ?? null,
        ownerName: r.company.owner?.name ?? r.submittedBy.name,
        ownerEmail: r.company.owner?.email ?? r.submittedBy.email,
        targetPlanTier: r.targetPlanTier,
        billingCycle: r.billingCycle,
        amountPkr: Number(r.amountPkr),
        paymentMethod: r.paymentMethod,
        senderAccountName: r.senderAccountName,
        senderPhoneOrAccount: r.senderPhoneOrAccount,
        transactionId: r.transactionId,
        receiptImageUrl: r.receiptImageUrl,
        receiptMimeType: r.receiptMimeType,
        receiptFileName: r.receiptFileName,
        notes: r.notes,
        status: r.status,
        rejectionReason: r.rejectionReason,
        reviewedByName: r.reviewedByAdmin?.name ?? null,
        reviewedAt: r.reviewedAt,
        periodStartsAt: r.periodStartsAt,
        periodEndsAt: r.periodEndsAt,
        createdAt: r.createdAt,
        duplicateTidWarning: matchingInvoices.length > 0,
        duplicateTidInvoices: matchingInvoices,
      };
    });

    // Pending verifications always at top, then newest history
    mapped.sort((a, b) => {
      if (a.status === 'PENDING_VERIFICATION' && b.status !== 'PENDING_VERIFICATION') return -1;
      if (a.status !== 'PENDING_VERIFICATION' && b.status === 'PENDING_VERIFICATION') return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return {
      pendingCount: mapped.filter((r) => r.status === 'PENDING_VERIFICATION').length,
      requests: mapped,
    };
  }

  async approvePaymentRequest(requestId: string, adminUserId: string) {
    return this.prisma.$transaction(async (tx) => {
      const req = await tx.subscriptionPaymentRequest.findUnique({
        where: { id: requestId },
        include: { company: true },
      });
      if (!req) throw new NotFoundException('Subscription payment request not found');
      if (req.status !== 'PENDING_VERIFICATION') {
        throw new BadRequestException(`Payment request is already ${req.status}`);
      }

      // Guard against duplicate TID reuse on another approved payment
      const dupApproved = await tx.subscriptionPaymentRequest.findFirst({
        where: {
          id: { not: req.id },
          transactionId: { equals: req.transactionId.trim(), mode: 'insensitive' },
          status: 'APPROVED',
        },
        select: { invoiceNumber: true },
      });
      if (dupApproved) {
        throw new ConflictException(
          `Cannot approve: Transaction ID "${req.transactionId}" was already approved on invoice ${dupApproved.invoiceNumber}.`,
        );
      }

      const planCfg =
        typeof tx.platformPlanConfig?.findUnique === 'function'
          ? await tx.platformPlanConfig.findUnique({ where: { tier: req.targetPlanTier } })
          : null;
      const fallbackCfg = PLAN_TIER_CONFIG[req.targetPlanTier as PlanTierKey] ?? PLAN_TIER_CONFIG.BASIC;

      const periodStartsAt = new Date();
      const durationDays = req.billingCycle === 'ANNUAL' ? 365 : 30;
      const periodEndsAt = new Date(periodStartsAt.getTime() + durationDays * 24 * 60 * 60 * 1000);

      const approved = await tx.subscriptionPaymentRequest.update({
        where: { id: req.id },
        data: {
          status: 'APPROVED',
          reviewedByAdminId: adminUserId,
          reviewedAt: periodStartsAt,
          periodStartsAt,
          periodEndsAt,
          rejectionReason: null,
        },
      });

      await tx.company.update({
        where: { id: req.companyId },
        data: {
          planTier: req.targetPlanTier,
          subscriptionStatus: 'ACTIVE',
          currentPeriodEndsAt: periodEndsAt,
          subscriptionExpiresAt: periodEndsAt,
          gracePeriodActive: false,
          gracePeriodEndsAt: null,
          gracePeriodUsedCount: 0,
          suspendedReason: null,
          maxStores: planCfg ? planCfg.maxStores : fallbackCfg.maxStores,
          maxUsersPerStore: planCfg ? planCfg.maxUsersPerStore : fallbackCfg.maxUsersPerStore,
        },
      });

      if (req.company.businessId && typeof tx.auditLog?.create === 'function') {
        await tx.auditLog.create({
          data: {
            businessId: req.company.businessId,
            companyId: req.companyId,
            actorUserId: adminUserId,
            approvedByUserId: adminUserId,
            action: 'SUBSCRIPTION_PAYMENT_APPROVED',
            entityType: 'subscription_payment_request',
            entityId: req.id,
            reason: `Approved ${req.invoiceNumber} (${req.targetPlanTier} ${req.billingCycle}, Rs. ${Number(req.amountPkr)}, TID: ${req.transactionId})`,
          },
        });
      }

      this.realtimeEvents?.emit({
        type: 'SUBSCRIPTION_APPROVED',
        businessId: req.company.businessId,
        companyId: req.companyId,
        scopes: ['subscription', 'super-admin', 'auth-me', 'dashboard'],
      });

      sendSecurityNotification({
        event: 'SUBSCRIPTION_APPROVED',
        subject: `Subscription Approved: ${req.company.name} (${req.targetPlanTier})`,
        body: `Invoice ${req.invoiceNumber} (Rs. ${Number(req.amountPkr).toLocaleString()}, TID: ${req.transactionId}) approved by admin ${adminUserId}.`,
      });

      return {
        id: approved.id,
        invoiceNumber: approved.invoiceNumber,
        status: approved.status,
        targetPlanTier: approved.targetPlanTier,
        billingCycle: approved.billingCycle,
        periodStartsAt: approved.periodStartsAt,
        periodEndsAt: approved.periodEndsAt,
      };
    });
  }

  async rejectPaymentRequest(requestId: string, adminUserId: string, rejectionReason: string) {
    const cleanReason = String(rejectionReason || '').trim();
    if (!cleanReason) {
      throw new BadRequestException('Please provide a clear rejection reason for the store owner');
    }

    return this.prisma.$transaction(async (tx) => {
      const req = await tx.subscriptionPaymentRequest.findUnique({
        where: { id: requestId },
        include: { company: true },
      });
      if (!req) throw new NotFoundException('Subscription payment request not found');
      if (req.status !== 'PENDING_VERIFICATION') {
        throw new BadRequestException(`Payment request is already ${req.status}`);
      }

      const rejected = await tx.subscriptionPaymentRequest.update({
        where: { id: req.id },
        data: {
          status: 'REJECTED',
          reviewedByAdminId: adminUserId,
          reviewedAt: new Date(),
          rejectionReason: cleanReason,
        },
      });

      // Turn off temporary grace unlock if it was active for this rejected payment
      if (req.company.gracePeriodActive) {
        await tx.company.update({
          where: { id: req.companyId },
          data: {
            gracePeriodActive: false,
            gracePeriodEndsAt: null,
          },
        });
      }

      if (req.company.businessId && typeof tx.auditLog?.create === 'function') {
        await tx.auditLog.create({
          data: {
            businessId: req.company.businessId,
            companyId: req.companyId,
            actorUserId: adminUserId,
            action: 'SUBSCRIPTION_PAYMENT_REJECTED',
            entityType: 'subscription_payment_request',
            entityId: req.id,
            reason: `Rejected ${req.invoiceNumber}: ${cleanReason}`,
          },
        });
      }

      return {
        id: rejected.id,
        invoiceNumber: rejected.invoiceNumber,
        status: rejected.status,
        rejectionReason: rejected.rejectionReason,
      };
    });
  }

  // ══════════════════════════════════════════════════════════════════════
  // DHARIX REGIONAL / ACCOUNT MANAGERS (SUPER ADMIN CONTROL)
  // ══════════════════════════════════════════════════════════════════════

  async listDharixManagers() {
    const managers = await this.prisma.user.findMany({
      where: { isDharixManager: true },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        managedCompanyAssignments: {
          orderBy: { assignedAt: 'desc' },
          include: {
            company: {
              select: {
                id: true,
                name: true,
                planTier: true,
                subscriptionStatus: true,
                _count: { select: { stores: true } },
                storeUsers: {
                  where: {
                    role: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'] },
                    user: { isSuperAdmin: false, isDharixManager: false },
                  },
                  select: { id: true },
                },
              },
            },
          },
        },
      },
    });
    const allCompanies = await this.prisma.company.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, planTier: true, subscriptionStatus: true },
    });
    return {
      managers: managers.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        isActive: m.isActive,
        lastLoginAt: m.lastLoginAt,
        createdAt: m.createdAt,
        assignedCompanies: m.managedCompanyAssignments.map((a) => ({
          assignmentId: a.id,
          companyId: a.companyId,
          companyName: a.company.name,
          planTier: a.company.planTier,
          subscriptionStatus: a.company.subscriptionStatus,
          storesCount: a.company._count.stores,
          staffCount: a.company.storeUsers.length,
          assignedAt: a.assignedAt,
        })),
      })),
      availableCompanies: allCompanies,
    };
  }

  async createDharixManager(superAdminUserId: string, data: CreateDharixManagerDto) {
    const cleanEmail = data.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existing) {
      throw new ConflictException(`A user with email "${cleanEmail}" already exists`);
    }
    const passwordHash = await argon2.hash(data.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
      secret: Buffer.from(process.env.ARGON2_SECRET || ''),
    });
    const manager = await this.prisma.user.create({
      data: {
        email: cleanEmail,
        name: data.name.trim(),
        passwordHash,
        isDharixManager: true,
        isActive: true,
        twoFactorEnabled: true,
        twoFactorChannel: 'EMAIL',
        mustChangePassword: true,
      },
      select: { id: true, email: true, name: true, isDharixManager: true, isActive: true },
    });

    if (data.companyIds && data.companyIds.length > 0) {
      for (const companyId of data.companyIds) {
        await this.prisma.managerCompanyAssignment.upsert({
          where: { dharixManagerUserId_companyId: { dharixManagerUserId: manager.id, companyId } },
          update: {},
          create: { dharixManagerUserId: manager.id, companyId, assignedBySuperAdminId: superAdminUserId },
        });
      }
    }
    return manager;
  }

  async assignCompanyToDharixManager(managerId: string, companyId: string, superAdminUserId: string) {
    const mgr = await this.prisma.user.findFirst({ where: { id: managerId, isDharixManager: true } });
    if (!mgr) throw new NotFoundException('Dharix Manager account not found');
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new NotFoundException('Company not found');

    return this.prisma.managerCompanyAssignment.upsert({
      where: { dharixManagerUserId_companyId: { dharixManagerUserId: mgr.id, companyId: company.id } },
      update: {},
      create: {
        dharixManagerUserId: mgr.id,
        companyId: company.id,
        assignedBySuperAdminId: superAdminUserId,
      },
    });
  }

  async revokeCompanyFromDharixManager(managerId: string, companyId: string) {
    await this.prisma.managerCompanyAssignment.deleteMany({
      where: { dharixManagerUserId: managerId, companyId },
    });
    return { success: true };
  }

  async updateDharixManager(managerId: string, data: AdminUpdateDharixManagerDto) {
    const mgr = await this.prisma.user.findFirst({ where: { id: managerId, isDharixManager: true } });
    if (!mgr) throw new NotFoundException('Dharix Account Manager not found');

    const passwordHash = data.newPassword
      ? await argon2.hash(data.newPassword, { secret: Buffer.from(process.env.ARGON2_SECRET || '') })
      : undefined;

    const updated = await this.prisma.user.update({
      where: { id: mgr.id },
      data: {
        ...(data.name?.trim() ? { name: data.name.trim() } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(passwordHash ? { passwordHash } : {}),
      },
      select: { id: true, name: true, email: true, isActive: true },
    });

    if (data.isActive === false) {
      await this.prisma.refreshToken.deleteMany({ where: { userId: mgr.id } });
    }

    return updated;
  }

  async listPlatformAuditLogs(filters?: { action?: string; companyId?: string; search?: string; limit?: number }) {
    const take = Math.min(250, Math.max(10, Number(filters?.limit || 100)));
    const q = filters?.search?.trim();
    const where: Prisma.AuditLogWhereInput = {
      ...(filters?.action && filters.action !== 'ALL' ? { action: filters.action } : {}),
      ...(filters?.companyId ? { companyId: filters.companyId } : {}),
      ...(q
        ? {
            OR: [
              { action: { contains: q, mode: 'insensitive' } },
              { reason: { contains: q, mode: 'insensitive' } },
              { entityType: { contains: q, mode: 'insensitive' } },
              { ipAddress: { contains: q, mode: 'insensitive' } },
              { actor: { name: { contains: q, mode: 'insensitive' } } },
              { actor: { email: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const logs = await this.prisma.auditLog.findMany({
      where,
      include: {
        actor: {
          select: {
            id: true,
            name: true,
            email: true,
            storeUsers: { select: { storeStaffCode: true }, take: 1 },
          },
        },
        approvedBy: { select: { id: true, name: true } },
        company: { select: { id: true, name: true } },
        business: { select: { id: true, name: true } },
        store: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    return logs.map((l) => ({
      id: l.id,
      action: l.action,
      actorUserId: l.actorUserId,
      actorName: l.actor?.name ?? 'System',
      actorEmail: l.actor?.email ?? null,
      actorStaffCode: l.actor?.storeUsers?.[0]?.storeStaffCode ?? null,
      actorRole: l.actorRole ?? null,
      approvedByName: l.approvedBy?.name ?? null,
      companyName: l.company?.name ?? (l.actorRole === 'SUPER_ADMIN' || l.actorRole === 'DHARIX_MANAGER' ? 'Dharix Platform' : l.business?.name ?? 'Platform'),
      storeName: l.store?.name ?? (l.actorRole === 'SUPER_ADMIN' || l.actorRole === 'DHARIX_MANAGER' ? 'Platform Control' : 'All Branches'),
      entityType: l.entityType,
      entityId: l.entityId,
      reason: l.reason,
      ipAddress: l.ipAddress ?? null,
      userAgent: l.userAgent ?? null,
      metadata: l.metadata,
      createdAt: l.createdAt,
    }));
  }

  async deleteDharixManager(managerId: string) {
    const mgr = await this.prisma.user.findFirst({
      where: { id: managerId, isDharixManager: true, isSuperAdmin: false },
    });
    if (!mgr) throw new NotFoundException('Dharix Account Manager not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.managerCompanyAssignment.deleteMany({ where: { dharixManagerUserId: mgr.id } });
      await tx.refreshToken.deleteMany({ where: { userId: mgr.id } });
      await tx.user.delete({ where: { id: mgr.id } });
    });

    return { deleted: true, id: mgr.id, email: mgr.email };
  }

  // ══════════════════════════════════════════════════════════════════════
  // SCOPED DHARIX MANAGER PORTAL METHODS (ASSIGNED COMPANIES ONLY)
  // ══════════════════════════════════════════════════════════════════════

  private async assertManagerAssignedToCompany(actorUserId: string, companyId: string, isSuperAdmin?: boolean) {
    if (isSuperAdmin) return;
    const assignment = await this.prisma.managerCompanyAssignment.findUnique({
      where: { dharixManagerUserId_companyId: { dharixManagerUserId: actorUserId, companyId } },
    });
    if (!assignment) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. You are not assigned to manage this client company.',
      });
    }
  }

  async listAssignedCompaniesForManager(actorUserId: string, isSuperAdmin?: boolean) {
    const companyInclude = {
      owner: { select: { id: true, name: true, email: true } },
      business: { select: { phone: true } },
      stores: { orderBy: { createdAt: 'asc' as const }, include: { receiptConfig: true } },
      storeUsers: {
        where: {
          role: { in: ['COMPANY_OWNER' as const, 'STORE_MANAGER' as const, 'SALESPERSON' as const] },
          user: { isSuperAdmin: false, isDharixManager: false },
        },
        select: { id: true, isActive: true },
      },
      notificationPreferences: { take: 1, select: { ownerWhatsAppNumber: true } },
    };

    const companies = isSuperAdmin
      ? await this.prisma.company.findMany({
          orderBy: { createdAt: 'desc' },
          include: companyInclude,
        })
      : (
          await this.prisma.managerCompanyAssignment.findMany({
            where: { dharixManagerUserId: actorUserId },
            orderBy: { assignedAt: 'desc' },
            include: {
              company: { include: companyInclude },
            },
          })
        ).map((a) => a.company);

    return {
      companies: companies.map((c) => ({
        id: c.id,
        name: c.name,
        ownerName: c.owner.name,
        ownerEmail: c.owner.email,
        ownerPhone: c.notificationPreferences?.[0]?.ownerWhatsAppNumber || c.business?.phone || '',
        planTier: c.planTier,
        subscriptionStatus: c.subscriptionStatus,
        trialEndsAt: c.trialEndsAt,
        currentPeriodEndsAt: c.currentPeriodEndsAt,
        maxStores: c.maxStores,
        maxUsersPerStore: c.maxUsersPerStore,
        storesCount: c.stores.filter((s) => s.isActive).length,
        totalStoresCount: c.stores.length,
        staffCount: c.storeUsers.length,
        stores: c.stores.map((s) => ({
          id: s.id,
          name: s.name,
          displayName: s.displayName || s.name,
          tagline: s.tagline || '',
          city: s.city,
          address: s.address || '',
          phone: s.phone || '',
          registerNumber: s.registerNumber,
          themePreset: s.themePreset,
          primaryColor: s.primaryColor,
          accentColor: s.accentColor,
          isActive: s.isActive,
          invoiceTemplate: s.receiptConfig?.selectedTemplateId || s.receiptConfig?.templateId || 'DHARIX_DEFAULT_80MM',
          digitalQrEnabled: s.receiptConfig?.enableDigitalInvoiceQr ?? true,
          fbrEnabled: s.receiptConfig?.fbrIntegrationEnabled ?? false,
          receiptConfig: s.receiptConfig,
        })),
      })),
    };
  }

  async getCompanyStaffIdsForManager(actorUserId: string, companyId: string, isSuperAdmin?: boolean) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    const staff = await this.prisma.storeUser.findMany({
      where: {
        companyId,
        role: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'] },
        user: { isSuperAdmin: false, isDharixManager: false },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      include: {
        user: { select: { id: true, name: true, email: true, isActive: true, lastLoginAt: true } },
        store: { select: { id: true, name: true, city: true } },
      },
    });
    return staff.map((su) => ({
      id: su.id,
      userId: su.userId,
      name: su.user.name,
      email: su.user.email,
      role: su.role,
      storeStaffCode: su.storeStaffCode,
      storeId: su.storeId,
      storeName: su.store?.name ?? 'All Branches',
      hasPin: Boolean(su.pinCode),
      isActive: su.isActive && su.user.isActive,
      lastLoginAt: su.user.lastLoginAt,
    }));
  }

  async createCompanyStaffIdForManager(
    actorUserId: string,
    companyId: string,
    data: ManagerCreateStaffIdDto,
    isSuperAdmin?: boolean,
  ) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: { stores: { where: { isActive: true }, take: 1 } },
    });
    if (!company || !company.businessId) throw new NotFoundException('Company not found');

    const cleanEmail = data.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existing) throw new ConflictException(`Email "${cleanEmail}" already exists`);

    const prefix = data.role === 'COMPANY_OWNER' ? 'OWN' : data.role === 'STORE_MANAGER' ? 'MGR' : 'SLS';
    const existingCount = await this.prisma.storeUser.count({ where: { companyId, role: data.role } });
    const staffCode = data.storeStaffCode?.trim().toUpperCase() || `${prefix}-${String(existingCount + 1).padStart(3, '0')}`;

    const clash = await this.prisma.storeUser.findFirst({
      where: { companyId, storeStaffCode: { equals: staffCode, mode: 'insensitive' } },
    });
    if (clash) throw new ConflictException(`Staff ID "${staffCode}" already exists in this company`);

    const legacyRoleName =
      data.role === 'COMPANY_OWNER' ? 'OWNER' : data.role === 'STORE_MANAGER' ? 'STORE_MANAGER' : 'CASHIER';
    let roleRecord = await this.prisma.role.findFirst({
      where: { businessId: company.businessId, name: { equals: legacyRoleName, mode: 'insensitive' } },
    });
    if (!roleRecord) {
      roleRecord = await this.prisma.role.create({
        data: { businessId: company.businessId, name: legacyRoleName, isSystem: true, permissions: {} },
      });
    }

    const passwordHash = await argon2.hash(data.password, { secret: Buffer.from(process.env.ARGON2_SECRET || '') });
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: cleanEmail, name: data.name.trim(), passwordHash, isActive: true },
      });
      await tx.businessMembership.create({
        data: { userId: user.id, businessId: company.businessId!, roleId: roleRecord!.id, isActive: true },
      });
      const storeUser = await tx.storeUser.create({
        data: {
          userId: user.id,
          companyId,
          storeId: data.role === 'COMPANY_OWNER' ? null : data.storeId || company.stores[0]?.id || null,
          role: data.role,
          storeStaffCode: staffCode,
          pinCode: data.pinCode ? hashManagerPin(data.pinCode) : null,
          isActive: true,
        },
      });
      return { id: storeUser.id, userId: user.id, name: user.name, email: user.email, role: storeUser.role, storeStaffCode: storeUser.storeStaffCode };
    });

    if (typeof this.prisma.auditLog?.create === 'function') {
      void this.prisma.auditLog
        .create({
          data: {
            businessId: company.businessId,
            companyId,
            storeId: data.role === 'COMPANY_OWNER' ? null : data.storeId || company.stores[0]?.id || null,
            actorUserId,
            actorRole: isSuperAdmin ? 'SUPER_ADMIN' : 'DHARIX_MANAGER',
            action: 'USER_CREATED',
            entityType: 'StoreUser',
            entityId: created.id,
            reason: `Created ${created.storeStaffCode} (${created.role}) for ${created.email}`,
          },
        })
        .catch(() => {});
    }

    this.realtimeEvents?.emit({
      type: 'STAFF_UPDATED',
      businessId: company.businessId,
      companyId,
      scopes: ['auth-me', 'employees', 'users', 'settings'],
    });
    return created;
  }

  async updateCompanyStaffIdForManager(
    actorUserId: string,
    companyId: string,
    storeUserId: string,
    data: ManagerUpdateStaffIdDto,
    isSuperAdmin?: boolean,
  ) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    const target = await this.prisma.storeUser.findFirst({
      where: { id: storeUserId, companyId },
      include: {
        user: { select: { id: true, isSuperAdmin: true, isDharixManager: true } },
        company: { select: { businessId: true } },
      },
    });
    if (!target) {
      const maybePlatformUser = await this.prisma.user.findUnique({
        where: { id: storeUserId },
        select: { email: true, isSuperAdmin: true, isDharixManager: true },
      });
      if (maybePlatformUser && isMasterSuperAdminEmail(maybePlatformUser.email)) {
        throw new ForbiddenException({
          code: 'ACCESS_NOT_GRANTED',
          message: 'Access not granted: the Master Super Admin account is permanently protected.',
        });
      }
      if (!isSuperAdmin && (maybePlatformUser?.isSuperAdmin || maybePlatformUser?.isDharixManager)) {
        throw new ForbiddenException({
          code: 'ACCESS_NOT_GRANTED',
          message: 'Access not granted: platform Super-Admin and Dharix Manager accounts cannot be modified here.',
        });
      }
      throw new NotFoundException('Staff ID not found');
    }

    if (!isSuperAdmin && (target.user.isSuperAdmin || target.user.isDharixManager)) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Platform Super-Admin and Dharix Manager accounts cannot be modified.',
      });
    }

    const nextCode = data.storeStaffCode?.trim().toUpperCase();
    if (nextCode && nextCode !== target.storeStaffCode?.toUpperCase()) {
      const clash = await this.prisma.storeUser.findFirst({
        where: { companyId, storeStaffCode: { equals: nextCode, mode: 'insensitive' }, NOT: { id: target.id } },
      });
      if (clash) throw new ConflictException(`Staff ID "${nextCode}" already exists`);
    }

    const passwordHash = data.newPassword
      ? await argon2.hash(data.newPassword, { secret: Buffer.from(process.env.ARGON2_SECRET || '') })
      : undefined;

    await this.prisma.$transaction(async (tx) => {
      if (data.name || passwordHash || data.isActive !== undefined) {
        await tx.user.update({
          where: { id: target.userId },
          data: {
            ...(data.name?.trim() ? { name: data.name.trim() } : {}),
            ...(passwordHash ? { passwordHash } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          },
        });
      }
      await tx.storeUser.update({
        where: { id: target.id },
        data: {
          ...(nextCode ? { storeStaffCode: nextCode } : {}),
          ...(data.role ? { role: data.role } : {}),
          ...(data.newPinCode ? { pinCode: hashManagerPin(data.newPinCode) } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });
      if (data.isActive === false || passwordHash) {
        await tx.refreshToken.deleteMany({ where: { userId: target.userId } });
      }
    });

    this.realtimeEvents?.emit({
      type: data.isActive === false ? 'SESSION_REVOKED' : 'STAFF_UPDATED',
      businessId: target.company?.businessId,
      companyId,
      scopes: ['auth-me', 'employees', 'users', 'settings'],
    });

    return { success: true, id: target.id, storeStaffCode: nextCode || target.storeStaffCode };
  }

  async getCompanyBranchesForManager(actorUserId: string, companyId: string, isSuperAdmin?: boolean) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        stores: {
          orderBy: { createdAt: 'asc' },
          include: { receiptConfig: true },
        },
      },
    });
    if (!company) throw new NotFoundException('Company not found');

    return {
      companyId: company.id,
      companyName: company.name,
      planTier: company.planTier,
      maxStores: company.maxStores,
      activeStoresCount: company.stores.filter((s) => s.isActive).length,
      branches: company.stores.map((s) => ({
        id: s.id,
        name: s.name,
        displayName: s.displayName || s.name,
        tagline: s.tagline || '',
        city: s.city,
        address: s.address || '',
        phone: s.phone || '',
        registerNumber: s.registerNumber,
        themePreset: s.themePreset,
        primaryColor: s.primaryColor,
        accentColor: s.accentColor,
        isActive: s.isActive,
        receiptConfig: s.receiptConfig,
      })),
    };
  }

  async createCompanyBranchForManager(
    actorUserId: string,
    companyId: string,
    data: ManagerCreateBranchDto,
    isSuperAdmin?: boolean,
  ) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: { stores: { where: { isActive: true } } },
    });
    if (!company) throw new NotFoundException('Company not found');
    if (company.maxStores !== null && company.stores.length >= company.maxStores) {
      throw new ForbiddenException(
        `Branch limit reached (${company.stores.length}/${company.maxStores} on ${company.planTier} plan).`,
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const store = await tx.store.create({
        data: {
          companyId: company.id,
          name: data.name.trim(),
          displayName: data.displayName?.trim() || data.name.trim(),
          city: data.city?.trim() || 'Lahore',
          address: data.address?.trim() || null,
          phone: data.phone?.trim() || null,
          registerNumber: data.registerNumber?.trim() || `Register #${company.stores.length + 1}`,
          themePreset: data.themePreset || 'CLASSIC_NAVY',
          isActive: true,
        },
      });
      await tx.storeReceiptConfig.create({
        data: { storeId: store.id },
      });
      return store;
    });

    this.realtimeEvents?.emit({
      type: 'BRANCH_UPDATED',
      businessId: company.businessId,
      companyId: company.id,
      storeId: created.id,
      scopes: ['auth-me', 'stores', 'settings', 'dashboard'],
    });

    return created;
  }

  async updateCompanyBranchForManager(
    actorUserId: string,
    companyId: string,
    storeId: string,
    data: ManagerUpdateBranchDto,
    isSuperAdmin?: boolean,
  ) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    const store = await this.prisma.store.findFirst({
      where: { id: storeId, companyId },
      include: { company: { select: { businessId: true } } },
    });
    if (!store) throw new NotFoundException('Store branch not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextStore = await tx.store.update({
        where: { id: store.id },
        data: {
          ...(data.name?.trim() ? { name: data.name.trim() } : {}),
          ...(data.displayName !== undefined ? { displayName: data.displayName.trim() || store.name } : {}),
          ...(data.tagline !== undefined ? { tagline: data.tagline.trim() } : {}),
          ...(data.city !== undefined ? { city: data.city.trim() || store.city } : {}),
          ...(data.address !== undefined ? { address: data.address.trim() } : {}),
          ...(data.phone !== undefined ? { phone: data.phone.trim() } : {}),
          ...(data.registerNumber !== undefined ? { registerNumber: data.registerNumber.trim() || store.registerNumber } : {}),
          ...(data.themePreset ? { themePreset: data.themePreset } : {}),
          ...(data.primaryColor ? { primaryColor: data.primaryColor } : {}),
          ...(data.accentColor ? { accentColor: data.accentColor } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });

      if (data.receiptConfig && typeof data.receiptConfig === 'object') {
        const rc = data.receiptConfig;
        const tpl = typeof rc.selectedTemplateId === 'string'
          ? rc.selectedTemplateId
          : typeof rc.templateId === 'string'
            ? rc.templateId
            : undefined;
        const paper = typeof rc.paperSize === 'string'
          ? rc.paperSize
          : typeof rc.paperWidth === 'string'
            ? rc.paperWidth
            : undefined;
        const rcPayload = {
          ...(tpl ? { templateId: tpl, selectedTemplateId: tpl } : {}),
          ...(paper ? { paperWidth: paper, paperSize: paper } : {}),
          ...(typeof rc.invoiceTitle === 'string' ? { invoiceTitle: rc.invoiceTitle } : {}),
          ...(typeof rc.enableDigitalInvoiceQr === 'boolean' ? { enableDigitalInvoiceQr: rc.enableDigitalInvoiceQr } : {}),
          ...(typeof rc.fbrIntegrationEnabled === 'boolean' ? { fbrIntegrationEnabled: rc.fbrIntegrationEnabled, showFbrFiscalBlock: rc.fbrIntegrationEnabled } : {}),
          ...(typeof rc.showStoreLogo === 'boolean' ? { showStoreLogo: rc.showStoreLogo } : {}),
          ...(typeof rc.showCustomerAndKhataBalance === 'boolean' ? { showCustomerAndKhataBalance: rc.showCustomerAndKhataBalance } : {}),
          ...(typeof rc.showImeiSerials === 'boolean' ? { showImeiSerials: rc.showImeiSerials } : {}),
          ...(typeof rc.customFooterPolicy === 'string' ? { customFooterPolicy: rc.customFooterPolicy } : {}),
          ...(Array.isArray(rc.termsClausesJson) ? { termsClausesJson: rc.termsClausesJson as Prisma.InputJsonValue } : {}),
        };
        await tx.storeReceiptConfig.upsert({
          where: { storeId: store.id },
          update: rcPayload,
          create: { storeId: store.id, ...rcPayload },
        });
      }

      return tx.store.findUnique({
        where: { id: nextStore.id },
        include: { receiptConfig: true },
      });
    });

    this.realtimeEvents?.emit({
      type: 'STORE_SETTINGS_UPDATED',
      businessId: store.company?.businessId,
      companyId,
      storeId: store.id,
      scopes: ['auth-me', 'stores', 'settings', 'dashboard', 'pos'],
    });

    return updated;
  }

  async getCompanyTaxSecurityForManager(actorUserId: string, companyId: string, isSuperAdmin?: boolean) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        business: {
          select: {
            id: true,
            ntn: true,
            strn: true,
            fbrPosId: true,
            defaultTaxRate: true,
            isFbrEnabled: true,
            maxSalespersonDiscountPercent: true,
            requireManagerPinForReturns: true,
            blindShiftClose: true,
          },
        },
        stores: { select: { id: true, name: true, city: true } },
        taxRules: {
          where: { isActive: true },
          orderBy: [{ isDefault: 'desc' }, { rate: 'asc' }],
          include: { store: { select: { id: true, name: true } } },
        },
      },
    });
    if (!company || !company.business) throw new NotFoundException('Company business profile not found');

    return {
      companyId: company.id,
      businessId: company.business.id,
      ntn: company.business.ntn || '',
      strn: company.business.strn || '',
      fbrPosId: company.business.fbrPosId || '',
      isFbrEnabled: Boolean(company.business.isFbrEnabled),
      defaultTaxRate: Number(company.business.defaultTaxRate ?? 0),
      maxSalespersonDiscountPercent: Number(company.business.maxSalespersonDiscountPercent ?? 5),
      requireManagerPinForReturns: Boolean(company.business.requireManagerPinForReturns),
      blindShiftClose: Boolean(company.business.blindShiftClose),
      stores: company.stores,
      taxSlabs: company.taxRules.map((r) => ({
        id: r.id,
        name: r.name,
        rate: Number(r.rate),
        storeId: r.storeId,
        storeName: r.store?.name || 'All Branches',
        isDefault: r.isDefault,
      })),
    };
  }

  async updateCompanyTaxSecurityForManager(
    actorUserId: string,
    companyId: string,
    data: ManagerUpdateTaxSecurityDto,
    isSuperAdmin?: boolean,
  ) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: { stores: { take: 1, orderBy: { createdAt: 'asc' } } },
    });
    if (!company || !company.businessId) throw new NotFoundException('Company business not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.business.update({
        where: { id: company.businessId! },
        data: {
          ...(data.ntn !== undefined ? { ntn: data.ntn.trim() || null } : {}),
          ...(data.strn !== undefined ? { strn: data.strn.trim() || null } : {}),
          ...(data.fbrPosId !== undefined ? { fbrPosId: data.fbrPosId.trim() || null } : {}),
          ...(data.isFbrEnabled !== undefined ? { isFbrEnabled: data.isFbrEnabled } : {}),
          ...(data.defaultTaxRate !== undefined ? { defaultTaxRate: new Prisma.Decimal(data.defaultTaxRate) } : {}),
          ...(data.maxSalespersonDiscountPercent !== undefined
            ? { maxSalespersonDiscountPercent: new Prisma.Decimal(data.maxSalespersonDiscountPercent) }
            : {}),
          ...(data.requireManagerPinForReturns !== undefined
            ? { requireManagerPinForReturns: data.requireManagerPinForReturns }
            : {}),
          ...(data.blindShiftClose !== undefined ? { blindShiftClose: data.blindShiftClose } : {}),
        },
      });

      if (data.addTaxSlab?.name?.trim()) {
        const targetStoreId = data.addTaxSlab.storeId || company.stores[0]?.id || null;
        if (data.addTaxSlab.isDefault && targetStoreId) {
          await tx.taxRule.updateMany({
            where: { companyId: company.id, storeId: targetStoreId },
            data: { isDefault: false },
          });
        }
        await tx.taxRule.create({
          data: {
            businessId: company.businessId!,
            companyId: company.id,
            storeId: targetStoreId,
            name: data.addTaxSlab.name.trim(),
            rate: new Prisma.Decimal(Math.max(0, Number(data.addTaxSlab.rate || 0))),
            isDefault: Boolean(data.addTaxSlab.isDefault),
            isActive: true,
          },
        });
      }

      if (data.deleteTaxSlabId) {
        await tx.taxRule.updateMany({
          where: { id: data.deleteTaxSlabId, companyId: company.id },
          data: { isActive: false },
        });
      }

      if (data.setDefaultTaxSlabId) {
        const chosen = await tx.taxRule.findFirst({
          where: { id: data.setDefaultTaxSlabId, companyId: company.id, isActive: true },
        });
        if (chosen) {
          await tx.taxRule.updateMany({
            where: { companyId: company.id, storeId: chosen.storeId },
            data: { isDefault: false },
          });
          await tx.taxRule.update({ where: { id: chosen.id }, data: { isDefault: true } });
        }
      }
    });

    this.realtimeEvents?.emit({
      type: 'TAX_SECURITY_UPDATED',
      businessId: company.businessId,
      companyId: company.id,
      scopes: ['tax-rules', 'settings', 'pos', 'auth-me'],
    });

    return this.getCompanyTaxSecurityForManager(actorUserId, companyId, isSuperAdmin);
  }

  async getCompanyHealthForManager(actorUserId: string, companyId: string, isSuperAdmin?: boolean) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        stores: {
          where: { isActive: true },
          include: { receiptConfig: true, taxRules: { where: { isActive: true } } },
        },
        storeUsers: {
          where: {
            isActive: true,
            role: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'] },
            user: { isSuperAdmin: false, isDharixManager: false },
          },
          select: { id: true, storeStaffCode: true },
        },
      },
    });
    if (!company) throw new NotFoundException('Company not found');

    const [conflicts, pendingPayments, products, totalProductsCount] = await Promise.all([
      this.prisma.syncConflict.findMany({
        where: { companyId, status: 'OPEN' },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: { id: true, conflictType: true, entityType: true, details: true, createdAt: true },
      }),
      this.prisma.subscriptionPaymentRequest.count({
        where: { companyId, status: 'PENDING_VERIFICATION' },
      }),
      company.businessId
        ? this.prisma.product.findMany({
            where: { businessId: company.businessId, isActive: true },
            select: { id: true, name: true, sku: true, stockQuantity: true, stockAlertLevel: true },
          })
        : Promise.resolve([]),
      company.businessId
        ? this.prisma.product.count({ where: { businessId: company.businessId, isActive: true } })
        : Promise.resolve(0),
    ]);

    const lowStockItems = products
      .filter((p) => p.stockQuantity <= p.stockAlertLevel)
      .slice(0, 15);

    const onboardingChecklist = [
      { key: 'branches', label: 'Store Branch Configured', done: company.stores.length > 0 },
      { key: 'staff', label: 'Store Staff IDs Provisioned', done: company.storeUsers.some((s) => Boolean(s.storeStaffCode)) },
      { key: 'invoice', label: 'Invoice / Receipt Template Set', done: company.stores.some((s) => Boolean(s.receiptConfig)) },
      { key: 'tax', label: 'GST / Tax Slabs Configured', done: company.stores.some((s) => s.taxRules.length > 0) },
      { key: 'catalog', label: 'Initial Products Added', done: totalProductsCount > 0 },
    ];

    return {
      companyId: company.id,
      companyName: company.name,
      planTier: company.planTier,
      subscriptionStatus: company.subscriptionStatus,
      trialEndsAt: company.trialEndsAt,
      openSyncConflicts: conflicts.length,
      conflicts,
      lowStockCount: lowStockItems.length,
      lowStockItems,
      pendingPaymentRequests: pendingPayments,
      onboardingChecklist,
      branches: company.stores.map((s) => ({
        id: s.id,
        name: s.displayName || s.name,
        city: s.city,
        themePreset: s.themePreset,
        invoiceTemplate: s.receiptConfig?.selectedTemplateId || s.receiptConfig?.templateId || 'DHARIX_DEFAULT_80MM',
        digitalQrEnabled: s.receiptConfig?.enableDigitalInvoiceQr ?? true,
        fbrEnabled: s.receiptConfig?.fbrIntegrationEnabled ?? false,
        taxSlabs: s.taxRules.map((t) => ({ name: t.name, rate: Number(t.rate) })),
      })),
    };
  }

  async extendTrialForAssignedCompany(actorUserId: string, companyId: string, extendDays: number, isSuperAdmin?: boolean) {
    await this.assertManagerAssignedToCompany(actorUserId, companyId, isSuperAdmin);
    return this.updateCompanyPlan(companyId, { extendTrialDays: Math.min(30, Math.max(1, extendDays)) });
  }

  private parseDeviceSummary(ua?: string | null): string {
    if (!ua || !ua.trim()) return 'API / Browser';
    const browser = ua.includes('Edg/')
      ? 'Edge'
      : ua.includes('OPR/') || ua.includes('Opera')
        ? 'Opera'
        : ua.includes('Chrome/') && !ua.includes('Edg/')
          ? 'Chrome'
          : ua.includes('Firefox/')
            ? 'Firefox'
            : ua.includes('Safari/') && !ua.includes('Chrome/')
              ? 'Safari'
              : ua.includes('DharixWeb')
                ? 'Web Browser'
                : 'Browser';
    const os = ua.includes('Windows')
      ? 'Windows'
      : ua.includes('Mac OS X') || ua.includes('Macintosh')
        ? 'macOS'
        : ua.includes('Android')
          ? 'Android'
          : ua.includes('iPhone') || ua.includes('iPad')
            ? 'iOS'
            : ua.includes('Linux')
              ? 'Linux'
              : 'Desktop';
    return `${browser} on ${os}`;
  }

  private resolveNormalizedUserRole(user: {
    isSuperAdmin: boolean;
    isDharixManager: boolean;
    storeUsers?: Array<{ role: string }>;
    memberships?: Array<{ role?: { name: string } | null }>;
  }): 'SUPER_ADMIN' | 'DHARIX_MANAGER' | 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON' {
    if (user.isSuperAdmin) return 'SUPER_ADMIN';
    if (user.isDharixManager) return 'DHARIX_MANAGER';
    const suRole = user.storeUsers?.[0]?.role;
    if (suRole === 'COMPANY_OWNER' || suRole === 'STORE_MANAGER' || suRole === 'SALESPERSON') {
      return suRole;
    }
    const legacyName = (user.memberships?.[0]?.role?.name || '').toLowerCase();
    if (legacyName === 'owner' || legacyName === 'admin') return 'COMPANY_OWNER';
    if (legacyName.includes('manager')) return 'STORE_MANAGER';
    return 'SALESPERSON';
  }

  private async writeSuperAdminSessionAuditLog(params: {
    actorUserId?: string;
    targetBusinessId?: string | null;
    targetCompanyId?: string | null;
    targetStoreId?: string | null;
    entityType: string;
    entityId: string;
    reason: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    metadata?: Record<string, unknown>;
  }) {
    if (typeof this.prisma.auditLog?.create !== 'function') return;
    let businessId = params.targetBusinessId || null;
    if (!businessId) {
      const fallbackBiz = await this.prisma.business.findFirst({ select: { id: true } });
      businessId = fallbackBiz?.id ?? null;
    }
    if (!businessId) return;

    await this.prisma.auditLog.create({
      data: {
        businessId,
        companyId: params.targetCompanyId ?? null,
        storeId: params.targetStoreId ?? null,
        actorUserId: params.actorUserId ?? null,
        actorRole: 'SUPER_ADMIN',
        action: 'SESSION_FORCE_REVOKED',
        entityType: params.entityType,
        entityId: params.entityId,
        reason: params.reason,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent?.slice(0, 300) ?? null,
        metadata: (params.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  async listPlatformActiveSessions(
    currentAdminUserId: string | undefined,
    filters?: { search?: string; role?: string; companyId?: string },
  ) {
    const now = new Date();
    const activeTokens = await this.prisma.refreshToken.findMany({
      where: {
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
    });

    const userIds = Array.from(new Set(activeTokens.map((t) => t.userId)));
    const [users, allCompanies] = await Promise.all([
      userIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              name: true,
              email: true,
              phoneNumber: true,
              isSuperAdmin: true,
              isDharixManager: true,
              isActive: true,
              tokenVersion: true,
              activeSessionId: true,
              lastLoginDevice: true,
              lastLoginIp: true,
              lastLoginAt: true,
              storeUsers: {
                where: { isActive: true },
                orderBy: { createdAt: 'asc' },
                include: {
                  company: {
                    select: {
                      id: true,
                      name: true,
                      businessId: true,
                      stores: { where: { isActive: true }, orderBy: { createdAt: 'asc' }, take: 1, select: { name: true, displayName: true, city: true } },
                    },
                  },
                  store: { select: { id: true, name: true, displayName: true, city: true } },
                },
              },
              memberships: {
                where: { isActive: true },
                orderBy: { createdAt: 'asc' },
                include: {
                  business: { select: { id: true, name: true } },
                  role: { select: { name: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      this.prisma.company.findMany({
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const userById = new Map(users.map((u) => [u.id, u]));
    const activeCountByUserId = new Map<string, number>();
    for (const token of activeTokens) {
      if (userById.has(token.userId)) {
        activeCountByUserId.set(token.userId, (activeCountByUserId.get(token.userId) ?? 0) + 1);
      }
    }

    const mapped = activeTokens
      .map((rt) => {
        const user = userById.get(rt.userId);
        if (!user) return null;

        const role = this.resolveNormalizedUserRole(user);
        const isPlatform = role === 'SUPER_ADMIN' || role === 'DHARIX_MANAGER';
        const primaryStoreUser = user.storeUsers?.[0] ?? null;
        const primaryMembership = user.memberships?.[0] ?? null;
        const company = primaryStoreUser?.company ?? null;
        const assignedStore = primaryStoreUser?.store ?? null;
        const fallbackStore = company?.stores?.[0] ?? null;

        const companyId = isPlatform ? null : (company?.id ?? null);
        const companyName = isPlatform
          ? 'Dharix Platform'
          : company?.name || primaryMembership?.business?.name || 'Unassigned Store';
        const storeName = isPlatform
          ? role === 'SUPER_ADMIN'
            ? 'Platform Control'
            : 'Regional Account Manager'
          : assignedStore
            ? assignedStore.displayName || assignedStore.name
            : role === 'COMPANY_OWNER' && fallbackStore
              ? `${fallbackStore.displayName || fallbackStore.name} (All Branches)`
              : fallbackStore
                ? fallbackStore.displayName || fallbackStore.name
                : 'Primary Branch';
        const branchCity = isPlatform ? null : (assignedStore?.city ?? fallbackStore?.city ?? null);
        const ua = rt.userAgent || user.lastLoginDevice || null;

        return {
          sessionId: rt.id,
          activeTokenSessionId: user.activeSessionId ?? null,
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          userPhone: user.phoneNumber ?? null,
          role,
          staffCode: isPlatform ? null : (primaryStoreUser?.storeStaffCode ?? null),
          companyId,
          companyName,
          storeName,
          branchCity,
          deviceSummary: this.parseDeviceSummary(ua),
          userAgent: ua,
          ipAddress: rt.ipAddress || user.lastLoginIp || 'Unknown',
          createdAt: rt.createdAt.toISOString(),
          expiresAt: rt.expiresAt.toISOString(),
          lastActiveAt: (rt.lastUsedAt || rt.createdAt).toISOString(),
          activeSessionCountForUser: activeCountByUserId.get(user.id) ?? 1,
          tokenVersion: user.tokenVersion,
          isCurrentAdmin: Boolean(currentAdminUserId && user.id === currentAdminUserId),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    // Global KPIs computed across ALL active sessions before search/role/company filtering
    const anomaliesCount = Array.from(activeCountByUserId.values()).filter((count) => count > 1).length;
    const summary = {
      totalActiveSessions: mapped.length,
      totalActiveUsersOnline: activeCountByUserId.size,
      anomaliesCount,
      singleBrowserLockEnabled: true,
    };

    // Apply optional filters
    const rawRole = (filters?.role || '').trim().toUpperCase();
    const roleFilterMap: Record<string, string> = {
      OWNER: 'COMPANY_OWNER',
      COMPANY_OWNER: 'COMPANY_OWNER',
      MANAGER: 'STORE_MANAGER',
      STORE_MANAGER: 'STORE_MANAGER',
      CASHIER: 'SALESPERSON',
      SALESPERSON: 'SALESPERSON',
      SUPER_ADMIN: 'SUPER_ADMIN',
      DHARIX_MANAGER: 'DHARIX_MANAGER',
    };
    const normalizedRoleFilter = rawRole && rawRole !== 'ALL' ? (roleFilterMap[rawRole] ?? rawRole) : '';
    const companyFilter = (filters?.companyId || '').trim();
    const searchQuery = (filters?.search || '').trim().toLowerCase();

    const filtered = mapped.filter((item) => {
      if (normalizedRoleFilter && item.role !== normalizedRoleFilter) return false;
      if (companyFilter && companyFilter !== 'ALL') {
        if (companyFilter === 'PLATFORM') {
          if (item.companyId !== null) return false;
        } else if (item.companyId !== companyFilter) {
          return false;
        }
      }
      if (searchQuery) {
        const haystack = [
          item.userName,
          item.userEmail,
          item.userPhone || '',
          item.staffCode || '',
          item.companyName,
          item.storeName || '',
          item.branchCity || '',
          item.ipAddress,
          item.deviceSummary,
          item.role,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(searchQuery)) return false;
      }
      return true;
    });

    return {
      summary,
      companies: allCompanies,
      sessions: filtered,
    };
  }

  async revokePlatformSession(
    sessionId: string,
    actorUserId?: string,
    meta?: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const cleanId = String(sessionId || '').trim();
    const tokenRow = await this.prisma.refreshToken.findFirst({
      where: { id: cleanId },
    });

    let targetUserId: string | null = tokenRow?.userId ?? null;
    if (!targetUserId) {
      const userBySid = await this.prisma.user.findFirst({
        where: { activeSessionId: cleanId },
        select: { id: true },
      });
      targetUserId = userBySid?.id ?? null;
    }

    if (!targetUserId) {
      throw new NotFoundException('Active session not found or already revoked.');
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      include: {
        storeUsers: { where: { isActive: true }, take: 1, include: { company: { select: { id: true, businessId: true } } } },
        memberships: { where: { isActive: true }, take: 1, select: { businessId: true } },
      },
    });
    if (!targetUser) {
      throw new NotFoundException('User associated with session not found.');
    }

    const now = new Date();
    const prevSessionId = targetUser.activeSessionId;

    const [updatedUser, revokedResult] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: targetUser.id },
        data: {
          tokenVersion: { increment: 1 },
          activeSessionId: null,
        },
        select: { tokenVersion: true },
      }),
      this.prisma.refreshToken.updateMany({
        where: {
          userId: targetUser.id,
          revokedAt: null,
          ...(tokenRow ? { OR: [{ id: tokenRow.id }, { familyId: tokenRow.familyId || undefined }] } : {}),
        },
        data: { revokedAt: now },
      }),
    ]);

    const targetBusinessId =
      targetUser.storeUsers?.[0]?.company?.businessId ?? targetUser.memberships?.[0]?.businessId ?? null;
    const targetCompanyId = targetUser.storeUsers?.[0]?.company?.id ?? null;
    const targetStoreId = targetUser.storeUsers?.[0]?.storeId ?? null;

    this.realtimeEvents?.emit({
      type: 'session:revoked',
      userId: targetUser.id,
      revokedSessionId: prevSessionId,
      businessId: targetBusinessId,
      companyId: targetCompanyId,
      scopes: ['session', 'audit', 'super-admin'],
    });

    await this.writeSuperAdminSessionAuditLog({
      actorUserId,
      targetBusinessId,
      targetCompanyId,
      targetStoreId,
      entityType: 'UserSession',
      entityId: cleanId,
      reason: `Super Admin force-revoked active session for ${targetUser.email} (IP: ${tokenRow?.ipAddress || targetUser.lastLoginIp || 'Unknown'})`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        targetUserId: targetUser.id,
        targetUserEmail: targetUser.email,
        sessionId: cleanId,
        revokedTokens: revokedResult.count,
        newTokenVersion: updatedUser.tokenVersion,
      },
    });

    return {
      revoked: true,
      sessionId: cleanId,
      userId: targetUser.id,
      userEmail: targetUser.email,
      revokedCount: revokedResult.count,
      tokenVersion: updatedUser.tokenVersion,
    };
  }

  async forceLogoutUser(
    userId: string,
    actorUserId?: string,
    meta?: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const targetUser = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        storeUsers: { where: { isActive: true }, take: 1, include: { company: { select: { id: true, businessId: true } } } },
        memberships: { where: { isActive: true }, take: 1, select: { businessId: true } },
      },
    });
    if (!targetUser) {
      throw new NotFoundException('User not found.');
    }

    const now = new Date();
    const prevSessionId = targetUser.activeSessionId;

    const [updatedUser, revokedResult] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: targetUser.id },
        data: {
          tokenVersion: { increment: 1 },
          activeSessionId: null,
        },
        select: { tokenVersion: true },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: targetUser.id, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    const targetBusinessId =
      targetUser.storeUsers?.[0]?.company?.businessId ?? targetUser.memberships?.[0]?.businessId ?? null;
    const targetCompanyId = targetUser.storeUsers?.[0]?.company?.id ?? null;
    const targetStoreId = targetUser.storeUsers?.[0]?.storeId ?? null;

    this.realtimeEvents?.emit({
      type: 'session:revoked',
      userId: targetUser.id,
      revokedSessionId: prevSessionId,
      businessId: targetBusinessId,
      companyId: targetCompanyId,
      scopes: ['session', 'audit', 'super-admin'],
    });

    await this.writeSuperAdminSessionAuditLog({
      actorUserId,
      targetBusinessId,
      targetCompanyId,
      targetStoreId,
      entityType: 'User',
      entityId: targetUser.id,
      reason: `Super Admin force-logged out all sessions for ${targetUser.email} (${revokedResult.count} active session(s) revoked)`,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: {
        targetUserId: targetUser.id,
        targetUserEmail: targetUser.email,
        revokedTokens: revokedResult.count,
        newTokenVersion: updatedUser.tokenVersion,
      },
    });

    return {
      revoked: true,
      userId: targetUser.id,
      userEmail: targetUser.email,
      revokedCount: revokedResult.count,
      tokenVersion: updatedUser.tokenVersion,
    };
  }
}

@UseGuards(JwtAuthGuard, SuperAdminGuard)
@Controller('super-admin')
export class SuperAdminController {
  constructor(private readonly service: SuperAdminService) {}

  @Get('overview')
  overview() {
    return this.service.getOverview();
  }

  @Get('sessions')
  listSessions(
    @Req() req: { user?: { id?: string } },
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('companyId') companyId?: string,
  ) {
    return this.service.listPlatformActiveSessions(req.user?.id, { search, role, companyId });
  }

  @Delete('sessions/:sessionId')
  revokeSession(
    @Param('sessionId') sessionId: string,
    @Req() req: ClientIpRequestLike & { user?: { id?: string } },
  ) {
    const ua = req.headers?.['user-agent'];
    return this.service.revokePlatformSession(sessionId, req.user?.id, {
      ipAddress: getClientIp(req),
      userAgent: typeof ua === 'string' ? ua : Array.isArray(ua) ? ua[0] : null,
    });
  }

  @Post('sessions/:sessionId/revoke')
  revokeSessionPost(
    @Param('sessionId') sessionId: string,
    @Req() req: ClientIpRequestLike & { user?: { id?: string } },
  ) {
    const ua = req.headers?.['user-agent'];
    return this.service.revokePlatformSession(sessionId, req.user?.id, {
      ipAddress: getClientIp(req),
      userAgent: typeof ua === 'string' ? ua : Array.isArray(ua) ? ua[0] : null,
    });
  }

  @Post('users/:userId/force-logout')
  forceLogoutUser(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: ClientIpRequestLike & { user?: { id?: string } },
  ) {
    const ua = req.headers?.['user-agent'];
    return this.service.forceLogoutUser(userId, req.user?.id, {
      ipAddress: getClientIp(req),
      userAgent: typeof ua === 'string' ? ua : Array.isArray(ua) ? ua[0] : null,
    });
  }

  @Get('plans')
  listPlans() {
    return this.service.ensurePlanConfigs();
  }

  @Patch('plans/:tier')
  updatePlan(@Param('tier') tier: string, @Body() body: AdminUpdatePlanConfigDto) {
    return this.service.updatePlanConfig(tier, body);
  }

  @Patch('companies/:id/plan')
  updateCompanyPlan(@Param('id', ParseUUIDPipe) id: string, @Body() body: AdminUpdateCompanyPlanDto) {
    return this.service.updateCompanyPlan(id, body);
  }

  @Patch('companies/:id/limits')
  updateCompanyLimits(@Param('id', ParseUUIDPipe) id: string, @Body() body: AdminUpdateCompanyLimitsDto) {
    return this.service.updateCompanyLimits(id, body);
  }

  @Get('tenants/:tenantId/subscription')
  getTenantSubscription(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.service.getTenantSubscription(tenantId);
  }

  @Put('tenants/:tenantId/subscription/custom')
  putTenantCustomSubscription(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() body: UpsertCustomSubscriptionDto,
    @Req() req: ClientIpRequestLike & { user?: { id?: string } },
  ) {
    const ua = req.headers?.['user-agent'];
    return this.service.upsertTenantCustomSubscription(tenantId, body, req.user?.id, {
      ipAddress: getClientIp(req),
      userAgent: typeof ua === 'string' ? ua : Array.isArray(ua) ? ua[0] : null,
    });
  }

  @Patch('tenants/:tenantId/subscription/custom')
  patchTenantCustomSubscription(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() body: UpsertCustomSubscriptionDto,
    @Req() req: ClientIpRequestLike & { user?: { id?: string } },
  ) {
    const ua = req.headers?.['user-agent'];
    return this.service.upsertTenantCustomSubscription(tenantId, body, req.user?.id, {
      ipAddress: getClientIp(req),
      userAgent: typeof ua === 'string' ? ua : Array.isArray(ua) ? ua[0] : null,
    });
  }

  @Delete('tenants/:tenantId/subscription/custom')
  deleteTenantCustomSubscription(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Req() req: ClientIpRequestLike & { user?: { id?: string } },
  ) {
    const ua = req.headers?.['user-agent'];
    return this.service.deleteTenantCustomSubscription(tenantId, req.user?.id, {
      ipAddress: getClientIp(req),
      userAgent: typeof ua === 'string' ? ua : Array.isArray(ua) ? ua[0] : null,
    });
  }

  @Patch('companies/:id/status')
  updateCompanyStatus(@Param('id', ParseUUIDPipe) id: string, @Body() body: AdminUpdateCompanyStatusDto) {
    return this.service.updateCompanyStatus(id, body);
  }

  @Delete('companies/:id')
  deleteCompany(@Param('id', ParseUUIDPipe) id: string, @Body() body: AdminDeleteCompanyDto) {
    return this.service.deleteCompany(id, body?.confirmText || '');
  }

  @Patch('stores/:storeId/status')
  updateStoreStatus(@Param('storeId', ParseUUIDPipe) storeId: string, @Body() body: AdminUpdateStoreStatusDto) {
    return this.service.updateStoreStatus(storeId, body.isActive);
  }

  @Delete('stores/:storeId')
  deleteStore(@Param('storeId', ParseUUIDPipe) storeId: string) {
    return this.service.deleteStore(storeId);
  }

  @Get('payment-settings')
  getPaymentSettings() {
    return this.service.getPaymentSettings();
  }

  @Patch('payment-settings')
  updatePaymentSettings(@Body() body: AdminUpdatePaymentSettingsDto) {
    return this.service.updatePaymentSettings(body);
  }

  @Get('payment-accounts')
  listPaymentAccounts() {
    return this.service.listPaymentAccounts();
  }

  @Post('payment-accounts')
  createPaymentAccount(
    @Body() body: CreatePlatformPaymentAccountDto,
    @Req() req: ClientIpRequestLike & { user?: { id?: string } },
  ) {
    const ua = req.headers?.['user-agent'];
    return this.service.createPaymentAccount(body, req.user?.id, {
      ipAddress: getClientIp(req),
      userAgent: typeof ua === 'string' ? ua : Array.isArray(ua) ? ua[0] : null,
    });
  }

  @Patch('payment-accounts/:id')
  updatePaymentAccount(
    @Param('id') id: string,
    @Body() body: UpdatePlatformPaymentAccountDto,
    @Req() req: ClientIpRequestLike & { user?: { id?: string } },
  ) {
    const ua = req.headers?.['user-agent'];
    return this.service.updatePaymentAccount(id, body, req.user?.id, {
      ipAddress: getClientIp(req),
      userAgent: typeof ua === 'string' ? ua : Array.isArray(ua) ? ua[0] : null,
    });
  }

  @Delete('payment-accounts/:id')
  deletePaymentAccount(
    @Param('id') id: string,
    @Req() req: ClientIpRequestLike & { user?: { id?: string } },
  ) {
    const ua = req.headers?.['user-agent'];
    return this.service.deletePaymentAccount(id, req.user?.id, {
      ipAddress: getClientIp(req),
      userAgent: typeof ua === 'string' ? ua : Array.isArray(ua) ? ua[0] : null,
    });
  }

  @Get('payment-requests')
  listPaymentRequests() {
    return this.service.listPaymentRequests();
  }

  @Post('payment-requests/:id/approve')
  approvePayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: { id: string } },
  ) {
    return this.service.approvePaymentRequest(id, req.user.id);
  }

  @Post('payment-requests/:id/reject')
  rejectPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: { id: string } },
    @Body() body: AdminRejectPaymentDto,
  ) {
    return this.service.rejectPaymentRequest(id, req.user.id, body.rejectionReason);
  }

  @Get('dharix-managers')
  listDharixManagers() {
    return this.service.listDharixManagers();
  }

  @Post('dharix-managers')
  createDharixManager(
    @Req() req: { user: { id: string } },
    @Body() body: CreateDharixManagerDto,
  ) {
    return this.service.createDharixManager(req.user.id, body);
  }

  @Post('dharix-managers/:id/assign')
  assignCompanyToManager(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: { id: string } },
    @Body() body: AssignCompanyToManagerDto,
  ) {
    return this.service.assignCompanyToDharixManager(id, body.companyId, req.user.id);
  }

  @Delete('dharix-managers/:id/companies/:companyId')
  revokeCompanyFromManager(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('companyId', ParseUUIDPipe) companyId: string,
  ) {
    return this.service.revokeCompanyFromDharixManager(id, companyId);
  }

  @Patch('dharix-managers/:id')
  updateDharixManager(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AdminUpdateDharixManagerDto,
  ) {
    return this.service.updateDharixManager(id, body);
  }

  @Delete('dharix-managers/:id')
  deleteDharixManager(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteDharixManager(id);
  }

  @Get('audit-logs')
  listAuditLogs(
    @Query('action') action?: string,
    @Query('companyId') companyId?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listPlatformAuditLogs({
      action,
      companyId,
      search,
      limit: limit ? Number(limit) : undefined,
    });
  }
}

@UseGuards(JwtAuthGuard, DharixManagerGuard)
@Controller('manager-admin')
export class ManagerAdminController {
  constructor(private readonly service: SuperAdminService) {}

  @Get('companies')
  listAssigned(@Req() req: { user: { id: string }; isSuperAdmin?: boolean }) {
    return this.service.listAssignedCompaniesForManager(req.user.id, req.isSuperAdmin);
  }

  @Get('companies/:companyId/staff-ids')
  listCompanyStaff(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
  ) {
    return this.service.getCompanyStaffIdsForManager(req.user.id, companyId, req.isSuperAdmin);
  }

  @Get('companies/:companyId/users')
  listCompanyUsersAlias(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
  ) {
    return this.service.getCompanyStaffIdsForManager(req.user.id, companyId, req.isSuperAdmin);
  }

  @Get('companies/:companyId/branches')
  listCompanyBranches(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
  ) {
    return this.service.getCompanyBranchesForManager(req.user.id, companyId, req.isSuperAdmin);
  }

  @Post('companies/:companyId/branches')
  createCompanyBranch(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
    @Body() body: ManagerCreateBranchDto,
  ) {
    return this.service.createCompanyBranchForManager(req.user.id, companyId, body, req.isSuperAdmin);
  }

  @Patch('companies/:companyId/branches/:storeId')
  updateCompanyBranch(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
    @Body() body: ManagerUpdateBranchDto,
  ) {
    return this.service.updateCompanyBranchForManager(req.user.id, companyId, storeId, body, req.isSuperAdmin);
  }

  @Get('companies/:companyId/tax-security')
  getCompanyTaxSecurity(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
  ) {
    return this.service.getCompanyTaxSecurityForManager(req.user.id, companyId, req.isSuperAdmin);
  }

  @Patch('companies/:companyId/tax-security')
  updateCompanyTaxSecurity(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
    @Body() body: ManagerUpdateTaxSecurityDto,
  ) {
    return this.service.updateCompanyTaxSecurityForManager(req.user.id, companyId, body, req.isSuperAdmin);
  }

  @Post('companies/:companyId/staff-ids')
  createCompanyStaff(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
    @Body() body: ManagerCreateStaffIdDto,
  ) {
    return this.service.createCompanyStaffIdForManager(req.user.id, companyId, body, req.isSuperAdmin);
  }

  @Patch('companies/:companyId/staff-ids/:storeUserId')
  updateCompanyStaff(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Param('storeUserId', ParseUUIDPipe) storeUserId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
    @Body() body: ManagerUpdateStaffIdDto,
  ) {
    return this.service.updateCompanyStaffIdForManager(req.user.id, companyId, storeUserId, body, req.isSuperAdmin);
  }

  @Get('companies/:companyId/health')
  getCompanyHealth(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
  ) {
    return this.service.getCompanyHealthForManager(req.user.id, companyId, req.isSuperAdmin);
  }

  @Post('companies/:companyId/extend-trial')
  extendTrial(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Req() req: { user: { id: string }; isSuperAdmin?: boolean },
    @Body() body: { days?: number },
  ) {
    return this.service.extendTrialForAssignedCompany(req.user.id, companyId, Number(body?.days || 3), req.isSuperAdmin);
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [SuperAdminController, ManagerAdminController],
  providers: [SuperAdminGuard, DharixManagerGuard, SuperAdminService],
  exports: [SuperAdminGuard, DharixManagerGuard, SuperAdminService],
})
export class SuperAdminModule {}
