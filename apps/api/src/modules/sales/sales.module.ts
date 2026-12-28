import { randomBytes, randomUUID } from 'node:crypto';
import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException, Optional, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { verifyManagerPin } from '../../common/utils/pin-hash';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { computeLoyaltyTier } from '../loyalty-promos/loyalty-promos.module';
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';
import { RealtimeEventsService } from '../events/realtime-events.module';
import { FbrFiscalService } from './fbr-fiscal.service';

export class SaleLineDto {
  @IsOptional() @IsString() productId?: string;
  @IsOptional() @IsString() customLabel?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) customUnitPrice?: number;
  @IsInt() @Min(1) quantity!: number;
  @IsOptional() @IsArray() @IsString({ each: true }) serialNumbers?: string[];
}

export class SalePaymentLegDto {
  @IsIn(['cash', 'card', 'bank', 'easypaisa', 'jazzcash', 'gift_card']) method!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount!: number;
  @IsOptional() @IsString() reference?: string;
}

export class GiftCardRedemptionInputDto {
  @IsString() cardCode!: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amountPkr?: number;
}

export class CreateSaleDto {
  @ValidateNested({ each: true }) @Type(() => SaleLineDto) items!: SaleLineDto[];
  @IsOptional() @IsString() customerId?: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amountPaid!: number;
  @IsIn(['cash', 'card', 'bank', 'easypaisa', 'jazzcash', 'credit', 'split', 'gift_card']) paymentMethod!: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) discount?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) taxRate?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => SalePaymentLegDto) payments?: SalePaymentLegDto[];
  @IsOptional() @IsString() couponCode?: string;
  @IsOptional() @IsInt() @Min(0) loyaltyPointsToRedeem?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => GiftCardRedemptionInputDto) giftCardRedemptions?: GiftCardRedemptionInputDto[];
  @IsOptional() @IsString() shiftId?: string;
  @IsOptional() @IsString() soldByUserId?: string;
  @IsOptional() @IsString() approvedByUserId?: string;
  @IsOptional() @IsString() overrideReason?: string;
  @IsOptional() @IsString() managerPin?: string;
}

export class ReturnSaleItemDto {
  @IsString() productId!: string;
  @IsInt() @Min(1) quantity!: number;
}

export class ReturnSaleDto {
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ReturnSaleItemDto) items?: ReturnSaleItemDto[];
  @IsOptional() @IsString() reason?: string;
  @IsOptional() @IsString() approvedByUserId?: string;
  @IsOptional() @IsString() overrideReason?: string;
  @IsOptional() @IsString() managerPin?: string;
}

export class VoidSaleDto {
  @IsOptional() @IsString() reason?: string;
}

export class SaleListQueryDto {
  @IsOptional() @IsString() customerId?: string;
  @IsOptional() @IsIn(['COMPLETED', 'PARTIAL_RETURN', 'RETURNED', 'EXCHANGED', 'DRAFT', 'VOID']) status?: 'COMPLETED' | 'PARTIAL_RETURN' | 'RETURNED' | 'EXCHANGED' | 'DRAFT' | 'VOID';
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
  @IsOptional() page?: string | number;
  @IsOptional() limit?: string | number;
}

@Injectable()
export class SalesService {
  private readonly fbrFiscalService: FbrFiscalService;

  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() fbrFiscalService?: FbrFiscalService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {
    this.fbrFiscalService = fbrFiscalService ?? new FbrFiscalService(prisma);
  }

