import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

export class UpdateLoyaltyConfigDto {
  @IsOptional() @IsBoolean() isEnabled?: boolean;
  @IsOptional() @IsNumber() @Min(1) earnSpendUnitPkr?: number;
  @IsOptional() @IsNumber() @Min(0) earnPointsPerUnit?: number;
  @IsOptional() @IsNumber() @Min(0.01) redeemPointValuePkr?: number;
  @IsOptional() @IsInt() @Min(0) minPointsToRedeem?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) maxRedeemPercentOfBill?: number;
  @IsOptional() @IsBoolean() excludeTaxFromPointsCalc?: boolean;
  @IsOptional() @IsBoolean() allowPointsOnKhataCredit?: boolean;
  @IsOptional() @IsInt() @Min(1) silverTierPoints?: number;
  @IsOptional() @IsInt() @Min(1) goldTierPoints?: number;
}

export class AdjustCustomerLoyaltyDto {
  @IsInt() pointsDelta!: number;
  @IsOptional() @IsString() notes?: string;
}

export class CreatePromoCouponDto {
  @IsString() code!: string;
  @IsString() title!: string;
  @IsIn(['PERCENTAGE', 'FIXED_AMOUNT']) discountType!: 'PERCENTAGE' | 'FIXED_AMOUNT';
  @IsNumber() @Min(0.01) discountValue!: number;
  @IsOptional() @IsNumber() @Min(0) minCartSubtotalPkr?: number;
  @IsOptional() @IsNumber() @Min(0) maxDiscountCapPkr?: number | null;
  @IsOptional() @IsString() applicableDepartmentId?: string | null;
  @IsOptional() @IsString() applicableCollectionId?: string | null;
  @IsOptional() @IsString() validFrom?: string | null;
  @IsOptional() @IsString() validUntil?: string | null;
  @IsOptional() @IsInt() @Min(1) totalUsageLimit?: number | null;
  @IsOptional() @IsInt() @Min(1) perCustomerLimit?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdatePromoCouponDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsIn(['PERCENTAGE', 'FIXED_AMOUNT']) discountType?: 'PERCENTAGE' | 'FIXED_AMOUNT';
  @IsOptional() @IsNumber() @Min(0.01) discountValue?: number;
  @IsOptional() @IsNumber() @Min(0) minCartSubtotalPkr?: number;
  @IsOptional() @IsNumber() @Min(0) maxDiscountCapPkr?: number | null;
  @IsOptional() @IsString() applicableDepartmentId?: string | null;
  @IsOptional() @IsString() applicableCollectionId?: string | null;
  @IsOptional() @IsString() validFrom?: string | null;
  @IsOptional() @IsString() validUntil?: string | null;
  @IsOptional() @IsInt() @Min(1) totalUsageLimit?: number | null;
  @IsOptional() @IsInt() @Min(1) perCustomerLimit?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ValidateCouponItemDto {
  @IsString() productId!: string;
  @IsOptional() @IsString() departmentId?: string | null;
  @IsOptional() @IsString() collectionId?: string | null;
  @IsNumber() @Min(0) lineSubtotal!: number;
}

export class ValidatePromoCouponDto {
  @IsString() code!: string;
  @IsOptional() @IsString() customerId?: string | null;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ValidateCouponItemDto) items!: ValidateCouponItemDto[];
}

export class IssueGiftCardDto {
  @IsOptional() @IsString() cardCode?: string;
  @IsNumber() @Min(100) initialBalancePkr!: number;
  @IsOptional() @IsString() purchaserCustomerId?: string | null;
  @IsOptional() @IsString() recipientName?: string;
  @IsOptional() @IsString() recipientPhone?: string;
  @IsOptional() @IsString() expiresAt?: string | null;
  @IsOptional() @IsIn(['CASH', 'CARD', 'EASYPAISA', 'JAZZCASH', 'BANK_RAAST']) paymentMethod?: string;
  @IsOptional() @IsString() notes?: string;
}

export class VoidGiftCardDto {
  @IsOptional() @IsString() reason?: string;
}