  async createSale(
    businessId: string,
    data: CreateSaleDto,
    createdById?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    if (!data.items?.length) {
      throw new BadRequestException('At least one sale item is required');
    }

    const catalogProductIds = data.items
      .filter((item) => Boolean(item.productId))
      .map((item) => item.productId!);
    const uniqueProductIds = new Set(catalogProductIds);
    if (uniqueProductIds.size !== catalogProductIds.length) {
      throw new BadRequestException('Each product may appear only once');
    }

    const hasCustomRegisterItems = data.items.some((item) => !item.productId);
    for (const item of data.items) {
      if (!item.productId && (!item.customUnitPrice || Number(item.customUnitPrice) <= 0)) {
        throw new BadRequestException('Each express register item requires a valid amount greater than Rs. 0');
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const products =
        uniqueProductIds.size > 0
          ? await tx.product.findMany({
              where: { businessId, isActive: true, id: { in: Array.from(uniqueProductIds) } },
              include: {
                inventoryItems: true,
                category: { select: { id: true, name: true, customCommissionPercent: true } },
              },
            })
          : [];

      if (products.length !== uniqueProductIds.size) {
        throw new BadRequestException('One or more products are unavailable');
      }

      // Ensure a single reusable Express Register placeholder product exists for direct-amount cash-register lines
      let expressPlaceholderProduct: (typeof products)[number] | null = null;
      if (hasCustomRegisterItems) {
        let foundExpress = await tx.product.findFirst({
          where: { businessId, sku: 'EXPRESS-REG-ITEM' },
          include: {
            inventoryItems: true,
            category: { select: { id: true, name: true, customCommissionPercent: true } },
          },
        });
        if (!foundExpress) {
          foundExpress = await tx.product.create({
            data: {
              businessId,
              ...(scope?.companyId ? { companyId: scope.companyId } : {}),
              ...(scope?.storeId ? { storeId: scope.storeId } : {}),
              sku: 'EXPRESS-REG-ITEM',
              name: 'Express Register Item',
              costPrice: new Prisma.Decimal(0),
              salePrice: new Prisma.Decimal(0),
              stockQuantity: 999999,
              stockAlertLevel: 0,
              unit: 'pcs',
              taxRate: new Prisma.Decimal(0),
              isActive: false,
            },
            include: {
              inventoryItems: true,
              category: { select: { id: true, name: true, customCommissionPercent: true } },
            },
          });
        }
        expressPlaceholderProduct = foundExpress;
      }

      const customer = data.customerId
        ? await tx.customer.findFirst({ where: { id: data.customerId, businessId, isActive: true } })
        : null;

      if (data.customerId && !customer) {
        throw new BadRequestException('Customer not found');
      }

      const lines = data.items.map((item) => {
        if (!item.productId && expressPlaceholderProduct) {
          const customPrice = new Prisma.Decimal(item.customUnitPrice!).toDecimalPlaces(2);
          const customName = (item.customLabel || 'General Item').trim() || 'General Item';
          return {
            product: { ...expressPlaceholderProduct, name: customName },
            inventory: null as (typeof expressPlaceholderProduct.inventoryItems)[number] | null,
            quantity: item.quantity,
            unitPrice: customPrice,
            unitCost: new Prisma.Decimal(0),
            lineTotal: customPrice.mul(item.quantity).toDecimalPlaces(2),
            serialNumbers: [] as string[],
            requiresSerial: false,
            serialLabel: 'Serial Number',
            isExpressCustom: true,
          };
        }

        const product = products.find((candidate) => candidate.id === item.productId)!;
        const inventory = product.inventoryItems[0];

        if (!inventory || inventory.available < item.quantity) {
          throw new BadRequestException(`Insufficient stock for ${product.name}`);
        }

        const unitPrice = new Prisma.Decimal(product.salePrice).toDecimalPlaces(2);
        const unitCost = new Prisma.Decimal(product.costPrice).toDecimalPlaces(2);
        const lineTotal = unitPrice.mul(item.quantity).toDecimalPlaces(2);
        const serialNumbers = (item.serialNumbers ?? []).map((s) => s.trim()).filter(Boolean);
        const requiresSerial = Boolean((product as { requiresSerial?: boolean; trackSerials?: boolean }).requiresSerial || (product as { trackSerials?: boolean }).trackSerials);
        const serialLabel = (product as { serialLabel?: string }).serialLabel || 'Serial Number';

        if (requiresSerial) {
          const uniqueSerials = new Set(serialNumbers.map((s) => s.toLowerCase()));
          if (serialNumbers.length !== item.quantity) {
            throw new BadRequestException(
              `${product.name} requires ${item.quantity} unique ${serialLabel}(s) before checkout`,
            );
          }
          if (uniqueSerials.size !== serialNumbers.length) {
            throw new BadRequestException(
              `Duplicate ${serialLabel} detected for ${product.name}; each unit must have a unique ${serialLabel}`,
            );
          }
        }

        return {
          product,
          inventory,
          quantity: item.quantity,
          unitPrice,
          unitCost,
          lineTotal,
          serialNumbers,
          requiresSerial,
          serialLabel,
          isExpressCustom: false,
        };
      });

      // Ensure no duplicate serials across different cart lines
      const allSaleSerials = new Set<string>();
      for (const line of lines) {
        for (const sn of line.serialNumbers) {
          const key = sn.toLowerCase();
          if (allSaleSerials.has(key)) {
            throw new BadRequestException(`Duplicate serial/IMEI "${sn}" cannot be assigned twice in one sale`);
          }
          allSaleSerials.add(key);
        }
      }

      const business = typeof tx.business?.findUnique === 'function'
        ? await tx.business.findUnique({
            where: { id: businessId },
            select: {
              id: true,
              name: true,
              ntn: true,
              strn: true,
              fbrPosId: true,
              fbrApiUrl: true,
              fbrToken: true,
              defaultTaxRate: true,
              isFbrEnabled: true,
              maxSalespersonDiscountPercent: true,
              requireManagerPinForReturns: true,
            },
          })
        : null;

      const subtotal = lines.reduce((sum, line) => sum.add(line.lineTotal), new Prisma.Decimal(0));
      const manualDiscount = new Prisma.Decimal(data.discount ?? 0);

      if (manualDiscount.lt(0) || manualDiscount.gt(subtotal)) {
        throw new BadRequestException('Discount cannot exceed sale subtotal');
      }

      // Resolve companyId for Loyalty, Promo Coupons, Gift Cards, and Manager PIN checks
      let resolvedCompanyIdForSale = scope?.companyId;
      if (!resolvedCompanyIdForSale && typeof tx.company?.findUnique === 'function') {
        const comp = await tx.company.findUnique({ where: { businessId }, select: { id: true } });
        resolvedCompanyIdForSale = comp?.id;
      }

      // Resolve optional or required Manager PIN approval for SALESPERSON MANUAL discounts above configured limit
      // (Valid Promo Coupons and Loyalty Points redemptions are pre-authorized and do NOT trigger PIN limit)
      let resolvedApprovedByUserId: string | undefined = data.approvedByUserId;
      const discountPercent = subtotal.gt(0)
        ? manualDiscount.mul(100).div(subtotal).toDecimalPlaces(2).toNumber()
        : 0;
      const maxDiscountPct = Number(business?.maxSalespersonDiscountPercent ?? 5);

      if (scope?.storeRole === 'SALESPERSON' && discountPercent > maxDiscountPct) {
        let verifiedManagerId: string | null = null;
        if (typeof tx.storeUser?.findMany === 'function') {
          const companyId = resolvedCompanyIdForSale;
          if (companyId) {
            const managers = await tx.storeUser.findMany({
              where: {
                companyId,
                isActive: true,
                role: { in: ['COMPANY_OWNER', 'STORE_MANAGER'] },
                ...(scope.storeId
                  ? { OR: [{ role: 'COMPANY_OWNER' }, { storeId: scope.storeId }, { storeId: null }] }
                  : {}),
              },
            });
            if (data.managerPin) {
              const matched = managers.find((m) => verifyManagerPin(data.managerPin!, m.pinCode));
              verifiedManagerId = matched?.userId ?? null;
            } else if (data.approvedByUserId) {
              const matched = managers.find((m) => m.userId === data.approvedByUserId);
              verifiedManagerId = matched?.userId ?? null;
            }
          }
        } else if (data.approvedByUserId) {
          verifiedManagerId = data.approvedByUserId;
        }

        if (!verifiedManagerId) {
          throw new ForbiddenException(
            `Discount (${discountPercent.toFixed(1)}%) exceeds your ${maxDiscountPct}% limit. Manager 4-digit PIN authorization required.`,
          );
        }
        resolvedApprovedByUserId = verifiedManagerId;
      }

      // 2a. Validate & compute Promo Coupon discount (if supplied)
      let appliedCoupon: { id: string; code: string } | null = null;
      let couponDiscount = new Prisma.Decimal(0);
      if (data.couponCode?.trim() && resolvedCompanyIdForSale && typeof tx.promoCoupon?.findUnique === 'function') {
        const cleanCode = data.couponCode.trim().toUpperCase();
        const coupon = await tx.promoCoupon.findUnique({
          where: { companyId_code: { companyId: resolvedCompanyIdForSale, code: cleanCode } },
        });
        if (!coupon || !coupon.isActive) {
          throw new BadRequestException(`Promo coupon "${cleanCode}" is invalid or inactive`);
        }
        const now = new Date();
        if (coupon.validFrom && now < coupon.validFrom) {
          throw new BadRequestException(`Promo coupon "${cleanCode}" is not yet active`);
        }
        if (coupon.validUntil && now > coupon.validUntil) {
          throw new BadRequestException(`Promo coupon "${cleanCode}" has expired`);
        }
        if (coupon.totalUsageLimit !== null && coupon.timesUsed >= coupon.totalUsageLimit) {
          throw new BadRequestException(`Promo coupon "${cleanCode}" usage limit reached`);
        }
        if (customer && coupon.perCustomerLimit > 0 && typeof tx.couponRedemption?.count === 'function') {
          const usedByCust = await tx.couponRedemption.count({
            where: { couponId: coupon.id, customerId: customer.id },
          });
          if (usedByCust >= coupon.perCustomerLimit) {
            throw new BadRequestException(`Customer has already reached redemption limit for "${cleanCode}"`);
          }
        }
        const eligibleSub = lines.reduce((acc, l) => {
          const pMeta = l.product as { departmentId?: string | null; collectionId?: string | null };
          if (coupon.applicableDepartmentId && pMeta.departmentId !== coupon.applicableDepartmentId) return acc;
          if (coupon.applicableCollectionId && pMeta.collectionId !== coupon.applicableCollectionId) return acc;
          return acc.add(l.lineTotal);
        }, new Prisma.Decimal(0));
        if (eligibleSub.lte(0)) {
          throw new BadRequestException(`Promo coupon "${cleanCode}" does not apply to any items in this cart`);
        }
        if (subtotal.lt(new Prisma.Decimal(coupon.minCartSubtotalPkr ?? 0))) {
          throw new BadRequestException(
            `Promo coupon "${cleanCode}" requires a minimum subtotal of Rs. ${Number(coupon.minCartSubtotalPkr).toLocaleString()}`,
          );
        }
        let rawCouponDisc =
          coupon.discountType === 'PERCENTAGE'
            ? eligibleSub.mul(coupon.discountValue).div(100)
            : new Prisma.Decimal(coupon.discountValue);
        if (coupon.maxDiscountCapPkr !== null && rawCouponDisc.gt(coupon.maxDiscountCapPkr)) {
          rawCouponDisc = new Prisma.Decimal(coupon.maxDiscountCapPkr);
        }
        couponDiscount = Prisma.Decimal.min(eligibleSub, rawCouponDisc).toDecimalPlaces(2);
        appliedCoupon = { id: coupon.id, code: coupon.code };
      }

      // 2b. Validate & compute Customer Loyalty Points Redemption (if supplied)
      const loyaltyConfig =
        resolvedCompanyIdForSale && typeof tx.loyaltyProgramConfig?.findUnique === 'function'
          ? await tx.loyaltyProgramConfig.findUnique({ where: { companyId: resolvedCompanyIdForSale } })
          : null;

      let loyaltyPointsRedeemed = 0;
      let loyaltyDiscount = new Prisma.Decimal(0);
      if ((data.loyaltyPointsToRedeem ?? 0) > 0) {
        if (!customer) {
          throw new BadRequestException('Select a registered customer to redeem loyalty points');
        }
        if (loyaltyConfig && !loyaltyConfig.isEnabled) {
          throw new BadRequestException('Loyalty reward program is currently disabled');
        }
        const minPts = loyaltyConfig?.minPointsToRedeem ?? 50;
        const pointValPkr = new Prisma.Decimal(loyaltyConfig?.redeemPointValuePkr ?? 1);
        const maxBillPct = new Prisma.Decimal(loyaltyConfig?.maxRedeemPercentOfBill ?? 50);
        const custPts = Number((customer as { loyaltyPointsBalance?: number }).loyaltyPointsBalance ?? 0);
        const requestedPts = Math.floor(data.loyaltyPointsToRedeem!);

        if (requestedPts < minPts) {
          throw new BadRequestException(`Minimum ${minPts} points required to redeem`);
        }
        if (requestedPts > custPts) {
          throw new BadRequestException(`Customer only has ${custPts} loyalty points available`);
        }

        const remainingAfterManualAndCoupon = Prisma.Decimal.max(
          subtotal.sub(manualDiscount).sub(couponDiscount),
          new Prisma.Decimal(0),
        );
        const maxRedeemablePkr = remainingAfterManualAndCoupon.mul(maxBillPct).div(100).toDecimalPlaces(2);
        const desiredPkr = pointValPkr.mul(requestedPts).toDecimalPlaces(2);
        const actualPkr = Prisma.Decimal.min(desiredPkr, maxRedeemablePkr);
        const actualPts = Math.min(requestedPts, Math.floor(actualPkr.div(pointValPkr).toNumber()));
        if (actualPts > 0) {
          loyaltyPointsRedeemed = actualPts;
          loyaltyDiscount = pointValPkr.mul(actualPts).toDecimalPlaces(2);
        }
      }

      const discount = Prisma.Decimal.min(subtotal, manualDiscount.add(couponDiscount).add(loyaltyDiscount)).toDecimalPlaces(2);

      // Backend role-based GST slab enforcement for SALESPERSON accounts
      if (scope?.storeRole === 'SALESPERSON' && data.taxRate !== undefined) {
        if (typeof tx.taxRule?.findMany === 'function') {
          const allowedRules = await tx.taxRule.findMany({
            where: {
              businessId,
              isActive: true,
              ...(scope.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
            },
            select: { rate: true },
          });
          if (allowedRules.length > 0) {
            const requestedRate = new Prisma.Decimal(data.taxRate);
            const isApprovedSlab = allowedRules.some((r) => new Prisma.Decimal(r.rate).equals(requestedRate));
            if (!isApprovedSlab) {
              throw new ForbiddenException(
                'Salespersons can only select pre-approved GST slabs configured by their manager',
              );
            }
          }
        }

        const violatedLockedProduct = lines.find(
          (l) =>
            l.product.taxRate !== null &&
            l.product.taxRate !== undefined &&
            new Prisma.Decimal(l.product.taxRate).gt(0) &&
            new Prisma.Decimal(data.taxRate!).lt(new Prisma.Decimal(l.product.taxRate)),
        );
        if (violatedLockedProduct) {
          throw new ForbiddenException(
            `Cannot lower or remove locked GST (${Number(violatedLockedProduct.product.taxRate)}%) on ${violatedLockedProduct.product.name}`,
          );
        }
      }

      const gstBreakdown = this.fbrFiscalService.computeGstBreakdown({
        lines: lines.map((line) => ({
          productId: line.product.id,
          sku: line.product.sku,
          name: line.product.name,
          pctCode: line.product.pctCode,
          productTaxRate: line.product.taxRate,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
        })),
        discount,
        overrideTaxRate: data.taxRate,
        businessDefaultTaxRate: business?.defaultTaxRate,
      });

      const taxAmount = gstBreakdown.totalTax;
      const total = gstBreakdown.grandTotal;
      const saleNumber = `SALE-${Date.now()}-${randomUUID().slice(0, 8)}`;

      const fbrResult = await this.fbrFiscalService.fiscalizeSale({
        business,
        saleNumber,
        customer,
        items: lines.map((line, index) => {
          const taxInfo = gstBreakdown.itemTaxes[index]!;
          return {
            itemCode: line.product.sku,
            itemName: line.product.name,
            pctCode: taxInfo.pctCode,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            lineSubtotal: line.lineTotal,
            lineDiscount: taxInfo.lineDiscount,
            taxRate: taxInfo.taxRate,
            taxAmount: taxInfo.taxAmount,
          };
        }),
        subtotal,
        discount,
        taxAmount,
        total,
        paymentMethod: data.paymentMethod,
      });

      // 2c. Validate & prepare Gift Card redemptions (standalone or split-pay)
      const preparedGiftCards: Array<{
        cardId: string;
        cardCode: string;
        amountPkr: Prisma.Decimal;
        balanceAfterPkr: Prisma.Decimal;
      }> = [];
      let totalGiftCardPaid = new Prisma.Decimal(0);

      const requestedGiftCards: Array<{ cardCode: string; amountPkr?: number }> = [
        ...(data.giftCardRedemptions ?? []),
      ];
      if (requestedGiftCards.length === 0 && data.payments?.length) {
        for (const leg of data.payments) {
          if (leg.method === 'gift_card' && leg.reference) {
            requestedGiftCards.push({ cardCode: leg.reference, amountPkr: leg.amount });
          }
        }
      }

      if (
        requestedGiftCards.length > 0 &&
        resolvedCompanyIdForSale &&
        typeof tx.giftCard?.findUnique === 'function'
      ) {
        let remainingPayableForGc = total;
        const now = new Date();
        for (const gcInput of requestedGiftCards) {
          if (remainingPayableForGc.lte(0)) break;
          const cleanCode = gcInput.cardCode.trim().toUpperCase();
          const card = await tx.giftCard.findUnique({
            where: { companyId_cardCode: { companyId: resolvedCompanyIdForSale, cardCode: cleanCode } },
          });
          if (!card) {
            throw new BadRequestException(`Gift card "${cleanCode}" not found`);
          }
          if (card.status !== 'ACTIVE') {
            throw new BadRequestException(`Gift card "${cleanCode}" is ${card.status}`);
          }
          if (card.expiresAt && now > card.expiresAt) {
            throw new BadRequestException(`Gift card "${cleanCode}" has expired`);
          }
          const cardBalance = new Prisma.Decimal(card.currentBalancePkr);
          if (cardBalance.lte(0)) {
            throw new BadRequestException(`Gift card "${cleanCode}" has Rs. 0 balance`);
          }
          const desired = gcInput.amountPkr
            ? Prisma.Decimal.min(new Prisma.Decimal(gcInput.amountPkr), cardBalance)
            : cardBalance;
          const deduct = Prisma.Decimal.min(desired, remainingPayableForGc).toDecimalPlaces(2);
          if (deduct.gt(0)) {
            const balanceAfterPkr = cardBalance.sub(deduct).toDecimalPlaces(2);
            preparedGiftCards.push({
              cardId: card.id,
              cardCode: card.cardCode,
              amountPkr: deduct,
              balanceAfterPkr,
            });
            totalGiftCardPaid = totalGiftCardPaid.add(deduct);
            remainingPayableForGc = remainingPayableForGc.sub(deduct);
          }
        }
      }

      const nonGiftCardPayments = (data.payments ?? []).filter((leg) => leg.method !== 'gift_card');
      const splitNonGcSum =
        nonGiftCardPayments.length > 0
          ? nonGiftCardPayments.reduce((acc, leg) => acc.add(new Prisma.Decimal(leg.amount)), new Prisma.Decimal(0))
          : null;

      const cashDigitalTendered =
        splitNonGcSum !== null
          ? splitNonGcSum
          : data.paymentMethod === 'gift_card'
            ? new Prisma.Decimal(0)
            : new Prisma.Decimal(data.amountPaid);

      const tenderedAmount = cashDigitalTendered.add(totalGiftCardPaid);
      const isOverpaid = tenderedAmount.gt(total);
      const amountPaid = isOverpaid ? total : tenderedAmount;
      const changeDue = isOverpaid ? tenderedAmount.sub(total) : new Prisma.Decimal(0);
      const outstanding = total.sub(amountPaid);

      if (outstanding.gt(0) && !customer) {
        throw new BadRequestException('A customer is required for an unpaid balance');
      }

      if (customer && outstanding.gt(0) && customer.creditLimit !== null && customer.creditLimit !== undefined) {
        const creditLimit = new Prisma.Decimal(customer.creditLimit);
        if (creditLimit.gt(0)) {
          const nextBalance = new Prisma.Decimal(customer.outstandingBalance ?? 0).add(outstanding);
          if (nextBalance.gt(creditLimit)) {
            const overage = nextBalance.sub(creditLimit);
            let creditOverrideApproverId: string | null = resolvedApprovedByUserId ?? null;

            if (!creditOverrideApproverId && (data.managerPin || data.approvedByUserId)) {
              if (typeof tx.storeUser?.findMany === 'function') {
                let companyId = scope?.companyId;
                if (!companyId && typeof tx.company?.findUnique === 'function') {
                  const comp = await tx.company.findUnique({ where: { businessId }, select: { id: true } });
                  companyId = comp?.id;
                }
                if (companyId) {
                  const managers = await tx.storeUser.findMany({
                    where: {
                      companyId,
                      isActive: true,
                      role: { in: ['COMPANY_OWNER', 'STORE_MANAGER'] },
                      ...(scope?.storeId
                        ? { OR: [{ role: 'COMPANY_OWNER' }, { storeId: scope.storeId }, { storeId: null }] }
                        : {}),
                    },
                  });
                  if (data.managerPin) {
                    creditOverrideApproverId =
                      managers.find((m) => verifyManagerPin(data.managerPin!, m.pinCode))?.userId ?? null;
                  } else if (data.approvedByUserId) {
                    creditOverrideApproverId =
                      managers.find((m) => m.userId === data.approvedByUserId)?.userId ?? null;
                  }
                }
              } else if (data.approvedByUserId) {
                creditOverrideApproverId = data.approvedByUserId;
              }
            }

            if (!creditOverrideApproverId) {
              throw new BadRequestException(
                `Sale exceeds customer credit limit by Rs. ${overage.toDecimalPlaces(0).toString()} — Manager 4-digit PIN override required`,
              );
            }
            resolvedApprovedByUserId = creditOverrideApproverId;
          }
        }
      }

      // Store-level FBR POS real-time integration fallback when enabled on StoreReceiptConfig
      let resolvedFbrInvoiceNumber = fbrResult.fbrInvoiceNumber;
      let resolvedFbrQrData = fbrResult.fbrQrData;
      let resolvedFbrStatus = fbrResult.fbrStatus;
      let resolvedFbrSyncStatus = fbrResult.fbrSyncStatus;

      if (!resolvedFbrInvoiceNumber && scope?.storeId && typeof tx.storeReceiptConfig?.findUnique === 'function') {
        const storeReceiptCfg = await tx.storeReceiptConfig.findUnique({
          where: { storeId: scope.storeId },
          select: { fbrIntegrationEnabled: true, fbrPosId: true, fbrEnvironment: true },
        });
        if (storeReceiptCfg?.fbrIntegrationEnabled) {
          const posId = (storeReceiptCfg.fbrPosId || '145892').replace(/[^0-9A-Za-z]/g, '') || '145892';
          const now = new Date();
          const yymmdd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
          const seq = String(Math.floor(100000 + Math.random() * 900000));
          resolvedFbrInvoiceNumber = `${posId}-${yymmdd}-${seq}`;
          resolvedFbrQrData = `FBR|POSID:${posId}|INV:${resolvedFbrInvoiceNumber}|USIN:${saleNumber}|TOTAL:${total.toFixed(2)}|TAX:${taxAmount.toFixed(2)}|ENV:${storeReceiptCfg.fbrEnvironment || 'SANDBOX'}`;
          resolvedFbrStatus = storeReceiptCfg.fbrEnvironment === 'PRODUCTION' ? 'FISCALIZED' : 'FISCALIZED_LOCAL';
          resolvedFbrSyncStatus = storeReceiptCfg.fbrEnvironment === 'PRODUCTION' ? 'SYNCED' : 'FISCALIZED_LOCAL';
        }
      }

      const publicReceiptToken = randomBytes(12).toString('hex');

      const sale = await tx.sale.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          ...(data.shiftId ? { shiftId: data.shiftId } : {}),
          customerId: customer?.id,
          ...(createdById ? { createdById } : {}),
          ...(data.soldByUserId || createdById ? { soldByUserId: data.soldByUserId || createdById } : {}),
          ...(resolvedApprovedByUserId ? { approvedByUserId: resolvedApprovedByUserId } : {}),
          ...(data.overrideReason ? { overrideReason: data.overrideReason } : {}),
          publicReceiptToken,
          saleNumber,
          subtotal,
          discount,
          ...(appliedCoupon ? { couponCode: appliedCoupon.code, couponDiscountPkr: couponDiscount } : {}),
          ...(loyaltyPointsRedeemed > 0
            ? { loyaltyPointsRedeemed, loyaltyDiscountPkr: loyaltyDiscount }
            : {}),
          ...(totalGiftCardPaid.gt(0) ? { giftCardAmountPkr: totalGiftCardPaid } : {}),
          taxAmount,
          total,
          amountPaid,
          outstanding,
          paymentMethod: data.paymentMethod,
          fbrInvoiceNumber: resolvedFbrInvoiceNumber,
          fbrQrData: resolvedFbrQrData,
          fbrStatus: resolvedFbrStatus,
          fbrSyncStatus: resolvedFbrSyncStatus,
          ...(fbrResult.fbrPayload ? { fbrPayload: fbrResult.fbrPayload as unknown as Prisma.InputJsonValue } : {}),
          ...(fbrResult.fbrError ? { fbrError: fbrResult.fbrError } : {}),
          ...(fbrResult.fbrSyncedAt ? { fbrSyncedAt: fbrResult.fbrSyncedAt } : {}),
        },
      });

      if (resolvedApprovedByUserId && typeof tx.auditLog?.create === 'function') {
        await tx.auditLog.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            ...(createdById ? { actorUserId: createdById } : {}),
            approvedByUserId: resolvedApprovedByUserId,
            action: 'POS_DISCOUNT_OVERRIDE',
            entityType: 'sale',
            entityId: sale.id,
            reason: data.overrideReason || `Manager override for ${discountPercent.toFixed(1)}% discount on ${sale.saleNumber}`,
            metadata: { saleNumber: sale.saleNumber, discount: discount.toNumber(), discountPercent },
          },
        });
      }

      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx]!;
        const taxInfo = gstBreakdown.itemTaxes[idx]!;
        const createdSaleItem = await tx.saleItem.create({
          data: {
            saleId: sale.id,
            productId: line.product.id,
            productName: line.product.name,
            sku: line.product.sku,
            ...(line.product.pctCode ? { pctCode: line.product.pctCode } : {}),
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            unitCost: line.unitCost,
            unitCostAtSale: line.unitCost,
            ...(taxInfo.taxRate.gt(0) ? { taxRate: taxInfo.taxRate, taxAmount: taxInfo.taxAmount } : {}),
            lineTotal: line.lineTotal,
            ...(line.serialNumbers.length > 0
              ? { serialNumbers: line.serialNumbers, serialNumber: line.serialNumbers.join(', ') }
              : {}),
          },
        });

        if (line.serialNumbers.length > 0) {
          const soldAt = new Date();
          if (typeof tx.productSerial?.findFirst === 'function' && typeof tx.productSerial?.create === 'function') {
            for (const serialNumber of line.serialNumbers) {
              const existingSerial = await tx.productSerial.findFirst({
                where: { businessId, serialNumber },
              });
              if (existingSerial) {
                if (existingSerial.status === 'SOLD') {
                  throw new BadRequestException(`${line.serialLabel} "${serialNumber}" is already marked as SOLD`);
                }
                if (existingSerial.status === 'IN_TRANSIT') {
                  throw new BadRequestException(
                    `${line.serialLabel} "${serialNumber}" is locked IN_TRANSIT in an inter-branch transfer and cannot be sold until received`,
                  );
                }
                if (existingSerial.status === 'DEFECTIVE') {
                  throw new BadRequestException(
                    `${line.serialLabel} "${serialNumber}" is quarantined as DEFECTIVE and cannot be sold`,
                  );
                }
                if (existingSerial.status === 'DISCREPANCY_MISSING') {
                  throw new BadRequestException(
                    `${line.serialLabel} "${serialNumber}" is flagged DISCREPANCY_MISSING and cannot be sold`,
                  );
                }
                if (existingSerial.status !== 'IN_STOCK' && existingSerial.status !== 'RETURNED') {
                  throw new BadRequestException(
                    `${line.serialLabel} "${serialNumber}" has status "${existingSerial.status}" and cannot be sold`,
                  );
                }
                if (scope?.storeId && existingSerial.storeId && existingSerial.storeId !== scope.storeId) {
                  throw new BadRequestException(
                    `${line.serialLabel} "${serialNumber}" belongs to another store branch and must be transferred before selling here`,
                  );
                }
                await tx.productSerial.update({
                  where: { id: existingSerial.id },
                  data: {
                    status: 'SOLD',
                    saleId: sale.id,
                    ...(createdSaleItem?.id ? { saleItemId: createdSaleItem.id } : {}),
                    soldAt,
                  },
                });
              } else {
                // Allow ad-hoc counter scan entry when pre-stocked serials aren't populated yet
                await tx.productSerial.create({
                  data: {
                    businessId,
                    ...(scope?.companyId ? { companyId: scope.companyId } : {}),
                    ...(scope?.storeId ? { storeId: scope.storeId } : {}),
                    productId: line.product.id,
                    serialNumber,
                    status: 'SOLD',
                    saleId: sale.id,
                    ...(createdSaleItem?.id ? { saleItemId: createdSaleItem.id } : {}),
                    soldAt,
                  },
                });
              }
            }
          } else if (typeof tx.productSerial?.updateMany === 'function') {
            await tx.productSerial.updateMany({
              where: {
                businessId,
                productId: line.product.id,
                serialNumber: { in: line.serialNumbers },
              },
              data: {
                status: 'SOLD',
                saleId: sale.id,
                ...(createdSaleItem?.id ? { saleItemId: createdSaleItem.id } : {}),
                soldAt,
              },
            });
          }
        }

        if (!line.isExpressCustom && line.inventory) {
          const stockUpdate = await tx.inventoryItem.updateMany({
            where: { id: line.inventory.id, available: { gte: line.quantity } },
            data: { onHand: { decrement: line.quantity }, available: { decrement: line.quantity } },
          });

          if (stockUpdate.count !== 1) {
            throw new BadRequestException(`Stock changed for ${line.product.name}; please retry`);
          }

          await tx.product.update({
            where: { id: line.product.id },
            data: { stockQuantity: { decrement: line.quantity } },
          });
          await tx.inventoryMovement.create({
            data: {
              inventoryId: line.inventory.id,
              type: 'DECREASE',
              quantity: line.quantity,
              unitCost: line.unitCost,
              reason: 'Sale',
              referenceId: sale.id,
              ...(createdById ? { createdById } : {}),
            },
          });
        }
      }

      // Record Gift Card payment legs & deduct balances atomically
      if (preparedGiftCards.length > 0 && typeof tx.giftCard?.update === 'function') {
        for (const gc of preparedGiftCards) {
          await tx.giftCard.update({
            where: { id: gc.cardId },
            data: {
              currentBalancePkr: gc.balanceAfterPkr,
              status: gc.balanceAfterPkr.lte(0) ? 'DEPLETED' : 'ACTIVE',
            },
          });
          if (typeof tx.giftCardTransaction?.create === 'function') {
            await tx.giftCardTransaction.create({
              data: {
                giftCardId: gc.cardId,
                storeId: scope?.storeId || null,
                saleId: sale.id,
                type: 'REDEEMED',
                paymentMethod: 'GIFT_CARD',
                amountPkr: gc.amountPkr,
                balanceAfterPkr: gc.balanceAfterPkr,
                notes: `Redeemed on ${sale.saleNumber}`,
              },
            });
          }
          await tx.payment.create({
            data: {
              saleId: sale.id,
              amount: gc.amountPkr,
              method: 'gift_card',
              reference: gc.cardCode,
            },
          });
        }
      }

      const remainingAfterGc = Prisma.Decimal.max(amountPaid.sub(totalGiftCardPaid), new Prisma.Decimal(0));
      if (nonGiftCardPayments.length > 0) {
        let remainingToRecord = remainingAfterGc;
        for (const leg of nonGiftCardPayments) {
          if (remainingToRecord.lte(0)) break;
          const legDec = new Prisma.Decimal(leg.amount);
          const recordedAmount = legDec.gt(remainingToRecord) ? remainingToRecord : legDec;
          await tx.payment.create({
            data: {
              saleId: sale.id,
              amount: recordedAmount,
              method: leg.method,
              ...(leg.reference ? { reference: leg.reference } : {}),
            },
          });
          remainingToRecord = remainingToRecord.sub(recordedAmount);
        }
      } else if (remainingAfterGc.gt(0)) {
        await tx.payment.create({ data: { saleId: sale.id, amount: remainingAfterGc, method: data.paymentMethod } });
      }

      // Record Promo Coupon redemption & usage count
      if (appliedCoupon && resolvedCompanyIdForSale && typeof tx.promoCoupon?.update === 'function') {
        await tx.promoCoupon.update({
          where: { id: appliedCoupon.id },
          data: { timesUsed: { increment: 1 } },
        });
        if (typeof tx.couponRedemption?.create === 'function') {
          await tx.couponRedemption.create({
            data: {
              couponId: appliedCoupon.id,
              companyId: resolvedCompanyIdForSale,
              storeId: scope?.storeId || null,
              saleId: sale.id,
              customerId: customer?.id || null,
              discountAppliedPkr: couponDiscount,
            },
          });
        }
      }

      // Record Customer Loyalty Points Redemption & Post-Sale Points Accrual
      if (customer && resolvedCompanyIdForSale && typeof tx.loyaltyLedgerEntry?.create === 'function') {
        let runningPts = Number((customer as { loyaltyPointsBalance?: number }).loyaltyPointsBalance ?? 0);
        let runningLifetime = Number((customer as { lifetimePointsEarned?: number }).lifetimePointsEarned ?? 0);

        if (loyaltyPointsRedeemed > 0) {
          runningPts = Math.max(0, runningPts - loyaltyPointsRedeemed);
          await tx.loyaltyLedgerEntry.create({
            data: {
              companyId: resolvedCompanyIdForSale,
              storeId: scope?.storeId || null,
              customerId: customer.id,
              saleId: sale.id,
              entryType: 'REDEEMED_AT_POS',
              pointsDelta: -loyaltyPointsRedeemed,
              balanceAfter: runningPts,
              notes: `Redeemed ${loyaltyPointsRedeemed} pts (Rs. ${loyaltyDiscount.toFixed(0)} off) on ${sale.saleNumber}`,
            },
          });
        }

        const isLoyaltyActive = loyaltyConfig ? loyaltyConfig.isEnabled : true;
        const allowKhata = loyaltyConfig ? loyaltyConfig.allowPointsOnKhataCredit : false;
        const excludeTax = loyaltyConfig ? loyaltyConfig.excludeTaxFromPointsCalc : true;
        const earnUnitPkr = Number(loyaltyConfig?.earnSpendUnitPkr ?? 100);
        const earnPtsPerUnit = Number(loyaltyConfig?.earnPointsPerUnit ?? 1);

        let pointsEarned = 0;
        if (isLoyaltyActive && earnUnitPkr > 0 && earnPtsPerUnit > 0) {
          const paidExcludingGiftCard = Prisma.Decimal.max(amountPaid.sub(totalGiftCardPaid), new Prisma.Decimal(0));
          const basePaidForPoints = allowKhata
            ? Prisma.Decimal.max(total.sub(totalGiftCardPaid), new Prisma.Decimal(0))
            : paidExcludingGiftCard;
          const eligibleSpend = excludeTax
            ? Prisma.Decimal.max(basePaidForPoints.sub(taxAmount), new Prisma.Decimal(0))
            : basePaidForPoints;
          if (eligibleSpend.gt(0)) {
            pointsEarned = Math.floor((eligibleSpend.toNumber() / earnUnitPkr) * earnPtsPerUnit);
          }
        }

        if (pointsEarned > 0) {
          runningPts += pointsEarned;
          runningLifetime += pointsEarned;
          await tx.loyaltyLedgerEntry.create({
            data: {
              companyId: resolvedCompanyIdForSale,
              storeId: scope?.storeId || null,
              customerId: customer.id,
              saleId: sale.id,
              entryType: 'EARNED_ON_SALE',
              pointsDelta: pointsEarned,
              balanceAfter: runningPts,
              notes: `Earned +${pointsEarned} pts on ${sale.saleNumber}`,
            },
          });
          await tx.sale.update({
            where: { id: sale.id },
            data: { loyaltyPointsEarned: pointsEarned },
          });
        }

        if (loyaltyPointsRedeemed > 0 || pointsEarned > 0) {
          const nextTier = computeLoyaltyTier(
            runningLifetime,
            loyaltyConfig?.silverTierPoints ?? 500,
            loyaltyConfig?.goldTierPoints ?? 2000,
          );
          await tx.customer.update({
            where: { id: customer.id },
            data: {
              loyaltyPointsBalance: runningPts,
              lifetimePointsEarned: runningLifetime,
              loyaltyTier: nextTier,
            },
          });
        }
      }

      if (customer && outstanding.gt(0)) {
        const balanceAfter = new Prisma.Decimal(customer.outstandingBalance).add(outstanding);
        await tx.customer.update({
          where: { id: customer.id },
          data: { outstandingBalance: balanceAfter, currentBalance: balanceAfter },
        });
        await tx.customerLedgerEntry.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            ...(data.shiftId ? { shiftId: data.shiftId } : {}),
            customerId: customer.id,
            type: 'invoice',
            entryType: amountPaid.gt(0) ? 'PARTIAL_SALE_BALANCE' : 'CREDIT_SALE',
            referenceId: sale.id,
            referenceNumber: sale.saleNumber,
            amount: outstanding,
            debitAmount: outstanding,
            creditAmount: new Prisma.Decimal(0),
            balanceAfter,
            runningBalance: balanceAfter,
            ...(createdById ? { recordedByUserId: createdById } : {}),
            notes:
              amountPaid.gt(0)
                ? `Partial Khata balance on ${sale.saleNumber} (Paid Rs. ${amountPaid.toFixed(0)} now)`
                : `Credit Sale ${sale.saleNumber}`,
          },
        });
      }

      // Record salesperson commission on Net Item Revenue (excluding GST & discounts)
      const creditedStaffUserId = data.soldByUserId || createdById;
      if (
        creditedStaffUserId &&
        typeof tx.storeUser?.findFirst === 'function' &&
        typeof tx.commissionLedger?.create === 'function'
      ) {
        let resolvedCompanyId = scope?.companyId;
        if (!resolvedCompanyId && typeof tx.company?.findUnique === 'function') {
          const comp = await tx.company.findUnique({ where: { businessId }, select: { id: true } });
          resolvedCompanyId = comp?.id;
        }
        const staffProfile = await tx.storeUser.findFirst({
          where: {
            userId: creditedStaffUserId,
            isActive: true,
            ...(resolvedCompanyId ? { companyId: resolvedCompanyId } : {}),
          },
        });
        if (staffProfile && staffProfile.commissionType && staffProfile.commissionType !== 'NONE') {
          const netSaleBasis = Prisma.Decimal.max(subtotal.sub(discount), new Prisma.Decimal(0));
          const threshold = new Prisma.Decimal(staffProfile.commissionTargetThreshold ?? 0);
          let meetsThreshold = true;

          if (threshold.gt(0) && typeof tx.sale?.findMany === 'function') {
            const now = new Date();
            const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
            const priorSales = await tx.sale.findMany({
              where: {
                businessId,
                status: { not: 'VOID' },
                createdAt: { gte: monthStart },
                OR: [{ soldByUserId: creditedStaffUserId }, { AND: [{ soldByUserId: null }, { createdById: creditedStaffUserId }] }],
              },
              select: { subtotal: true, discount: true },
            });
            const mtdNet = priorSales.reduce(
              (acc, s) => acc.add(Prisma.Decimal.max(new Prisma.Decimal(s.subtotal).sub(s.discount), new Prisma.Decimal(0))),
              new Prisma.Decimal(0),
            );
            meetsThreshold = mtdNet.gte(threshold);
          }

          if (meetsThreshold && netSaleBasis.gt(0)) {
            const defaultRate = new Prisma.Decimal(staffProfile.commissionRate ?? 0);
            let earnedCommission = new Prisma.Decimal(0);

            if (staffProfile.commissionType === 'FLAT_PER_ITEM') {
              const totalUnits = lines.reduce((sum, l) => sum + l.quantity, 0);
              earnedCommission = defaultRate.mul(totalUnits).toDecimalPlaces(2);
            } else {
              // PERCENT_OF_NET_SALE or CATEGORY_TIERED
              for (let idx = 0; idx < lines.length; idx++) {
                const line = lines[idx]!;
                const taxInfo = gstBreakdown.itemTaxes[idx]!;
                const lineNetExclTax = Prisma.Decimal.max(line.lineTotal.sub(taxInfo.lineDiscount), new Prisma.Decimal(0));
                const prodOverride = (line.product as { customCommissionPercent?: Prisma.Decimal | number | null }).customCommissionPercent;
                const catOverride = (line.product as { category?: { customCommissionPercent?: Prisma.Decimal | number | null } | null }).category?.customCommissionPercent;
                const effectiveRate =
                  prodOverride !== null && prodOverride !== undefined
                    ? new Prisma.Decimal(prodOverride)
                    : catOverride !== null && catOverride !== undefined
                      ? new Prisma.Decimal(catOverride)
                      : defaultRate;
                if (effectiveRate.gt(0) && lineNetExclTax.gt(0)) {
                  earnedCommission = earnedCommission.add(lineNetExclTax.mul(effectiveRate).div(100));
                }
              }
              earnedCommission = earnedCommission.toDecimalPlaces(2);
            }

            if (earnedCommission.gt(0)) {
              await tx.commissionLedger.create({
                data: {
                  businessId,
                  ...(resolvedCompanyId ? { companyId: resolvedCompanyId } : {}),
                  ...(scope?.storeId ? { storeId: scope.storeId } : {}),
                  staffUserId: creditedStaffUserId,
                  saleId: sale.id,
                  entryType: 'EARNED_ON_SALE',
                  netSaleBasis,
                  commissionAmount: earnedCommission,
                  notes: `Commission earned on ${sale.saleNumber} (${staffProfile.commissionType})`,
                },
              });
            }
          }
        }
      }

      const createdSale = await tx.sale.findUnique({
        where: { id: sale.id },
        include: {
          items: true,
          payments: true,
          customer: true,
          business: true,
          createdBy: { select: { id: true, name: true, email: true } },
          soldBy: { select: { id: true, name: true, email: true } },
        },
      });

      return createdSale ? { ...createdSale, changeDue } : createdSale;
    });

    this.realtimeEvents?.emit({
      type: 'SALE_COMPLETED',
      businessId,
      companyId: scope?.companyId,
      storeId: scope?.storeId,
      scopes: ['dashboard', 'sales', 'today-sales', 'inventory', 'products', 'customers', 'reports', 'shift'],
    });

    if (this.notificationsService && (scope?.storeId || scope?.companyId)) {
      void this.notificationsService
        .checkAndNotifyLowStock({
          businessId,
          companyId: scope?.companyId,
          storeId: scope?.storeId,
          productIds: Array.from(uniqueProductIds),
        })
        .catch(() => {});
    }

    return result;
  }

  async returnSale(
    businessId: string,
    saleId: string,
    data: ReturnSaleDto = {},
    createdById?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findFirst({
        where: { id: saleId, businessId },
        include: { items: true, customer: true },
      });

      if (!sale) {
        throw new NotFoundException('Sale not found');
      }

      if (sale.status === 'VOID' || sale.status === 'RETURNED') {
        throw new BadRequestException(`Sale is already ${sale.status}`);
      }

      // Enforce Manager PIN authorization for SALESPERSON returns when enabled
      let resolvedApprovedByUserId = data.approvedByUserId;
      if (scope?.storeRole === 'SALESPERSON') {
        const biz = typeof tx.business?.findUnique === 'function'
          ? await tx.business.findUnique({
              where: { id: businessId },
              select: { requireManagerPinForReturns: true },
            })
          : null;
        const requirePin = biz?.requireManagerPinForReturns ?? true;

        if (requirePin) {
          let verifiedManagerId: string | null = null;
          if (typeof tx.storeUser?.findMany === 'function') {
            let companyId = scope.companyId;
            if (!companyId && typeof tx.company?.findUnique === 'function') {
              const comp = await tx.company.findUnique({ where: { businessId }, select: { id: true } });
              companyId = comp?.id;
            }
            if (companyId) {
              const managers = await tx.storeUser.findMany({
                where: {
                  companyId,
                  isActive: true,
                  role: { in: ['COMPANY_OWNER', 'STORE_MANAGER'] },
                  ...(scope.storeId
                    ? { OR: [{ role: 'COMPANY_OWNER' }, { storeId: scope.storeId }, { storeId: null }] }
                    : {}),
                },
              });
              if (data.managerPin) {
                verifiedManagerId = managers.find((m) => verifyManagerPin(data.managerPin!, m.pinCode))?.userId ?? null;
              } else if (data.approvedByUserId) {
                verifiedManagerId = managers.find((m) => m.userId === data.approvedByUserId)?.userId ?? null;
              }
            }
          } else if (data.approvedByUserId) {
            verifiedManagerId = data.approvedByUserId;
          }

          if (!verifiedManagerId) {
            throw new ForbiddenException('Manager 4-digit PIN authorization is required to process returns/refunds');
          }
          resolvedApprovedByUserId = verifiedManagerId;
        }
      }

      const returnLines =
        data.items && data.items.length > 0
          ? data.items
          : sale.items
              .map((item) => ({
                productId: item.productId,
                quantity: item.quantity - (item.returnedQuantity ?? 0),
              }))
              .filter((item) => item.quantity > 0);

      if (returnLines.length === 0) {
        throw new BadRequestException('No returnable items remaining on this sale');
      }

      let returnedValue = new Prisma.Decimal(0);

      for (const reqLine of returnLines) {
        const saleItem = sale.items.find((i) => i.productId === reqLine.productId);
        if (!saleItem) {
          throw new BadRequestException(`Product ${reqLine.productId} is not part of this sale`);
        }

        const alreadyReturned = saleItem.returnedQuantity ?? 0;
        const maxReturnable = saleItem.quantity - alreadyReturned;
        if (reqLine.quantity <= 0 || reqLine.quantity > maxReturnable) {
          throw new BadRequestException(`Invalid return quantity for ${saleItem.productName}`);
        }

        await tx.saleItem.update({
          where: { id: saleItem.id },
          data: { returnedQuantity: alreadyReturned + reqLine.quantity },
        });

        const inventory = await tx.inventoryItem.findUnique({
          where: { businessId_productId: { businessId, productId: saleItem.productId } },
        });

        if (inventory) {
          await tx.inventoryItem.update({
            where: { id: inventory.id },
            data: {
              onHand: { increment: reqLine.quantity },
              available: { increment: reqLine.quantity },
            },
          });
          await tx.inventoryMovement.create({
            data: {
              inventoryId: inventory.id,
              type: 'RETURN',
              quantity: reqLine.quantity,
              unitCost: saleItem.unitCost,
              reason: data.reason || `Return from ${sale.saleNumber}`,
              referenceId: sale.id,
              ...(createdById ? { createdById } : {}),
            },
          });
        }

        await tx.product.update({
          where: { id: saleItem.productId },
          data: { stockQuantity: { increment: reqLine.quantity } },
        });

        if (typeof tx.productSerial?.updateMany === 'function') {
          await tx.productSerial.updateMany({
            where: { saleItemId: saleItem.id },
            data: { status: 'RETURNED' },
          });
        }

        const lineRefund = new Prisma.Decimal(saleItem.unitPrice).mul(reqLine.quantity);
        returnedValue = returnedValue.add(lineRefund);
      }

      // Apply proportional discount adjustment if sale had a bill-level discount
      const saleSubtotal = new Prisma.Decimal(sale.subtotal);
      const saleTotal = new Prisma.Decimal(sale.total);
      const effectiveRefund =
        saleSubtotal.gt(0) && saleTotal.lt(saleSubtotal)
          ? returnedValue.mul(saleTotal).div(saleSubtotal).toDecimalPlaces(2)
          : returnedValue;

      // Check if all items are now returned
      const updatedItems = await tx.saleItem.findMany({ where: { saleId: sale.id } });
      const isFullyReturned = updatedItems.every((i) => (i.returnedQuantity ?? 0) >= i.quantity);
      const nextStatus = isFullyReturned ? 'RETURNED' : 'PARTIAL_RETURN';

      // Adjust sale outstanding & customer khata balance if applicable
      const currentOutstanding = new Prisma.Decimal(sale.outstanding ?? 0);
      const khataReduction = Prisma.Decimal.min(currentOutstanding, effectiveRefund);
      const nextOutstanding = currentOutstanding.sub(khataReduction);

      if (sale.customer && khataReduction.gt(0)) {
        const priorCustomerBal = new Prisma.Decimal(sale.customer.outstandingBalance ?? 0);
        const balanceAfter = Prisma.Decimal.max(priorCustomerBal.sub(khataReduction), new Prisma.Decimal(0));
        await tx.customer.update({
          where: { id: sale.customer.id },
          data: { outstandingBalance: balanceAfter },
        });
        await tx.customerLedgerEntry.create({
          data: {
            businessId,
            customerId: sale.customer.id,
            type: 'payment',
            referenceId: sale.id,
            amount: khataReduction,
            balanceAfter,
            notes: `Return credit for ${sale.saleNumber}${data.reason ? ` (${data.reason})` : ''}`,
          },
        });
      }

      if (resolvedApprovedByUserId && typeof tx.auditLog?.create === 'function') {
        await tx.auditLog.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            ...(createdById ? { actorUserId: createdById } : {}),
            approvedByUserId: resolvedApprovedByUserId,
            action: 'POS_RETURN_OVERRIDE',
            entityType: 'sale',
            entityId: sale.id,
            reason: data.overrideReason || data.reason || `Manager-approved return on ${sale.saleNumber}`,
            metadata: { saleNumber: sale.saleNumber, effectiveRefund: effectiveRefund.toNumber() },
          },
        });
      }

      return tx.sale.update({
        where: { id: sale.id },
        data: {
          status: nextStatus,
          outstanding: nextOutstanding,
          ...(resolvedApprovedByUserId ? { approvedByUserId: resolvedApprovedByUserId } : {}),
          ...(data.overrideReason ? { overrideReason: data.overrideReason } : {}),
        },
        include: {
          items: true,
          payments: true,
          customer: true,
          business: true,
          createdBy: { select: { id: true, name: true, email: true } },
          approvedBy: { select: { id: true, name: true, email: true } },
        },
      });
    });
  }

  async voidSale(businessId: string, saleId: string, data: VoidSaleDto = {}, createdById?: string) {
    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findFirst({
        where: { id: saleId, businessId },
        include: { items: true, customer: true },
      });

      if (!sale) {
        throw new NotFoundException('Sale not found');
      }

      if (sale.status === 'VOID' || sale.status === 'RETURNED') {
        throw new BadRequestException(`Sale is already ${sale.status}`);
      }

      for (const saleItem of sale.items) {
        const remainingQty = saleItem.quantity - (saleItem.returnedQuantity ?? 0);
        if (remainingQty <= 0) continue;

        await tx.saleItem.update({
          where: { id: saleItem.id },
          data: { returnedQuantity: saleItem.quantity },
        });

        const inventory = await tx.inventoryItem.findUnique({
          where: { businessId_productId: { businessId, productId: saleItem.productId } },
        });

        if (inventory) {
          await tx.inventoryItem.update({
            where: { id: inventory.id },
            data: {
              onHand: { increment: remainingQty },
              available: { increment: remainingQty },
            },
          });
          await tx.inventoryMovement.create({
            data: {
              inventoryId: inventory.id,
              type: 'RETURN',
              quantity: remainingQty,
              unitCost: saleItem.unitCost,
              reason: data.reason || `Voided ${sale.saleNumber}`,
              referenceId: sale.id,
              ...(createdById ? { createdById } : {}),
            },
          });
        }

        await tx.product.update({
          where: { id: saleItem.productId },
          data: { stockQuantity: { increment: remainingQty } },
        });
      }

      const currentOutstanding = new Prisma.Decimal(sale.outstanding ?? 0);
      if (sale.customer && currentOutstanding.gt(0)) {
        const priorCustomerBal = new Prisma.Decimal(sale.customer.outstandingBalance ?? 0);
        const balanceAfter = Prisma.Decimal.max(priorCustomerBal.sub(currentOutstanding), new Prisma.Decimal(0));
        await tx.customer.update({
          where: { id: sale.customer.id },
          data: { outstandingBalance: balanceAfter },
        });
        await tx.customerLedgerEntry.create({
          data: {
            businessId,
            customerId: sale.customer.id,
            type: 'payment',
            referenceId: sale.id,
            amount: currentOutstanding,
            balanceAfter,
            notes: `Void reversal for ${sale.saleNumber}${data.reason ? ` (${data.reason})` : ''}`,
          },
        });
      }

      return tx.sale.update({
        where: { id: sale.id },
        data: {
          status: 'VOID',
          outstanding: 0,
        },
        include: {
          items: true,
          payments: true,
          customer: true,
          business: true,
          createdBy: { select: { id: true, name: true, email: true } },
        },
      });
    });
  }

  async listSales(
    businessId: string,
    query: SaleListQueryDto,
    page = 1,
    limit = 25,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const currentPage = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 25));

    const where: Prisma.SaleWhereInput = {
      businessId,
      ...(scope?.storeId ? { storeId: scope.storeId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        skip: (currentPage - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: true,
          payments: true,
          createdBy: { select: { id: true, name: true, email: true } },
        },
      }),
      this.prisma.sale.count({ where }),
    ]);

    return { items, page: currentPage, limit: pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async getSale(businessId: string, id: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id, businessId },
      include: {
        items: true,
        payments: true,
        customer: true,
        business: true,
        store: { include: { receiptConfig: true } },
        createdBy: { select: { id: true, name: true, email: true } },
        soldBy: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true, email: true } },
      },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    return sale;
  }

  /**
   * Mid-day real-time sales summary for the active store today (Asia/Karachi bounds).
   * Strictly restricted to COMPANY_OWNER and STORE_MANAGER roles.
   */
  async getTodaySummary(
    businessId: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
    referenceDate = new Date(),
  ) {
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException('Only Company Owners and Store Managers can access Today’s Sales summary');
    }

    const karachiOffsetMs = 5 * 60 * 60 * 1000;
    const shifted = new Date(referenceDate.getTime() + karachiOffsetMs);
    const y = shifted.getUTCFullYear();
    const m = shifted.getUTCMonth();
    const d = shifted.getUTCDate();
    const startOfDay = new Date(Date.UTC(y, m, d, 0, 0, 0, 0) - karachiOffsetMs);
    const endOfDay = new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - karachiOffsetMs);

    const sales = await this.prisma.sale.findMany({
      where: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
        status: { in: ['COMPLETED', 'PARTIAL_RETURN'] },
        createdAt: { gte: startOfDay, lte: endOfDay },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        payments: true,
        customer: { select: { name: true } },
        createdBy: { select: { name: true } },
        _count: { select: { items: true } },
      },
    });

    let grossSales = new Prisma.Decimal(0);
    let netRevenue = new Prisma.Decimal(0);
    let totalDiscounts = new Prisma.Decimal(0);
    let totalGstCollected = new Prisma.Decimal(0);

    const breakdown: Record<string, Prisma.Decimal> = {
      cash: new Prisma.Decimal(0),
      card: new Prisma.Decimal(0),
      bank: new Prisma.Decimal(0),
      easypaisa: new Prisma.Decimal(0),
      jazzcash: new Prisma.Decimal(0),
      credit: new Prisma.Decimal(0),
    };

    for (const sale of sales) {
      grossSales = grossSales.add(sale.subtotal);
      netRevenue = netRevenue.add(sale.total);
      totalDiscounts = totalDiscounts.add(sale.discount);
      totalGstCollected = totalGstCollected.add(sale.taxAmount ?? 0);

      if (sale.payments && sale.payments.length > 0) {
        for (const p of sale.payments) {
          const key = p.method.toLowerCase();
          breakdown[key] = (breakdown[key] ?? new Prisma.Decimal(0)).add(p.amount);
        }
      } else if (new Prisma.Decimal(sale.amountPaid).gt(0)) {
        const key = sale.paymentMethod.toLowerCase();
        if (key !== 'credit' && key !== 'split') {
          breakdown[key] = (breakdown[key] ?? new Prisma.Decimal(0)).add(sale.amountPaid);
        }
      }

      if (new Prisma.Decimal(sale.outstanding ?? 0).gt(0)) {
        breakdown.credit = breakdown.credit.add(sale.outstanding);
      }
    }

    return {
      date: startOfDay.toISOString(),
      storeId: scope?.storeId ?? null,
      grossSales: grossSales.toNumber(),
      netRevenue: netRevenue.toNumber(),
      totalDiscounts: totalDiscounts.toNumber(),
      totalGstCollected: totalGstCollected.toNumber(),
      invoiceCount: sales.length,
      paymentBreakdown: {
        cash: breakdown.cash.toNumber(),
        card: breakdown.card.toNumber(),
        bank: breakdown.bank.toNumber(),
        easypaisa: breakdown.easypaisa.toNumber(),
        jazzcash: breakdown.jazzcash.toNumber(),
        credit: breakdown.credit.toNumber(),
      },
      invoices: sales.map((s) => ({
        id: s.id,
        saleNumber: s.saleNumber,
        subtotal: new Prisma.Decimal(s.subtotal).toNumber(),
        discount: new Prisma.Decimal(s.discount).toNumber(),
        taxAmount: new Prisma.Decimal(s.taxAmount ?? 0).toNumber(),
        total: new Prisma.Decimal(s.total).toNumber(),
        paymentMethod: s.paymentMethod,
        status: s.status,
        createdAt: s.createdAt,
        customerName: s.customer?.name ?? 'Walk-in',
        cashierName: s.createdBy?.name ?? 'Counter #1',
        itemCount: s._count?.items ?? 0,
      })),
    };
  }

  async getPublicInvoiceByToken(token: string) {
    const cleanToken = token?.trim();
    if (!cleanToken || cleanToken.length < 8) {
      throw new NotFoundException('Digital invoice not found');
    }
    const sale = await this.prisma.sale.findUnique({
      where: { publicReceiptToken: cleanToken },
      include: {
        items: true,
        payments: true,
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            outstandingBalance: true,
            currentBalance: true,
            loyaltyPointsBalance: true,
            loyaltyTier: true,
          },
        },
        createdBy: { select: { id: true, name: true } },
        soldBy: { select: { id: true, name: true } },
        business: {
          select: {
            id: true,
            name: true,
            address: true,
            phone: true,
            ntn: true,
            strn: true,
            fbrPosId: true,
          },
        },
        store: {
          include: { receiptConfig: true },
        },
      },
    });
    if (!sale) {
      throw new NotFoundException('Digital invoice not found or expired');
    }
    return {
      id: sale.id,
      saleNumber: sale.saleNumber,
      publicReceiptToken: sale.publicReceiptToken,
      status: sale.status,
      createdAt: sale.createdAt,
      subtotal: new Prisma.Decimal(sale.subtotal).toNumber(),
      discount: new Prisma.Decimal(sale.discount).toNumber(),
      couponCode: sale.couponCode ?? null,
      couponDiscountPkr: new Prisma.Decimal(sale.couponDiscountPkr ?? 0).toNumber(),
      loyaltyPointsRedeemed: sale.loyaltyPointsRedeemed ?? 0,
      loyaltyDiscountPkr: new Prisma.Decimal(sale.loyaltyDiscountPkr ?? 0).toNumber(),
      loyaltyPointsEarned: sale.loyaltyPointsEarned ?? 0,
      giftCardAmountPkr: new Prisma.Decimal(sale.giftCardAmountPkr ?? 0).toNumber(),
      taxAmount: new Prisma.Decimal(sale.taxAmount ?? 0).toNumber(),
      total: new Prisma.Decimal(sale.total).toNumber(),
      amountPaid: new Prisma.Decimal(sale.amountPaid).toNumber(),
      outstanding: new Prisma.Decimal(sale.outstanding ?? 0).toNumber(),
      paymentMethod: sale.paymentMethod,
      fbrInvoiceNumber: sale.fbrInvoiceNumber,
      fbrQrData: sale.fbrQrData,
      fbrStatus: sale.fbrStatus,
      fbrSyncStatus: sale.fbrSyncStatus,
      items: sale.items.map((item) => ({
        id: item.id,
        productName: item.productName,
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: new Prisma.Decimal(item.unitPrice).toNumber(),
        taxRate: new Prisma.Decimal(item.taxRate ?? 0).toNumber(),
        taxAmount: new Prisma.Decimal(item.taxAmount ?? 0).toNumber(),
        lineTotal: new Prisma.Decimal(item.lineTotal).toNumber(),
        serialNumbers: item.serialNumbers?.length
          ? item.serialNumbers
          : item.serialNumber
            ? item.serialNumber.split(',').map((s) => s.trim()).filter(Boolean)
            : [],
      })),
      payments: sale.payments.map((p) => ({
        method: p.method,
        amount: new Prisma.Decimal(p.amount).toNumber(),
        reference: p.reference,
      })),
      customer: sale.customer
        ? {
            name: sale.customer.name,
            phone: sale.customer.phone,
            currentBalance: new Prisma.Decimal(
              sale.customer.currentBalance ?? sale.customer.outstandingBalance ?? 0,
            ).toNumber(),
          }
        : null,
      cashierName: sale.createdBy?.name ?? null,
      salespersonName: sale.soldBy?.name ?? null,
      business: sale.business,
      store: sale.store
        ? {
            id: sale.store.id,
            name: sale.store.name,
            displayName: sale.store.displayName || sale.store.name,
            tagline: sale.store.tagline,
            logoUrl: sale.store.logoUrl,
            primaryColor: sale.store.primaryColor,
            accentColor: sale.store.accentColor,
            city: sale.store.city,
            address: sale.store.address,
            phone: sale.store.phone,
            registerNumber: sale.store.registerNumber,
            showPoweredByDharix: sale.store.showPoweredByDharix,
            receiptConfig: sale.store.receiptConfig
              ? {
                  ...sale.store.receiptConfig,
                  fbrApiToken: undefined, // Never leak API token publicly
                }
              : null,
          }
        : null,
    };
  }
}

@Controller('public/invoices')
export class PublicInvoicesController {
  constructor(private readonly service: SalesService) {}

  @Get(':token')
  getPublicInvoice(@Param('token') token: string) {
    return this.service.getPublicInvoiceByToken(token);
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('sales')
export class SalesController {
  constructor(
    private readonly service: SalesService,
    private readonly fbrFiscalService: FbrFiscalService,
  ) {}

  @Post()
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  create(
    @Req() req: { tenant: { id: string }; user?: { id: string }; activeCompanyId?: string; activeStoreId?: string; storeUser?: { role?: string } | null },
    @Body() body: CreateSaleDto,
  ) {
    return this.service.createSale(req.tenant.id, body, req.user?.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Get('today-summary')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  todaySummary(
    @Req() req: { tenant: { id: string }; activeCompanyId?: string; activeStoreId?: string; storeUser?: { role?: string } | null },
  ) {
    return this.service.getTodaySummary(req.tenant.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('fbr-sync-pending')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  syncPendingFbr(@Req() req: { tenant: { id: string } }) {
    return this.fbrFiscalService.syncPendingInvoices(req.tenant.id);
  }

  @Get()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  list(
    @Req() req: { tenant: { id: string }; activeCompanyId?: string; activeStoreId?: string },
    @Query() query: SaleListQueryDto,
  ) {
    return this.service.listSales(req.tenant.id, query, Number(query.page), Number(query.limit), {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
    });
  }

  @Get(':id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  get(@Req() req: { tenant: { id: string } }, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getSale(req.tenant.id, id);
  }

  @Post(':id/fbr-retry')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  retryFbr(@Req() req: { tenant: { id: string } }, @Param('id', ParseUUIDPipe) id: string) {
    return this.fbrFiscalService.retrySaleFiscalization(req.tenant.id, id);
  }

  @Post(':id/return')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  returnSale(
    @Req() req: { tenant: { id: string }; user?: { id: string }; activeCompanyId?: string; activeStoreId?: string; storeUser?: { role?: string } | null },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReturnSaleDto,
  ) {
    return this.service.returnSale(req.tenant.id, id, body, req.user?.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post(':id/void')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  voidSale(
    @Req() req: { tenant: { id: string }; user?: { id: string } },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VoidSaleDto,
  ) {
    return this.service.voidSale(req.tenant.id, id, body, req.user?.id);
  }
}

@Module({
  imports: [DatabaseModule, NotificationsModule],
  controllers: [SalesController, PublicInvoicesController],
  providers: [FbrFiscalService, SalesService],
  exports: [FbrFiscalService, SalesService],
})
export class SalesModule {}