type ScopedLoyaltyReq = {
  tenant: { id: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  user: { id: string; isSuperAdmin?: boolean; isDharixManager?: boolean };
  storeUser?: { role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON'; storeId?: string | null } | null;
};

export type LoyaltyActorScope = {
  companyId?: string;
  activeStoreId?: string;
  storeRole?: string;
  assignedStoreId?: string | null;
  isSuperAdmin?: boolean;
  isDharixManager?: boolean;
};

export function computeLoyaltyTier(
  lifetimePointsEarned: number,
  silverThreshold = 500,
  goldThreshold = 2000,
): 'BRONZE' | 'SILVER' | 'GOLD' {
  if (lifetimePointsEarned >= goldThreshold) return 'GOLD';
  if (lifetimePointsEarned >= silverThreshold) return 'SILVER';
  return 'BRONZE';
}

@Injectable()
export class LoyaltyPromosService {
  constructor(private readonly prisma: AppPrismaService) {}

  private assertManagerOrOwner(scope?: LoyaltyActorScope) {
    if (scope?.isSuperAdmin || scope?.isDharixManager) return;
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }
  }

  private async resolveCompanyId(businessId: string, providedCompanyId?: string): Promise<string> {
    if (providedCompanyId) return providedCompanyId;
    const company = await this.prisma.company.findUnique({
      where: { businessId },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Company context not found');
    return company.id;
  }

  async ensureConfigInTx(tx: Prisma.TransactionClient | AppPrismaService, companyId: string) {
    const existing = await tx.loyaltyProgramConfig.findUnique({ where: { companyId } });
    if (existing) return existing;
    return tx.loyaltyProgramConfig.create({
      data: {
        companyId,
        isEnabled: true,
        earnSpendUnitPkr: 100,
        earnPointsPerUnit: 1,
        redeemPointValuePkr: 1,
        minPointsToRedeem: 50,
        maxRedeemPercentOfBill: 50,
        excludeTaxFromPointsCalc: true,
        allowPointsOnKhataCredit: false,
        silverTierPoints: 500,
        goldTierPoints: 2000,
      },
    });
  }

  private serializeConfig(cfg: {
    id: string;
    companyId: string;
    isEnabled: boolean;
    earnSpendUnitPkr: Prisma.Decimal | number;
    earnPointsPerUnit: Prisma.Decimal | number;
    redeemPointValuePkr: Prisma.Decimal | number;
    minPointsToRedeem: number;
    maxRedeemPercentOfBill: Prisma.Decimal | number;
    excludeTaxFromPointsCalc: boolean;
    allowPointsOnKhataCredit: boolean;
    silverTierPoints: number;
    goldTierPoints: number;
  }) {
    return {
      ...cfg,
      earnSpendUnitPkr: Number(cfg.earnSpendUnitPkr),
      earnPointsPerUnit: Number(cfg.earnPointsPerUnit),
      redeemPointValuePkr: Number(cfg.redeemPointValuePkr),
      maxRedeemPercentOfBill: Number(cfg.maxRedeemPercentOfBill),
    };
  }

  async getConfig(businessId: string, scope?: LoyaltyActorScope) {
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const cfg = await this.ensureConfigInTx(this.prisma, companyId);
    return this.serializeConfig(cfg);
  }

  async updateConfig(businessId: string, data: UpdateLoyaltyConfigDto, scope?: LoyaltyActorScope) {
    this.assertManagerOrOwner(scope);
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    await this.ensureConfigInTx(this.prisma, companyId);
    const updated = await this.prisma.loyaltyProgramConfig.update({
      where: { companyId },
      data: {
        ...(data.isEnabled !== undefined ? { isEnabled: data.isEnabled } : {}),
        ...(data.earnSpendUnitPkr !== undefined ? { earnSpendUnitPkr: data.earnSpendUnitPkr } : {}),
        ...(data.earnPointsPerUnit !== undefined ? { earnPointsPerUnit: data.earnPointsPerUnit } : {}),
        ...(data.redeemPointValuePkr !== undefined ? { redeemPointValuePkr: data.redeemPointValuePkr } : {}),
        ...(data.minPointsToRedeem !== undefined ? { minPointsToRedeem: data.minPointsToRedeem } : {}),
        ...(data.maxRedeemPercentOfBill !== undefined ? { maxRedeemPercentOfBill: data.maxRedeemPercentOfBill } : {}),
        ...(data.excludeTaxFromPointsCalc !== undefined ? { excludeTaxFromPointsCalc: data.excludeTaxFromPointsCalc } : {}),
        ...(data.allowPointsOnKhataCredit !== undefined ? { allowPointsOnKhataCredit: data.allowPointsOnKhataCredit } : {}),
        ...(data.silverTierPoints !== undefined ? { silverTierPoints: data.silverTierPoints } : {}),
        ...(data.goldTierPoints !== undefined ? { goldTierPoints: data.goldTierPoints } : {}),
      },
    });
    return this.serializeConfig(updated);
  }

  async getSummary(businessId: string, scope?: LoyaltyActorScope) {
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const cfg = await this.ensureConfigInTx(this.prisma, companyId);
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [
      customersAgg,
      monthRedemptions,
      activeCouponsCount,
      couponRedemptions,
      giftCards,
    ] = await Promise.all([
      this.prisma.customer.aggregate({
        where: { businessId, isActive: true },
        _sum: { loyaltyPointsBalance: true, lifetimePointsEarned: true },
      }),
      this.prisma.loyaltyLedgerEntry.aggregate({
        where: {
          companyId,
          entryType: 'REDEEMED_AT_POS',
          createdAt: { gte: startOfMonth },
        },
        _sum: { pointsDelta: true },
      }),
      this.prisma.promoCoupon.count({
        where: {
          companyId,
          isActive: true,
          OR: [{ validUntil: null }, { validUntil: { gte: new Date() } }],
        },
      }),
      this.prisma.couponRedemption.findMany({
        where: { companyId },
        include: { sale: { select: { total: true } } },
      }),
      this.prisma.giftCard.findMany({
        where: { companyId, status: 'ACTIVE' },
        select: { currentBalancePkr: true },
      }),
    ]);

    const totalActivePointsIssued = Number(customersAgg._sum.loyaltyPointsBalance ?? 0);
    const pointsRedeemedThisMonth = Math.abs(Number(monthRedemptions._sum.pointsDelta ?? 0));
    const pointsRedeemedValuePkr = Number((pointsRedeemedThisMonth * Number(cfg.redeemPointValuePkr)).toFixed(2));
    const couponDrivenSalesPkr = couponRedemptions.reduce((acc, r) => acc + Number(r.sale?.total ?? 0), 0);
    const totalCouponDiscountPkr = couponRedemptions.reduce((acc, r) => acc + Number(r.discountAppliedPkr ?? 0), 0);
    const totalGiftCardLiabilityPkr = giftCards.reduce((acc, g) => acc + Number(g.currentBalancePkr ?? 0), 0);

    return {
      totalActivePointsIssued,
      lifetimePointsEarned: Number(customersAgg._sum.lifetimePointsEarned ?? 0),
      pointsRedeemedThisMonth,
      pointsRedeemedValuePkr,
      activeCouponsCount,
      couponDrivenSalesPkr: Number(couponDrivenSalesPkr.toFixed(2)),
      totalCouponDiscountPkr: Number(totalCouponDiscountPkr.toFixed(2)),
      activeGiftCardsCount: giftCards.length,
      totalGiftCardLiabilityPkr: Number(totalGiftCardLiabilityPkr.toFixed(2)),
      config: this.serializeConfig(cfg),
    };
  }

  async getCustomerLoyalty(businessId: string, customerId: string, scope?: LoyaltyActorScope) {
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, businessId },
      select: {
        id: true,
        name: true,
        phone: true,
        loyaltyPointsBalance: true,
        lifetimePointsEarned: true,
        loyaltyTier: true,
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const cfg = await this.ensureConfigInTx(this.prisma, companyId);
    const entries = await this.prisma.loyaltyLedgerEntry.findMany({
      where: { companyId, customerId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        store: { select: { id: true, name: true, city: true } },
        sale: { select: { id: true, saleNumber: true, total: true } },
        saleReturn: { select: { id: true, returnReceiptNumber: true } },
      },
    });

    const redeemValuePkr = Number((customer.loyaltyPointsBalance * Number(cfg.redeemPointValuePkr)).toFixed(2));

    return {
      customer,
      redeemValuePkr,
      config: this.serializeConfig(cfg),
      entries,
    };
  }

  async adjustCustomerLoyalty(
    businessId: string,
    customerId: string,
    data: AdjustCustomerLoyaltyDto,
    scope?: LoyaltyActorScope,
  ) {
    this.assertManagerOrOwner(scope);
    if (!data.pointsDelta || data.pointsDelta === 0) {
      throw new BadRequestException('Points adjustment delta must be non-zero');
    }
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const cfg = await this.ensureConfigInTx(this.prisma, companyId);

    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({ where: { id: customerId, businessId } });
      if (!customer) throw new NotFoundException('Customer not found');

      const nextBalance = Math.max(0, customer.loyaltyPointsBalance + data.pointsDelta);
      const nextLifetime =
        data.pointsDelta > 0 ? customer.lifetimePointsEarned + data.pointsDelta : customer.lifetimePointsEarned;
      const nextTier = computeLoyaltyTier(nextLifetime, cfg.silverTierPoints, cfg.goldTierPoints);

      const updated = await tx.customer.update({
        where: { id: customer.id },
        data: {
          loyaltyPointsBalance: nextBalance,
          lifetimePointsEarned: nextLifetime,
          loyaltyTier: nextTier,
        },
      });

      const entry = await tx.loyaltyLedgerEntry.create({
        data: {
          companyId,
          storeId: scope?.activeStoreId || scope?.assignedStoreId || null,
          customerId: customer.id,
          entryType: 'MANUAL_ADJUSTMENT',
          pointsDelta: nextBalance - customer.loyaltyPointsBalance,
          balanceAfter: nextBalance,
          notes: data.notes?.trim() || 'Manual manager points adjustment',
        },
      });

      return {
        customer: {
          id: updated.id,
          name: updated.name,
          loyaltyPointsBalance: updated.loyaltyPointsBalance,
          lifetimePointsEarned: updated.lifetimePointsEarned,
          loyaltyTier: updated.loyaltyTier,
        },
        entry,
      };
    });
  }

  // ===================== PROMO COUPONS =====================

  async listCoupons(businessId: string, scope?: LoyaltyActorScope) {
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const coupons = await this.prisma.promoCoupon.findMany({
      where: { companyId },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
      include: {
        applicableDepartment: { select: { id: true, name: true } },
        applicableCollection: { select: { id: true, name: true } },
        _count: { select: { redemptions: true } },
      },
    });
    return coupons.map((c) => ({
      ...c,
      discountValue: Number(c.discountValue),
      minCartSubtotalPkr: Number(c.minCartSubtotalPkr),
      maxDiscountCapPkr: c.maxDiscountCapPkr !== null ? Number(c.maxDiscountCapPkr) : null,
    }));
  }

  async createCoupon(businessId: string, data: CreatePromoCouponDto, scope?: LoyaltyActorScope) {
    this.assertManagerOrOwner(scope);
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const code = data.code.trim().toUpperCase().replace(/\s+/g, '');
    if (!code || code.length < 3) {
      throw new BadRequestException('Coupon code must be at least 3 characters');
    }
    if (data.discountType === 'PERCENTAGE' && data.discountValue > 100) {
      throw new BadRequestException('Percentage discount cannot exceed 100%');
    }

    const exists = await this.prisma.promoCoupon.findUnique({
      where: { companyId_code: { companyId, code } },
    });
    if (exists) {
      throw new BadRequestException(`Coupon code "${code}" already exists`);
    }

    const created = await this.prisma.promoCoupon.create({
      data: {
        companyId,
        code,
        title: data.title.trim(),
        discountType: data.discountType,
        discountValue: data.discountValue,
        minCartSubtotalPkr: data.minCartSubtotalPkr ?? 0,
        maxDiscountCapPkr: data.maxDiscountCapPkr ?? null,
        applicableDepartmentId: data.applicableDepartmentId || null,
        applicableCollectionId: data.applicableCollectionId || null,
        validFrom: data.validFrom ? new Date(data.validFrom) : null,
        validUntil: data.validUntil ? new Date(data.validUntil) : null,
        totalUsageLimit: data.totalUsageLimit ?? null,
        perCustomerLimit: data.perCustomerLimit ?? 1,
        isActive: data.isActive ?? true,
      },
      include: {
        applicableDepartment: { select: { id: true, name: true } },
        applicableCollection: { select: { id: true, name: true } },
      },
    });

    return {
      ...created,
      discountValue: Number(created.discountValue),
      minCartSubtotalPkr: Number(created.minCartSubtotalPkr),
      maxDiscountCapPkr: created.maxDiscountCapPkr !== null ? Number(created.maxDiscountCapPkr) : null,
    };
  }

  async updateCoupon(businessId: string, id: string, data: UpdatePromoCouponDto, scope?: LoyaltyActorScope) {
    this.assertManagerOrOwner(scope);
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const existing = await this.prisma.promoCoupon.findFirst({ where: { id, companyId } });
    if (!existing) throw new NotFoundException('Promo coupon not found');

    const updated = await this.prisma.promoCoupon.update({
      where: { id: existing.id },
      data: {
        ...(data.title !== undefined ? { title: data.title.trim() } : {}),
        ...(data.discountType !== undefined ? { discountType: data.discountType } : {}),
        ...(data.discountValue !== undefined ? { discountValue: data.discountValue } : {}),
        ...(data.minCartSubtotalPkr !== undefined ? { minCartSubtotalPkr: data.minCartSubtotalPkr } : {}),
        ...(data.maxDiscountCapPkr !== undefined ? { maxDiscountCapPkr: data.maxDiscountCapPkr } : {}),
        ...(data.applicableDepartmentId !== undefined
          ? { applicableDepartmentId: data.applicableDepartmentId || null }
          : {}),
        ...(data.applicableCollectionId !== undefined
          ? { applicableCollectionId: data.applicableCollectionId || null }
          : {}),
        ...(data.validFrom !== undefined ? { validFrom: data.validFrom ? new Date(data.validFrom) : null } : {}),
        ...(data.validUntil !== undefined ? { validUntil: data.validUntil ? new Date(data.validUntil) : null } : {}),
        ...(data.totalUsageLimit !== undefined ? { totalUsageLimit: data.totalUsageLimit } : {}),
        ...(data.perCustomerLimit !== undefined ? { perCustomerLimit: data.perCustomerLimit } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
      include: {
        applicableDepartment: { select: { id: true, name: true } },
        applicableCollection: { select: { id: true, name: true } },
      },
    });

    return {
      ...updated,
      discountValue: Number(updated.discountValue),
      minCartSubtotalPkr: Number(updated.minCartSubtotalPkr),
      maxDiscountCapPkr: updated.maxDiscountCapPkr !== null ? Number(updated.maxDiscountCapPkr) : null,
    };
  }

  async deleteCoupon(businessId: string, id: string, scope?: LoyaltyActorScope) {
    this.assertManagerOrOwner(scope);
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const existing = await this.prisma.promoCoupon.findFirst({ where: { id, companyId } });
    if (!existing) throw new NotFoundException('Promo coupon not found');

    if (existing.timesUsed > 0) {
      await this.prisma.promoCoupon.update({ where: { id: existing.id }, data: { isActive: false } });
      return { deactivated: true, id: existing.id };
    }
    await this.prisma.promoCoupon.delete({ where: { id: existing.id } });
    return { deleted: true, id: existing.id };
  }

  async validateCouponInTx(
    tx: Prisma.TransactionClient | AppPrismaService,
    companyId: string,
    codeRaw: string,
    customerId: string | null | undefined,
    items: Array<{ productId: string; departmentId?: string | null; collectionId?: string | null; lineSubtotal: number }>,
  ) {
    const code = codeRaw.trim().toUpperCase();
    if (!code) throw new BadRequestException('Coupon code is required');

    const coupon = await tx.promoCoupon.findUnique({
      where: { companyId_code: { companyId, code } },
      include: {
        applicableDepartment: { select: { id: true, name: true } },
        applicableCollection: { select: { id: true, name: true } },
      },
    });
    if (!coupon) throw new BadRequestException(`Coupon "${code}" does not exist`);
    if (!coupon.isActive) throw new BadRequestException(`Coupon "${code}" is currently inactive`);

    const now = new Date();
    if (coupon.validFrom && now < coupon.validFrom) {
      throw new BadRequestException(`Coupon "${code}" is not valid yet`);
    }
    if (coupon.validUntil && now > coupon.validUntil) {
      throw new BadRequestException(`Coupon "${code}" has expired`);
    }
    if (coupon.totalUsageLimit !== null && coupon.timesUsed >= coupon.totalUsageLimit) {
      throw new BadRequestException(`Coupon "${code}" has reached its maximum usage limit`);
    }
    if (customerId && coupon.perCustomerLimit > 0) {
      const usedByCust = await tx.couponRedemption.count({
        where: { couponId: coupon.id, customerId },
      });
      if (usedByCust >= coupon.perCustomerLimit) {
        throw new BadRequestException(`Customer has already used coupon "${code}" the maximum allowed times`);
      }
    }

    // Resolve product department/collection if not passed in item metadata
    const productIds = Array.from(new Set(items.map((i) => i.productId).filter(Boolean)));
    const prodMetaMap = new Map<string, { departmentId: string | null; collectionId: string | null }>();
    if (productIds.length > 0 && (coupon.applicableDepartmentId || coupon.applicableCollectionId)) {
      const prods = await tx.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, departmentId: true, collectionId: true },
      });
      for (const p of prods) {
        prodMetaMap.set(p.id, { departmentId: p.departmentId, collectionId: p.collectionId });
      }
    }

    const totalCartSubtotal = items.reduce((acc, i) => acc + Number(i.lineSubtotal || 0), 0);
    const eligibleSubtotal = items.reduce((acc, i) => {
      const meta = prodMetaMap.get(i.productId);
      const deptId = i.departmentId ?? meta?.departmentId ?? null;
      const colId = i.collectionId ?? meta?.collectionId ?? null;
      if (coupon.applicableDepartmentId && deptId !== coupon.applicableDepartmentId) return acc;
      if (coupon.applicableCollectionId && colId !== coupon.applicableCollectionId) return acc;
      return acc + Number(i.lineSubtotal || 0);
    }, 0);

    if (eligibleSubtotal <= 0) {
      const scopeName =
        coupon.applicableCollection?.name || coupon.applicableDepartment?.name || 'required category';
      throw new BadRequestException(`Coupon "${code}" only applies to items in "${scopeName}"`);
    }

    const minSpend = Number(coupon.minCartSubtotalPkr ?? 0);
    if (totalCartSubtotal < minSpend) {
      throw new BadRequestException(
        `Coupon "${code}" requires a minimum cart subtotal of Rs. ${minSpend.toLocaleString()}`,
      );
    }

    let rawDiscount =
      coupon.discountType === 'PERCENTAGE'
        ? (eligibleSubtotal * Number(coupon.discountValue)) / 100
        : Number(coupon.discountValue);

    if (coupon.maxDiscountCapPkr !== null && rawDiscount > Number(coupon.maxDiscountCapPkr)) {
      rawDiscount = Number(coupon.maxDiscountCapPkr);
    }
    const discountAmountPkr = Number(Math.min(eligibleSubtotal, Math.max(0, rawDiscount)).toFixed(2));

    return {
      valid: true,
      coupon: {
        id: coupon.id,
        code: coupon.code,
        title: coupon.title,
        discountType: coupon.discountType,
        discountValue: Number(coupon.discountValue),
        maxDiscountCapPkr: coupon.maxDiscountCapPkr !== null ? Number(coupon.maxDiscountCapPkr) : null,
        applicableDepartmentName: coupon.applicableDepartment?.name ?? null,
        applicableCollectionName: coupon.applicableCollection?.name ?? null,
      },
      eligibleSubtotalPkr: Number(eligibleSubtotal.toFixed(2)),
      discountAmountPkr,
    };
  }

  async validateCoupon(businessId: string, data: ValidatePromoCouponDto, scope?: LoyaltyActorScope) {
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    return this.validateCouponInTx(this.prisma, companyId, data.code, data.customerId, data.items);
  }

  // ===================== STORE GIFT CARDS =====================

  private generateGiftCardCode(): string {
    const p1 = String(randomInt(1000, 9999));
    const p2 = String(randomInt(1000, 9999));
    return `GC-${p1}-${p2}`;
  }

  async listGiftCards(
    businessId: string,
    scope?: LoyaltyActorScope,
    filters?: { search?: string; status?: string },
  ) {
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const search = filters?.search?.trim();

    const cards = await this.prisma.giftCard.findMany({
      where: {
        companyId,
        ...(filters?.status && filters.status !== 'ALL' ? { status: filters.status } : {}),
        ...(search
          ? {
              OR: [
                { cardCode: { contains: search, mode: 'insensitive' } },
                { recipientName: { contains: search, mode: 'insensitive' } },
                { recipientPhone: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        issuedStore: { select: { id: true, name: true, displayName: true, city: true } },
        issuedBy: { select: { id: true, name: true } },
        purchaserCustomer: { select: { id: true, name: true, phone: true } },
        _count: { select: { transactions: true } },
      },
    });

    return cards.map((c) => ({
      ...c,
      initialBalancePkr: Number(c.initialBalancePkr),
      currentBalancePkr: Number(c.currentBalancePkr),
    }));
  }

  async lookupGiftCard(businessId: string, rawCode: string, scope?: LoyaltyActorScope) {
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const cardCode = rawCode.trim().toUpperCase();
    if (!cardCode) throw new BadRequestException('Gift card code is required');

    const card = await this.prisma.giftCard.findUnique({
      where: { companyId_cardCode: { companyId, cardCode } },
      include: {
        issuedStore: { select: { id: true, name: true, displayName: true, city: true } },
        transactions: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: {
            store: { select: { id: true, name: true } },
            sale: { select: { id: true, saleNumber: true } },
          },
        },
      },
    });
    if (!card) throw new NotFoundException(`Gift card "${cardCode}" not found`);

    const now = new Date();
    let effectiveStatus = card.status;
    if (effectiveStatus === 'ACTIVE' && card.expiresAt && now > card.expiresAt) {
      effectiveStatus = 'EXPIRED';
    }
    if (effectiveStatus === 'ACTIVE' && Number(card.currentBalancePkr) <= 0) {
      effectiveStatus = 'DEPLETED';
    }

    return {
      ...card,
      status: effectiveStatus,
      initialBalancePkr: Number(card.initialBalancePkr),
      currentBalancePkr: Number(card.currentBalancePkr),
      isRedeemable: effectiveStatus === 'ACTIVE' && Number(card.currentBalancePkr) > 0,
      transactions: card.transactions.map((t) => ({
        ...t,
        amountPkr: Number(t.amountPkr),
        balanceAfterPkr: Number(t.balanceAfterPkr),
      })),
    };
  }

  async getGiftCardHistory(businessId: string, id: string, scope?: LoyaltyActorScope) {
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const card = await this.prisma.giftCard.findFirst({
      where: { id, companyId },
      include: {
        issuedStore: { select: { id: true, name: true, displayName: true, city: true } },
        issuedBy: { select: { id: true, name: true } },
        purchaserCustomer: { select: { id: true, name: true, phone: true } },
        transactions: {
          orderBy: { createdAt: 'desc' },
          include: {
            store: { select: { id: true, name: true, displayName: true } },
            sale: { select: { id: true, saleNumber: true } },
            saleReturn: { select: { id: true, returnReceiptNumber: true } },
          },
        },
      },
    });
    if (!card) throw new NotFoundException('Gift card not found');
    return {
      ...card,
      initialBalancePkr: Number(card.initialBalancePkr),
      currentBalancePkr: Number(card.currentBalancePkr),
      transactions: card.transactions.map((t) => ({
        ...t,
        amountPkr: Number(t.amountPkr),
        balanceAfterPkr: Number(t.balanceAfterPkr),
      })),
    };
  }

  async issueGiftCard(
    businessId: string,
    userId: string,
    data: IssueGiftCardDto,
    scope?: LoyaltyActorScope,
  ) {
    // Allowed for SALESPERSON, STORE_MANAGER, and COMPANY_OWNER
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const storeId = scope?.activeStoreId || scope?.assignedStoreId || null;
    const paymentMethod = (data.paymentMethod || 'CASH').toUpperCase();

    return this.prisma.$transaction(async (tx) => {
      let cardCode = data.cardCode?.trim().toUpperCase() || '';
      if (cardCode) {
        const exists = await tx.giftCard.findUnique({
          where: { companyId_cardCode: { companyId, cardCode } },
        });
        if (exists) {
          throw new BadRequestException(`Gift card code "${cardCode}" is already issued`);
        }
      } else {
        for (let attempt = 0; attempt < 8; attempt++) {
          const candidate = this.generateGiftCardCode();
          const clash = await tx.giftCard.findUnique({
            where: { companyId_cardCode: { companyId, cardCode: candidate } },
          });
          if (!clash) {
            cardCode = candidate;
            break;
          }
        }
        if (!cardCode) cardCode = `GC-${Date.now().toString().slice(-8)}`;
      }

      // Link cash gift card sale to active open RegisterShift so drawer cash reconciles accurately
      let activeShiftId: string | null = null;
      if (paymentMethod === 'CASH') {
        const openShift = await tx.registerShift.findFirst({
          where: {
            businessId,
            ...(storeId ? { storeId } : {}),
            status: 'OPEN',
          },
          orderBy: { openedAt: 'desc' },
        });
        if (openShift) {
          activeShiftId = openShift.id;
          await tx.registerShift.update({
            where: { id: openShift.id },
            data: {
              cashSalesTotal: { increment: data.initialBalancePkr },
              expectedCash: { increment: data.initialBalancePkr },
            },
          });
        }
      }

      const created = await tx.giftCard.create({
        data: {
          companyId,
          issuedStoreId: storeId,
          cardCode,
          initialBalancePkr: data.initialBalancePkr,
          currentBalancePkr: data.initialBalancePkr,
          purchaserCustomerId: data.purchaserCustomerId || null,
          recipientName: data.recipientName?.trim() || null,
          recipientPhone: data.recipientPhone?.trim() || null,
          expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
          status: 'ACTIVE',
          issuedByUserId: userId,
          transactions: {
            create: {
              storeId,
              shiftId: activeShiftId,
              type: 'ISSUED',
              paymentMethod,
              amountPkr: data.initialBalancePkr,
              balanceAfterPkr: data.initialBalancePkr,
              notes: data.notes?.trim() || `Issued via ${paymentMethod}`,
            },
          },
        },
        include: {
          issuedStore: { select: { id: true, name: true, displayName: true, city: true, phone: true } },
          issuedBy: { select: { id: true, name: true } },
        },
      });

      return {
        ...created,
        initialBalancePkr: Number(created.initialBalancePkr),
        currentBalancePkr: Number(created.currentBalancePkr),
        shiftLinked: Boolean(activeShiftId),
      };
    });
  }

  async voidGiftCard(businessId: string, id: string, data: VoidGiftCardDto, scope?: LoyaltyActorScope) {
    this.assertManagerOrOwner(scope);
    const companyId = await this.resolveCompanyId(businessId, scope?.companyId);

    return this.prisma.$transaction(async (tx) => {
      const card = await tx.giftCard.findFirst({ where: { id, companyId } });
      if (!card) throw new NotFoundException('Gift card not found');
      if (card.status === 'VOIDED') {
        throw new BadRequestException('Gift card is already voided');
      }

      const remaining = Number(card.currentBalancePkr);
      const updated = await tx.giftCard.update({
        where: { id: card.id },
        data: { status: 'VOIDED', currentBalancePkr: 0 },
      });

      await tx.giftCardTransaction.create({
        data: {
          giftCardId: card.id,
          storeId: scope?.activeStoreId || scope?.assignedStoreId || null,
          type: 'VOIDED',
          amountPkr: remaining,
          balanceAfterPkr: 0,
          notes: data.reason?.trim() || 'Voided by manager',
        },
      });

      return {
        ...updated,
        initialBalancePkr: Number(updated.initialBalancePkr),
        currentBalancePkr: 0,
      };
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('loyalty')
export class LoyaltyPromosController {
  constructor(private readonly service: LoyaltyPromosService) {}

  private scopeOf(req: ScopedLoyaltyReq): LoyaltyActorScope {
    return {
      companyId: req.activeCompanyId,
      activeStoreId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    };
  }

  @Get('config')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  getConfig(@Req() req: ScopedLoyaltyReq) {
    return this.service.getConfig(req.tenant.id, this.scopeOf(req));
  }

  @Patch('config')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  updateConfig(@Req() req: ScopedLoyaltyReq, @Body() body: UpdateLoyaltyConfigDto) {
    return this.service.updateConfig(req.tenant.id, body, this.scopeOf(req));
  }

  @Get('summary')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  getSummary(@Req() req: ScopedLoyaltyReq) {
    return this.service.getSummary(req.tenant.id, this.scopeOf(req));
  }

  @Get('customers/:customerId')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  getCustomerLoyalty(@Req() req: ScopedLoyaltyReq, @Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.service.getCustomerLoyalty(req.tenant.id, customerId, this.scopeOf(req));
  }

  @Post('customers/:customerId/adjust')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  adjustCustomerLoyalty(
    @Req() req: ScopedLoyaltyReq,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() body: AdjustCustomerLoyaltyDto,
  ) {
    return this.service.adjustCustomerLoyalty(req.tenant.id, customerId, body, this.scopeOf(req));
  }

  @Get('coupons')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listCoupons(@Req() req: ScopedLoyaltyReq) {
    return this.service.listCoupons(req.tenant.id, this.scopeOf(req));
  }

  @Post('coupons')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  createCoupon(@Req() req: ScopedLoyaltyReq, @Body() body: CreatePromoCouponDto) {
    return this.service.createCoupon(req.tenant.id, body, this.scopeOf(req));
  }

  @Patch('coupons/:id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  updateCoupon(
    @Req() req: ScopedLoyaltyReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdatePromoCouponDto,
  ) {
    return this.service.updateCoupon(req.tenant.id, id, body, this.scopeOf(req));
  }

  @Delete('coupons/:id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  deleteCoupon(@Req() req: ScopedLoyaltyReq, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteCoupon(req.tenant.id, id, this.scopeOf(req));
  }

  @Post('coupons/validate')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  validateCoupon(@Req() req: ScopedLoyaltyReq, @Body() body: ValidatePromoCouponDto) {
    return this.service.validateCoupon(req.tenant.id, body, this.scopeOf(req));
  }

  @Get('gift-cards')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listGiftCards(
    @Req() req: ScopedLoyaltyReq,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.service.listGiftCards(req.tenant.id, this.scopeOf(req), { search, status });
  }

  @Get('gift-cards/lookup/:code')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  lookupGiftCard(@Req() req: ScopedLoyaltyReq, @Param('code') code: string) {
    return this.service.lookupGiftCard(req.tenant.id, code, this.scopeOf(req));
  }

  @Get('gift-cards/:id/history')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  giftCardHistory(@Req() req: ScopedLoyaltyReq, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getGiftCardHistory(req.tenant.id, id, this.scopeOf(req));
  }

  @Post('gift-cards')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  issueGiftCard(@Req() req: ScopedLoyaltyReq, @Body() body: IssueGiftCardDto) {
    return this.service.issueGiftCard(req.tenant.id, req.user.id, body, this.scopeOf(req));
  }

  @Post('gift-cards/:id/void')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  voidGiftCard(
    @Req() req: ScopedLoyaltyReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VoidGiftCardDto,
  ) {
    return this.service.voidGiftCard(req.tenant.id, id, body, this.scopeOf(req));
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [LoyaltyPromosController],
  providers: [LoyaltyPromosService],
  exports: [LoyaltyPromosService],
})
export class LoyaltyPromosModule {}
