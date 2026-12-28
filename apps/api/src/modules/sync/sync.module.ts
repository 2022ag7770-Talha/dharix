import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsNumber, IsObject, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FbrFiscalService } from '../sales/fbr-fiscal.service';

export class SyncBatchOperationDto {
  @IsString() clientTransactionId!: string;
  @IsOptional() @IsString() offlineReceiptNumber?: string;
  @IsString() entityType!: string;
  @IsOptional() @IsString() clientCreatedAt?: string;
  @IsObject() payload!: Record<string, unknown>;
}

export class SyncBatchDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncBatchOperationDto)
  operations!: SyncBatchOperationDto[];
}

export class ResolveConflictDto {
  @IsIn(['REASSIGN_IMEI', 'ACKNOWLEDGE_STOCK_VARIANCE', 'APPROVE_KHATA_OVERLIMIT', 'DISMISS'])
  action!: 'REASSIGN_IMEI' | 'ACKNOWLEDGE_STOCK_VARIANCE' | 'APPROVE_KHATA_OVERLIMIT' | 'DISMISS';

  @IsOptional() @IsString() replacementSerialNumber?: string;
  @IsOptional() @IsBoolean() reconcileStockToZero?: boolean;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) newCreditLimit?: number;
  @IsOptional() @IsString() notes?: string;
}

type ScopedRequest = {
  tenant: { id: string };
  user: { id: string; name?: string; email?: string; isSuperAdmin?: boolean };
  company?: {
    id: string;
    planTier: string;
    subscriptionStatus: string;
    trialEndsAt: Date;
    updatedAt: Date;
  } | null;
  activeCompanyId?: string;
  activeStoreId?: string;
  storeUser?: { id?: string; role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON' } | null;
};

export interface SyncBatchItemResult {
  clientTransactionId: string;
  offlineReceiptNumber?: string | null;
  entityType: string;
  status: 'synced' | 'duplicate_ignored' | 'rejected' | 'failed';
  serverId?: string | null;
  serverReceiptNumber?: string | null;
  conflicts: Array<{ id?: string; conflictType: string; summary: string }>;
  error?: string;
}

function normalizeEntityType(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (key === 'sale' || key === 'sales') return 'Sale';
  if (key === 'salereturn' || key === 'sale_return' || key === 'returns') return 'SaleReturn';
  if (key === 'customercreate' || key === 'customer' || key === 'customers') return 'CustomerCreate';
  if (key === 'khatapayment' || key === 'khata_payment' || key === 'customer_payment') return 'KhataPayment';
  if (key === 'expense' || key === 'expenses') return 'Expense';
  if (key === 'staffclockevent' || key === 'staff_clock' || key === 'attendance') return 'StaffClockEvent';
  return raw;
}

@Injectable()
export class SyncService {
  private readonly fbrFiscalService: FbrFiscalService;

  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() fbrFiscalService?: FbrFiscalService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {
    this.fbrFiscalService = fbrFiscalService ?? new FbrFiscalService(prisma);
  }

  /**
   * Case D: Allow queued offline transactions created BEFORE trial expiry / suspension to sync cleanly.
   */
  private isBlockedBySubscriptionWindow(
    company: ScopedRequest['company'],
    clientCreatedAt: Date,
  ): string | null {
    if (!company) return null;
    const isExpired =
      company.subscriptionStatus === 'EXPIRED' ||
      (company.planTier === 'TRIAL' &&
        company.subscriptionStatus === 'TRIALING' &&
        company.trialEndsAt &&
        new Date(company.trialEndsAt).getTime() < Date.now());

    if (isExpired && company.trialEndsAt) {
      if (clientCreatedAt.getTime() <= new Date(company.trialEndsAt).getTime()) {
        // Legitimate historical offline transaction created BEFORE trial ended -> allow sync!
        return null;
      }
      return 'TRIAL_EXPIRED: Transaction was created after the 3-day free trial ended';
    }

    if (company.subscriptionStatus === 'SUSPENDED') {
      if (company.updatedAt && clientCreatedAt.getTime() <= new Date(company.updatedAt).getTime()) {
        return null;
      }
      return 'COMPANY_SUSPENDED: Transaction was created after account suspension';
    }

    return null;
  }

  async processBatch(
    businessId: string,
    userId: string,
    data: SyncBatchDto,
    scope?: {
      companyId?: string;
      storeId?: string;
      storeRole?: string;
      company?: ScopedRequest['company'];
    },
  ): Promise<{
    processedCount: number;
    syncedCount: number;
    duplicateCount: number;
    conflictCount: number;
    failedCount: number;
    results: SyncBatchItemResult[];
  }> {
    if (!data.operations || data.operations.length === 0) {
      return { processedCount: 0, syncedCount: 0, duplicateCount: 0, conflictCount: 0, failedCount: 0, results: [] };
    }

    // Sort chronologically so CustomerCreate precedes Sales, and Khata payments & credit sales apply in order
    const ordered = [...data.operations].sort((a, b) => {
      const aTime = a.clientCreatedAt ? new Date(a.clientCreatedAt).getTime() : 0;
      const bTime = b.clientCreatedAt ? new Date(b.clientCreatedAt).getTime() : 0;
      return aTime - bTime;
    });

    const tempCustomerMap = new Map<string, string>();
    const results: SyncBatchItemResult[] = [];
    let syncedCount = 0;
    let duplicateCount = 0;
    let conflictCount = 0;
    let failedCount = 0;

    for (const op of ordered) {
      const entityType = normalizeEntityType(op.entityType);
      const clientCreatedAt = op.clientCreatedAt ? new Date(op.clientCreatedAt) : new Date();
      const windowBlock = this.isBlockedBySubscriptionWindow(scope?.company, clientCreatedAt);

      if (windowBlock) {
        failedCount += 1;
        results.push({
          clientTransactionId: op.clientTransactionId,
          offlineReceiptNumber: op.offlineReceiptNumber ?? null,
          entityType,
          status: 'rejected',
          conflicts: [],
          error: windowBlock,
        });
        continue;
      }

      try {
        let itemResult: SyncBatchItemResult;
        if (entityType === 'CustomerCreate') {
          itemResult = await this.syncCustomerCreate(businessId, op, scope, tempCustomerMap);
        } else if (entityType === 'Sale') {
          itemResult = await this.syncSale(businessId, userId, op, clientCreatedAt, scope, tempCustomerMap);
        } else if (entityType === 'KhataPayment') {
          itemResult = await this.syncKhataPayment(businessId, userId, op, clientCreatedAt, scope, tempCustomerMap);
        } else if (entityType === 'Expense') {
          itemResult = await this.syncExpense(businessId, userId, op, clientCreatedAt, scope);
        } else if (entityType === 'StaffClockEvent') {
          itemResult = await this.syncStaffClockEvent(businessId, userId, op, clientCreatedAt, scope);
        } else if (entityType === 'SaleReturn') {
          itemResult = await this.syncSaleReturn(businessId, userId, op, scope);
        } else {
          itemResult = {
            clientTransactionId: op.clientTransactionId,
            offlineReceiptNumber: op.offlineReceiptNumber ?? null,
            entityType,
            status: 'rejected',
            conflicts: [],
            error: `Unsupported sync entity type: ${op.entityType}`,
          };
        }

        results.push(itemResult);
        if (itemResult.status === 'synced') syncedCount += 1;
        else if (itemResult.status === 'duplicate_ignored') duplicateCount += 1;
        else failedCount += 1;
        conflictCount += itemResult.conflicts.length;
      } catch (err) {
        failedCount += 1;
        results.push({
          clientTransactionId: op.clientTransactionId,
          offlineReceiptNumber: op.offlineReceiptNumber ?? null,
          entityType,
          status: 'failed',
          conflicts: [],
          error: err instanceof Error ? err.message : 'Sync operation failed',
        });
      }
    }

    return {
      processedCount: results.length,
      syncedCount,
      duplicateCount,
      conflictCount,
      failedCount,
      results,
    };
  }

  private async syncCustomerCreate(
    businessId: string,
    op: SyncBatchOperationDto,
    scope: { companyId?: string; storeId?: string } | undefined,
    tempCustomerMap: Map<string, string>,
  ): Promise<SyncBatchItemResult> {
    const payload = op.payload as {
      tempCustomerId?: string;
      name?: string;
      phone?: string;
      whatsappNumber?: string;
      customerType?: string;
      creditLimit?: number;
      notes?: string;
    };

    const existing = await this.prisma.customer.findUnique({
      where: { clientTransactionId: op.clientTransactionId },
    });
    if (existing) {
      if (payload.tempCustomerId) tempCustomerMap.set(payload.tempCustomerId, existing.id);
      return {
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? null,
        entityType: 'CustomerCreate',
        status: 'duplicate_ignored',
        serverId: existing.id,
        serverReceiptNumber: existing.name,
        conflicts: [],
      };
    }

    const phone = payload.phone?.trim() || undefined;
    if (phone) {
      const existingByPhone = await this.prisma.customer.findFirst({
        where: { businessId, phone, isActive: true },
      });
      if (existingByPhone) {
        if (payload.tempCustomerId) tempCustomerMap.set(payload.tempCustomerId, existingByPhone.id);
        return {
          clientTransactionId: op.clientTransactionId,
          offlineReceiptNumber: op.offlineReceiptNumber ?? null,
          entityType: 'CustomerCreate',
          status: 'synced',
          serverId: existingByPhone.id,
          serverReceiptNumber: existingByPhone.name,
          conflicts: [],
        };
      }
    }

    const created = await this.prisma.customer.create({
      data: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
        clientTransactionId: op.clientTransactionId,
        name: (payload.name || 'Walk-in Customer').trim(),
        phone,
        whatsappNumber: payload.whatsappNumber?.trim() || phone,
        customerType: payload.customerType || (payload.creditLimit && payload.creditLimit > 0 ? 'KHATA' : 'REGULAR'),
        creditLimit: payload.creditLimit ? new Prisma.Decimal(payload.creditLimit) : undefined,
        notes: payload.notes?.trim() || undefined,
      },
    });

    if (payload.tempCustomerId) {
      tempCustomerMap.set(payload.tempCustomerId, created.id);
    }

    return {
      clientTransactionId: op.clientTransactionId,
      offlineReceiptNumber: op.offlineReceiptNumber ?? null,
      entityType: 'CustomerCreate',
      status: 'synced',
      serverId: created.id,
      serverReceiptNumber: created.name,
      conflicts: [],
    };
  }

  private async syncSale(
    businessId: string,
    userId: string,
    op: SyncBatchOperationDto,
    clientCreatedAt: Date,
    scope: { companyId?: string; storeId?: string; storeRole?: string } | undefined,
    tempCustomerMap: Map<string, string>,
  ): Promise<SyncBatchItemResult> {
    // 1. Strict Idempotency Check on clientTransactionId
    const existingSale = await this.prisma.sale.findUnique({
      where: { clientTransactionId: op.clientTransactionId },
      select: { id: true, saleNumber: true },
    });
    if (existingSale) {
      return {
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? null,
        entityType: 'Sale',
        status: 'duplicate_ignored',
        serverId: existingSale.id,
        serverReceiptNumber: existingSale.saleNumber,
        conflicts: [],
      };
    }

    const payload = op.payload as {
      items?: Array<{ productId: string; quantity: number; serialNumbers?: string[]; capturedSerials?: string[] }>;
      customerId?: string;
      amountPaid?: number;
      paymentMethod?: string;
      discount?: number;
      taxRate?: number;
      payments?: Array<{ method: string; amount: number; reference?: string }>;
      shiftId?: string;
      soldByUserId?: string;
      creditedSalespersonId?: string;
      approvedByUserId?: string;
      overrideReason?: string;
      couponCode?: string;
      couponDiscountPkr?: number;
      loyaltyPointsToRedeem?: number;
      loyaltyPointsRedeemed?: number;
      loyaltyDiscountPkr?: number;
      giftCardRedemptions?: Array<{ cardCode: string; amountPkr?: number }>;
    };

    const itemsInput = payload.items ?? [];
    if (itemsInput.length === 0) {
      throw new BadRequestException('Offline sale payload contains no line items');
    }

    const resolvedCustomerId = payload.customerId
      ? tempCustomerMap.get(payload.customerId) ??
        (payload.customerId.startsWith('offline-cust-') ? undefined : payload.customerId)
      : undefined;

    const syncResult = await this.prisma.$transaction(async (tx) => {
      const productIds = Array.from(new Set(itemsInput.map((i) => i.productId)));
      const products = await tx.product.findMany({
        where: { businessId, id: { in: productIds } },
        include: {
          inventoryItems: true,
          category: { select: { id: true, customCommissionPercent: true } },
        },
      });

      const business =
        typeof tx.business?.findUnique === 'function'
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
              },
            })
          : null;

      const customer = resolvedCustomerId
        ? await tx.customer.findFirst({ where: { id: resolvedCustomerId, businessId } })
        : null;

      const lines = itemsInput.map((item) => {
        const product = products.find((p) => p.id === item.productId);
        if (!product) {
          throw new BadRequestException(`Product ${item.productId} no longer exists`);
        }
        const unitPrice = new Prisma.Decimal(product.salePrice);
        const unitCost = new Prisma.Decimal(product.costPrice);
        const lineTotal = unitPrice.mul(item.quantity);
        const serialNumbers = (item.serialNumbers ?? item.capturedSerials ?? [])
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          product,
          inventory: product.inventoryItems[0] ?? null,
          quantity: item.quantity,
          unitPrice,
          unitCost,
          lineTotal,
          serialNumbers,
        };
      });

      const subtotal = lines.reduce((sum, l) => sum.add(l.lineTotal), new Prisma.Decimal(0));
      const couponDiscountPkr = new Prisma.Decimal(payload.couponDiscountPkr ?? 0);
      const loyaltyDiscountPkr = new Prisma.Decimal(payload.loyaltyDiscountPkr ?? 0);
      const loyaltyPointsRedeemed = Math.max(0, Math.floor(payload.loyaltyPointsToRedeem ?? payload.loyaltyPointsRedeemed ?? 0));
      const discount = Prisma.Decimal.min(
        new Prisma.Decimal(payload.discount ?? 0).add(couponDiscountPkr).add(loyaltyDiscountPkr),
        subtotal,
      );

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
        overrideTaxRate: payload.taxRate,
        businessDefaultTaxRate: business?.defaultTaxRate,
      });

      const taxAmount = gstBreakdown.totalTax;
      const total = gstBreakdown.grandTotal;
      const saleNumber = `INV-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 4).toUpperCase()}`;

      const giftCardRedemptions = payload.giftCardRedemptions ?? [];
      const giftCardPlannedTotal = giftCardRedemptions.reduce(
        (acc, g) => acc.add(new Prisma.Decimal(g.amountPkr ?? 0)),
        new Prisma.Decimal(0),
      );
      const splitSum =
        payload.payments && payload.payments.length > 0
          ? payload.payments.reduce((acc, leg) => acc.add(new Prisma.Decimal(leg.amount)), new Prisma.Decimal(0))
          : null;
      const cashDigitalTendered =
        splitSum ??
        (payload.paymentMethod === 'gift_card'
          ? new Prisma.Decimal(0)
          : new Prisma.Decimal(payload.amountPaid ?? total));
      const tendered = cashDigitalTendered.add(giftCardPlannedTotal);
      const amountPaid = tendered.gt(total) ? total : tendered;
      const outstanding = Prisma.Decimal.max(total.sub(amountPaid), new Prisma.Decimal(0));

      const sale = await tx.sale.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          ...(payload.shiftId ? { shiftId: payload.shiftId } : {}),
          customerId: customer?.id,
          createdById: userId,
          soldByUserId: payload.creditedSalespersonId || payload.soldByUserId || userId,
          ...(payload.approvedByUserId ? { approvedByUserId: payload.approvedByUserId } : {}),
          ...(payload.overrideReason ? { overrideReason: payload.overrideReason } : {}),
          clientTransactionId: op.clientTransactionId,
          offlineReceiptNumber: op.offlineReceiptNumber ?? undefined,
          saleNumber,
          subtotal,
          discount,
          ...(payload.couponCode ? { couponCode: payload.couponCode.trim().toUpperCase(), couponDiscountPkr } : {}),
          ...(loyaltyPointsRedeemed > 0 ? { loyaltyPointsRedeemed, loyaltyDiscountPkr } : {}),
          ...(giftCardPlannedTotal.gt(0) ? { giftCardAmountPkr: giftCardPlannedTotal } : {}),
          taxAmount,
          total,
          amountPaid,
          outstanding,
          paymentMethod: payload.paymentMethod || 'cash',
          createdAt: clientCreatedAt,
        },
      });

      // Reconcile offline Promo Coupon, Loyalty Points & Gift Card redemptions idempotently
      const syncCompanyId =
        scope?.companyId ??
        (typeof tx.company?.findUnique === 'function'
          ? (await tx.company.findUnique({ where: { businessId }, select: { id: true } }))?.id
          : undefined);

      if (payload.couponCode && syncCompanyId && typeof tx.promoCoupon?.findUnique === 'function') {
        const c = await tx.promoCoupon.findUnique({
          where: { companyId_code: { companyId: syncCompanyId, code: payload.couponCode.trim().toUpperCase() } },
        });
        if (c) {
          await tx.promoCoupon.update({ where: { id: c.id }, data: { timesUsed: { increment: 1 } } });
          if (typeof tx.couponRedemption?.create === 'function') {
            await tx.couponRedemption.create({
              data: {
                couponId: c.id,
                companyId: syncCompanyId,
                storeId: scope?.storeId || null,
                saleId: sale.id,
                customerId: customer?.id || null,
                discountAppliedPkr: couponDiscountPkr,
              },
            });
          }
        }
      }

      if (giftCardRedemptions.length > 0 && syncCompanyId && typeof tx.giftCard?.findUnique === 'function') {
        for (const g of giftCardRedemptions) {
          const card = await tx.giftCard.findUnique({
            where: { companyId_cardCode: { companyId: syncCompanyId, cardCode: g.cardCode.trim().toUpperCase() } },
          });
          if (!card || card.status !== 'ACTIVE') continue;
          const cardBal = new Prisma.Decimal(card.currentBalancePkr);
          const deduct = Prisma.Decimal.min(cardBal, new Prisma.Decimal(g.amountPkr ?? cardBal)).toDecimalPlaces(2);
          if (deduct.lte(0)) continue;
          const nextBal = cardBal.sub(deduct).toDecimalPlaces(2);
          await tx.giftCard.update({
            where: { id: card.id },
            data: { currentBalancePkr: nextBal, status: nextBal.lte(0) ? 'DEPLETED' : 'ACTIVE' },
          });
          if (typeof tx.giftCardTransaction?.create === 'function') {
            await tx.giftCardTransaction.create({
              data: {
                giftCardId: card.id,
                storeId: scope?.storeId || null,
                saleId: sale.id,
                type: 'REDEEMED',
                paymentMethod: 'GIFT_CARD',
                amountPkr: deduct,
                balanceAfterPkr: nextBal,
                notes: `Synced offline redemption on ${sale.saleNumber}`,
              },
            });
          }
        }
      }

      if (customer && syncCompanyId && typeof tx.loyaltyLedgerEntry?.create === 'function') {
        let ptsBal = Number((customer as { loyaltyPointsBalance?: number }).loyaltyPointsBalance ?? 0);
        if (loyaltyPointsRedeemed > 0) {
          const actualDeduct = Math.min(ptsBal, loyaltyPointsRedeemed);
          ptsBal = Math.max(0, ptsBal - actualDeduct);
          if (actualDeduct > 0) {
            await tx.loyaltyLedgerEntry.create({
              data: {
                companyId: syncCompanyId,
                storeId: scope?.storeId || null,
                customerId: customer.id,
                saleId: sale.id,
                entryType: 'REDEEMED_AT_POS',
                pointsDelta: -actualDeduct,
                balanceAfter: ptsBal,
                notes: `Synced offline redemption on ${sale.saleNumber}`,
              },
            });
            await tx.customer.update({
              where: { id: customer.id },
              data: { loyaltyPointsBalance: ptsBal },
            });
          }
        }
      }

      const loggedConflicts: Array<{ id?: string; conflictType: string; summary: string }> = [];

      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx]!;
        const taxInfo = gstBreakdown.itemTaxes[idx]!;
        let itemConflictStatus: string | null = null;
        const duplicateImeis: Array<{ serialNumber: string; existingSaleId?: string | null; serialId?: string }> = [];

        // Case A: Check duplicate IMEI / Serial sold offline across registers
        if (line.serialNumbers.length > 0 && typeof tx.productSerial?.findFirst === 'function') {
          for (const sn of line.serialNumbers) {
            const existingSerial = await tx.productSerial.findFirst({
              where: { businessId, serialNumber: sn },
            });
            if (existingSerial && existingSerial.status === 'SOLD') {
              itemConflictStatus = 'DUPLICATE_IMEI_CONFLICT';
              duplicateImeis.push({
                serialNumber: sn,
                existingSaleId: existingSerial.saleId,
                serialId: existingSerial.id,
              });
            }
          }
        }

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
            ...(itemConflictStatus ? { conflictStatus: itemConflictStatus } : {}),
          },
        });

        // Update / create ProductSerials and log Case A conflict if duplicate IMEI detected
        if (line.serialNumbers.length > 0 && typeof tx.productSerial?.findFirst === 'function') {
          for (const sn of line.serialNumbers) {
            const dup = duplicateImeis.find((d) => d.serialNumber === sn);
            if (dup && dup.serialId) {
              await tx.productSerial.update({
                where: { id: dup.serialId },
                data: { conflictStatus: 'DUPLICATE_IMEI_CONFLICT' },
              });
              const summary = `Duplicate IMEI/Serial "${sn}" on ${line.product.name} (${sale.saleNumber}) was already sold on another terminal`;
              const conflict = await tx.syncConflict.create({
                data: {
                  businessId,
                  ...(scope?.companyId ? { companyId: scope.companyId } : {}),
                  ...(scope?.storeId ? { storeId: scope.storeId } : {}),
                  clientTransactionId: op.clientTransactionId,
                  offlineReceiptNumber: op.offlineReceiptNumber ?? undefined,
                  conflictType: 'DUPLICATE_IMEI_CONFLICT',
                  entityType: 'sale_item',
                  entityId: createdSaleItem.id,
                  summary,
                  details: {
                    saleId: sale.id,
                    saleNumber: sale.saleNumber,
                    saleItemId: createdSaleItem.id,
                    productId: line.product.id,
                    productName: line.product.name,
                    serialNumber: sn,
                    existingSerialId: dup.serialId,
                    existingSaleId: dup.existingSaleId ?? null,
                  },
                },
              });
              loggedConflicts.push({ id: conflict.id, conflictType: conflict.conflictType, summary });
            } else {
              const existingSerial = await tx.productSerial.findFirst({
                where: { businessId, serialNumber: sn },
              });
              if (existingSerial) {
                await tx.productSerial.update({
                  where: { id: existingSerial.id },
                  data: {
                    status: 'SOLD',
                    saleId: sale.id,
                    saleItemId: createdSaleItem.id,
                    soldAt: clientCreatedAt,
                  },
                });
              } else {
                await tx.productSerial.create({
                  data: {
                    businessId,
                    ...(scope?.companyId ? { companyId: scope.companyId } : {}),
                    ...(scope?.storeId ? { storeId: scope.storeId } : {}),
                    productId: line.product.id,
                    serialNumber: sn,
                    status: 'SOLD',
                    saleId: sale.id,
                    saleItemId: createdSaleItem.id,
                    soldAt: clientCreatedAt,
                  },
                });
              }
            }
          }
        }

        // Case B: Deterministic Offline Stock Deduction (allow temporary negative stock + log NEGATIVE_STOCK_CONFLICT)
        if (line.inventory) {
          const updatedInv = await tx.inventoryItem.update({
            where: { id: line.inventory.id },
            data: {
              onHand: { decrement: line.quantity },
              available: { decrement: line.quantity },
            },
          });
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
              reason: `Offline Sync Sale (${op.offlineReceiptNumber || sale.saleNumber})`,
              referenceId: sale.id,
              createdById: userId,
            },
          });

          if (updatedInv.available < 0) {
            const summary = `Negative stock (${updatedInv.available} ${line.product.unit}) on ${line.product.name} (${line.product.sku}) after syncing ${sale.saleNumber}`;
            const conflict = await tx.syncConflict.create({
              data: {
                businessId,
                ...(scope?.companyId ? { companyId: scope.companyId } : {}),
                ...(scope?.storeId ? { storeId: scope.storeId } : {}),
                clientTransactionId: op.clientTransactionId,
                offlineReceiptNumber: op.offlineReceiptNumber ?? undefined,
                conflictType: 'NEGATIVE_STOCK_CONFLICT',
                entityType: 'inventory',
                entityId: updatedInv.id,
                summary,
                details: {
                  saleId: sale.id,
                  saleNumber: sale.saleNumber,
                  productId: line.product.id,
                  productName: line.product.name,
                  sku: line.product.sku,
                  inventoryId: updatedInv.id,
                  resultingStock: updatedInv.available,
                },
              },
            });
            loggedConflicts.push({ id: conflict.id, conflictType: conflict.conflictType, summary });
          }
        }
      }

      // Record Payments
      if (payload.payments && payload.payments.length > 0) {
        let remaining = amountPaid;
        for (const leg of payload.payments) {
          if (remaining.lte(0)) break;
          const amt = Prisma.Decimal.min(new Prisma.Decimal(leg.amount), remaining);
          await tx.payment.create({
            data: {
              saleId: sale.id,
              amount: amt,
              method: leg.method,
              reference: leg.reference,
              createdAt: clientCreatedAt,
            },
          });
          remaining = remaining.sub(amt);
        }
      } else if (amountPaid.gt(0)) {
        await tx.payment.create({
          data: {
            saleId: sale.id,
            amount: amountPaid,
            method: payload.paymentMethod || 'cash',
            createdAt: clientCreatedAt,
          },
        });
      }

      // Case C: Customer Khata Balance & Over-Limit Conflict Flagging (never drop the ledger entry)
      if (customer && outstanding.gt(0)) {
        const balanceAfter = new Prisma.Decimal(customer.outstandingBalance ?? 0).add(outstanding);
        await tx.customer.update({
          where: { id: customer.id },
          data: { outstandingBalance: balanceAfter, currentBalance: balanceAfter },
        });
        await tx.customerLedgerEntry.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            ...(payload.shiftId ? { shiftId: payload.shiftId } : {}),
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
            recordedByUserId: userId,
            notes: `Synced offline sale ${op.offlineReceiptNumber || sale.saleNumber}`,
            createdAt: clientCreatedAt,
          },
        });

        const limit = customer.creditLimit !== null ? new Prisma.Decimal(customer.creditLimit) : new Prisma.Decimal(0);
        if (limit.gt(0) && balanceAfter.gt(limit)) {
          const overage = balanceAfter.sub(limit).toDecimalPlaces(2);
          const summary = `${customer.name} exceeded Khata credit limit (Rs. ${limit.toFixed(0)}) by Rs. ${overage.toFixed(0)} after syncing ${sale.saleNumber}`;
          const conflict = await tx.syncConflict.create({
            data: {
              businessId,
              ...(scope?.companyId ? { companyId: scope.companyId } : {}),
              ...(scope?.storeId ? { storeId: scope.storeId } : {}),
              clientTransactionId: op.clientTransactionId,
              offlineReceiptNumber: op.offlineReceiptNumber ?? undefined,
              conflictType: 'KHATA_LIMIT_CONFLICT',
              entityType: 'customer',
              entityId: customer.id,
              summary,
              details: {
                customerId: customer.id,
                customerName: customer.name,
                saleId: sale.id,
                saleNumber: sale.saleNumber,
                creditLimit: limit.toNumber(),
                resultingBalance: balanceAfter.toNumber(),
                overage: overage.toNumber(),
              },
            },
          });
          loggedConflicts.push({ id: conflict.id, conflictType: conflict.conflictType, summary });
        }
      }

      // Record Commission for offline sale if salesperson has active commission profile
      const creditedStaffId = payload.soldByUserId || userId;
      if (typeof tx.storeUser?.findFirst === 'function' && typeof tx.commissionLedger?.create === 'function') {
        const staffProfile = await tx.storeUser.findFirst({
          where: {
            userId: creditedStaffId,
            isActive: true,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          },
        });
        if (staffProfile && staffProfile.commissionType && staffProfile.commissionType !== 'NONE') {
          const netSaleBasis = Prisma.Decimal.max(subtotal.sub(discount), new Prisma.Decimal(0));
          const defaultRate = new Prisma.Decimal(staffProfile.commissionRate ?? 0);
          let commAmount = new Prisma.Decimal(0);
          if (staffProfile.commissionType === 'FLAT_PER_ITEM') {
            commAmount = defaultRate.mul(lines.reduce((s, l) => s + l.quantity, 0)).toDecimalPlaces(2);
          } else {
            for (let idx = 0; idx < lines.length; idx++) {
              const line = lines[idx]!;
              const taxInfo = gstBreakdown.itemTaxes[idx]!;
              const lineNet = Prisma.Decimal.max(line.lineTotal.sub(taxInfo.lineDiscount), new Prisma.Decimal(0));
              const rate =
                line.product.customCommissionPercent !== null && line.product.customCommissionPercent !== undefined
                  ? new Prisma.Decimal(line.product.customCommissionPercent)
                  : line.product.category?.customCommissionPercent !== null &&
                      line.product.category?.customCommissionPercent !== undefined
                    ? new Prisma.Decimal(line.product.category.customCommissionPercent)
                    : defaultRate;
              if (rate.gt(0) && lineNet.gt(0)) {
                commAmount = commAmount.add(lineNet.mul(rate).div(100));
              }
            }
            commAmount = commAmount.toDecimalPlaces(2);
          }
          if (commAmount.gt(0)) {
            await tx.commissionLedger.create({
              data: {
                businessId,
                ...(scope?.companyId ? { companyId: scope.companyId } : {}),
                ...(scope?.storeId ? { storeId: scope.storeId } : {}),
                staffUserId: creditedStaffId,
                saleId: sale.id,
                entryType: 'EARNED_ON_SALE',
                netSaleBasis,
                commissionAmount: commAmount,
                notes: `Commission earned on offline synced sale ${sale.saleNumber}`,
                createdAt: clientCreatedAt,
              },
            });
          }
        }
      }

      return {
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? null,
        entityType: 'Sale' as const,
        status: 'synced' as const,
        serverId: sale.id,
        serverReceiptNumber: sale.saleNumber,
        conflicts: loggedConflicts,
      };
    });

    if (this.notificationsService && (scope?.storeId || scope?.companyId)) {
      void this.notificationsService
        .checkAndNotifyLowStock({
          businessId,
          companyId: scope?.companyId,
          storeId: scope?.storeId,
          productIds: Array.from(new Set(itemsInput.map((i) => i.productId))),
        })
        .catch(() => {});
    }

    return syncResult;
  }

  private async syncKhataPayment(
    businessId: string,
    userId: string,
    op: SyncBatchOperationDto,
    clientCreatedAt: Date,
    scope: { companyId?: string; storeId?: string } | undefined,
    tempCustomerMap: Map<string, string>,
  ): Promise<SyncBatchItemResult> {
    const existing = await this.prisma.customerLedgerEntry.findUnique({
      where: { clientTransactionId: op.clientTransactionId },
      select: { id: true, referenceNumber: true },
    });
    if (existing) {
      return {
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? null,
        entityType: 'KhataPayment',
        status: 'duplicate_ignored',
        serverId: existing.id,
        serverReceiptNumber: existing.referenceNumber,
        conflicts: [],
      };
    }

    const payload = op.payload as {
      customerId?: string;
      amount?: number;
      paymentMethod?: string;
      referenceNumber?: string;
      notes?: string;
      shiftId?: string;
    };

    const resolvedCustomerId = payload.customerId
      ? tempCustomerMap.get(payload.customerId) ?? payload.customerId
      : undefined;
    if (!resolvedCustomerId) {
      throw new BadRequestException('Customer ID is required for offline Khata payment');
    }

    const amount = new Prisma.Decimal(payload.amount ?? 0);
    if (amount.lte(0)) {
      throw new BadRequestException('Khata payment amount must be positive');
    }

    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({ where: { id: resolvedCustomerId, businessId } });
      if (!customer) throw new NotFoundException('Customer not found for offline Khata payment');

      const priorBal = new Prisma.Decimal(customer.outstandingBalance ?? 0);
      const balanceAfter = priorBal.sub(amount).toDecimalPlaces(2);
      const payRef = payload.referenceNumber?.trim() || `PAY-${new Date().getFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`;

      await tx.customer.update({
        where: { id: customer.id },
        data: {
          outstandingBalance: balanceAfter,
          currentBalance: balanceAfter,
          lastPaymentDate: clientCreatedAt,
        },
      });

      const entry = await tx.customerLedgerEntry.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          ...(payload.shiftId ? { shiftId: payload.shiftId } : {}),
          customerId: customer.id,
          clientTransactionId: op.clientTransactionId,
          type: 'payment',
          entryType: 'PAYMENT_RECEIVED',
          referenceNumber: payRef,
          amount,
          debitAmount: new Prisma.Decimal(0),
          creditAmount: amount,
          balanceAfter,
          runningBalance: balanceAfter,
          paymentMethod: payload.paymentMethod || 'CASH',
          recordedByUserId: userId,
          notes: payload.notes?.trim() || `Synced offline Khata payment (${op.offlineReceiptNumber || payRef})`,
          createdAt: clientCreatedAt,
        },
      });

      return {
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? null,
        entityType: 'KhataPayment',
        status: 'synced',
        serverId: entry.id,
        serverReceiptNumber: payRef,
        conflicts: [],
      };
    });
  }

  private async syncExpense(
    businessId: string,
    userId: string,
    op: SyncBatchOperationDto,
    clientCreatedAt: Date,
    scope: { companyId?: string; storeId?: string } | undefined,
  ): Promise<SyncBatchItemResult> {
    const existing = await this.prisma.expense.findUnique({
      where: { clientTransactionId: op.clientTransactionId },
      select: { id: true, referenceNumber: true },
    });
    if (existing) {
      return {
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? null,
        entityType: 'Expense',
        status: 'duplicate_ignored',
        serverId: existing.id,
        serverReceiptNumber: existing.referenceNumber,
        conflicts: [],
      };
    }

    const payload = op.payload as {
      categoryId?: string;
      category?: string;
      title?: string;
      description?: string;
      amount?: number;
      taxAmount?: number;
      paymentMethod?: string;
      vendorName?: string;
      referenceNumber?: string;
      shiftId?: string;
      notes?: string;
    };

    const created = await this.prisma.expense.create({
      data: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
        ...(payload.shiftId ? { shiftId: payload.shiftId } : {}),
        ...(payload.categoryId ? { categoryId: payload.categoryId } : {}),
        clientTransactionId: op.clientTransactionId,
        category: payload.category || 'Miscellaneous',
        title: payload.title || payload.description || 'Offline Expense',
        description: payload.description || payload.title || 'Offline Expense',
        amount: new Prisma.Decimal(payload.amount ?? 0),
        taxAmount: new Prisma.Decimal(payload.taxAmount ?? 0),
        paymentMethod: payload.paymentMethod || 'CASH_PETTY',
        vendorName: payload.vendorName,
        referenceNumber: payload.referenceNumber || op.offlineReceiptNumber,
        expenseDate: clientCreatedAt,
        recordedByUserId: userId,
        notes: payload.notes,
      },
    });

    return {
      clientTransactionId: op.clientTransactionId,
      offlineReceiptNumber: op.offlineReceiptNumber ?? null,
      entityType: 'Expense',
      status: 'synced',
      serverId: created.id,
      serverReceiptNumber: created.referenceNumber || created.title,
      conflicts: [],
    };
  }

  private async syncStaffClockEvent(
    businessId: string,
    userId: string,
    op: SyncBatchOperationDto,
    clientCreatedAt: Date,
    scope: { companyId?: string; storeId?: string } | undefined,
  ): Promise<SyncBatchItemResult> {
    const payload = op.payload as { action?: 'IN' | 'OUT'; staffUserId?: string; notes?: string };
    const targetUserId = payload.staffUserId || userId;
    const attendanceDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(clientCreatedAt);

    const existing = await this.prisma.staffAttendance.findUnique({
      where: {
        businessId_staffUserId_attendanceDate: {
          businessId,
          staffUserId: targetUserId,
          attendanceDate,
        },
      },
    });

    if (payload.action === 'OUT' && existing) {
      const workedMins = existing.clockInAt
        ? Math.max(1, Math.round((clientCreatedAt.getTime() - existing.clockInAt.getTime()) / 60000))
        : existing.totalWorkedMinutes;
      const updated = await this.prisma.staffAttendance.update({
        where: { id: existing.id },
        data: { clockOutAt: clientCreatedAt, totalWorkedMinutes: workedMins },
      });
      return {
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? null,
        entityType: 'StaffClockEvent',
        status: 'synced',
        serverId: updated.id,
        serverReceiptNumber: `${attendanceDate} OUT`,
        conflicts: [],
      };
    }

    if (existing) {
      return {
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? null,
        entityType: 'StaffClockEvent',
        status: 'duplicate_ignored',
        serverId: existing.id,
        serverReceiptNumber: `${attendanceDate} IN`,
        conflicts: [],
      };
    }

    const created = await this.prisma.staffAttendance.create({
      data: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
        staffUserId: targetUserId,
        attendanceDate,
        clockInAt: clientCreatedAt,
        status: 'PRESENT',
        clockInMethod: 'POS_PIN',
        notes: payload.notes || 'Synced offline clock-in',
      },
    });

    return {
      clientTransactionId: op.clientTransactionId,
      offlineReceiptNumber: op.offlineReceiptNumber ?? null,
      entityType: 'StaffClockEvent',
      status: 'synced',
      serverId: created.id,
      serverReceiptNumber: `${attendanceDate} IN`,
      conflicts: [],
    };
  }

  private async syncSaleReturn(
    businessId: string,
    userId: string,
    op: SyncBatchOperationDto,
    scope: { companyId?: string; storeId?: string } | undefined,
  ): Promise<SyncBatchItemResult> {
    const existing = await this.prisma.saleReturn.findUnique({
      where: { clientTransactionId: op.clientTransactionId },
      select: { id: true, returnReceiptNumber: true },
    });
    if (existing) {
      return {
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? null,
        entityType: 'SaleReturn',
        status: 'duplicate_ignored',
        serverId: existing.id,
        serverReceiptNumber: existing.returnReceiptNumber,
        conflicts: [],
      };
    }

    const payload = op.payload as {
      originalSaleId?: string;
      returnReason?: string;
      refundMethod?: string;
      totalRefundAmount?: number;
      taxRefunded?: number;
      notes?: string;
      shiftId?: string;
    };

    if (!payload.originalSaleId) {
      throw new BadRequestException('originalSaleId is required for offline SaleReturn sync');
    }

    const returnReceiptNumber = `RET-${new Date().getFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const created = await this.prisma.saleReturn.create({
      data: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
        ...(payload.shiftId ? { shiftId: payload.shiftId } : {}),
        originalSaleId: payload.originalSaleId,
        clientTransactionId: op.clientTransactionId,
        offlineReceiptNumber: op.offlineReceiptNumber ?? undefined,
        returnReceiptNumber,
        processedByUserId: userId,
        returnReason: payload.returnReason || 'OTHER',
        refundMethod: payload.refundMethod || 'CASH',
        totalRefundAmount: new Prisma.Decimal(payload.totalRefundAmount ?? 0),
        taxRefunded: new Prisma.Decimal(payload.taxRefunded ?? 0),
        netCashRefunded:
          (payload.refundMethod || 'CASH') === 'CASH'
            ? new Prisma.Decimal(payload.totalRefundAmount ?? 0)
            : new Prisma.Decimal(0),
        notes: payload.notes,
      },
    });

    return {
      clientTransactionId: op.clientTransactionId,
      offlineReceiptNumber: op.offlineReceiptNumber ?? null,
      entityType: 'SaleReturn',
      status: 'synced',
      serverId: created.id,
      serverReceiptNumber: created.returnReceiptNumber,
      conflicts: [],
    };
  }

  // ── Conflict Listing & Manager/Owner Resolution Actions ──

  async listConflicts(
    businessId: string,
    status?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    const where: Prisma.SyncConflictWhereInput = {
      businessId,
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(scope?.storeRole !== 'COMPANY_OWNER' && scope?.storeId
        ? { OR: [{ storeId: scope.storeId }, { storeId: null }] }
        : {}),
    };

    const [conflicts, unresolvedCount] = await Promise.all([
      this.prisma.syncConflict.findMany({
        where,
        include: {
          store: { select: { id: true, name: true, city: true } },
          resolvedBy: { select: { id: true, name: true } },
        },
        orderBy: [{ status: 'desc' }, { createdAt: 'desc' }],
        take: 50,
      }),
      this.prisma.syncConflict.count({
        where: {
          businessId,
          status: 'UNRESOLVED',
          ...(scope?.storeRole !== 'COMPANY_OWNER' && scope?.storeId
            ? { OR: [{ storeId: scope.storeId }, { storeId: null }] }
            : {}),
        },
      }),
    ]);

    return { unresolvedCount, conflicts };
  }

  async resolveConflict(
    businessId: string,
    conflictId: string,
    userId: string,
    data: ResolveConflictDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException('Only Company Owners and Store Managers can resolve sync conflicts');
    }

    return this.prisma.$transaction(async (tx) => {
      const conflict = await tx.syncConflict.findFirst({
        where: { id: conflictId, businessId },
      });
      if (!conflict) throw new NotFoundException('Sync conflict not found');
      if (conflict.status === 'RESOLVED') {
        return conflict;
      }

      const details = (conflict.details ?? {}) as Record<string, unknown>;

      if (data.action === 'REASSIGN_IMEI') {
        const replacement = data.replacementSerialNumber?.trim();
        if (!replacement) {
          throw new BadRequestException('Please enter a valid replacement IMEI / Serial number');
        }
        const saleItemId = String(details.saleItemId || conflict.entityId || '');
        const productId = String(details.productId || '');
        const saleId = String(details.saleId || '');
        const existingSerialId = String(details.existingSerialId || '');

        if (saleItemId && typeof tx.saleItem?.update === 'function') {
          await tx.saleItem.update({
            where: { id: saleItemId },
            data: {
              serialNumber: replacement,
              serialNumbers: [replacement],
              conflictStatus: null,
            },
          });
        }
        if (existingSerialId && typeof tx.productSerial?.update === 'function') {
          await tx.productSerial.update({
            where: { id: existingSerialId },
            data: { conflictStatus: null },
          });
        }
        if (productId && typeof tx.productSerial?.upsert === 'function') {
          await tx.productSerial.upsert({
            where: { businessId_serialNumber: { businessId, serialNumber: replacement } },
            update: {
              status: 'SOLD',
              conflictStatus: null,
              ...(saleId ? { saleId } : {}),
              ...(saleItemId ? { saleItemId } : {}),
              soldAt: new Date(),
            },
            create: {
              businessId,
              ...(scope?.companyId ? { companyId: scope.companyId } : {}),
              ...(scope?.storeId ? { storeId: scope.storeId } : {}),
              productId,
              serialNumber: replacement,
              status: 'SOLD',
              ...(saleId ? { saleId } : {}),
              ...(saleItemId ? { saleItemId } : {}),
              soldAt: new Date(),
            },
          });
        }
      } else if (data.action === 'ACKNOWLEDGE_STOCK_VARIANCE' && data.reconcileStockToZero) {
        const inventoryId = String(details.inventoryId || conflict.entityId || '');
        const productId = String(details.productId || '');
        if (inventoryId && typeof tx.inventoryItem?.findUnique === 'function') {
          const inv = await tx.inventoryItem.findUnique({ where: { id: inventoryId } });
          if (inv && inv.available < 0) {
            const diff = Math.abs(inv.available);
            await tx.inventoryItem.update({
              where: { id: inv.id },
              data: { onHand: 0, available: 0 },
            });
            if (productId) {
              await tx.product.update({
                where: { id: productId },
                data: { stockQuantity: 0 },
              });
            }
            await tx.inventoryMovement.create({
              data: {
                inventoryId: inv.id,
                type: 'ADJUSTMENT',
                quantity: diff,
                reason: data.notes?.trim() || 'Reconciled offline negative stock variance to 0',
                createdById: userId,
              },
            });
          }
        }
      } else if (data.action === 'APPROVE_KHATA_OVERLIMIT' && data.newCreditLimit !== undefined) {
        const customerId = String(details.customerId || conflict.entityId || '');
        if (customerId && typeof tx.customer?.update === 'function') {
          await tx.customer.update({
            where: { id: customerId },
            data: { creditLimit: new Prisma.Decimal(data.newCreditLimit) },
          });
        }
      }

      const resolved = await tx.syncConflict.update({
        where: { id: conflict.id },
        data: {
          status: 'RESOLVED',
          resolutionAction: data.action,
          resolutionNotes: data.notes?.trim() || `Resolved via ${data.action}`,
          resolvedByUserId: userId,
          resolvedAt: new Date(),
        },
        include: {
          resolvedBy: { select: { id: true, name: true } },
        },
      });

      if (typeof tx.auditLog?.create === 'function') {
        await tx.auditLog.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            actorUserId: userId,
            action: `SYNC_CONFLICT_${data.action}`,
            entityType: 'sync_conflict',
            entityId: resolved.id,
            reason: resolved.resolutionNotes || resolved.summary,
          },
        });
      }

      return resolved;
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('sync')
export class SyncController {
  constructor(private readonly service: SyncService) {}

  @Post('batch')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  processBatch(@Req() req: ScopedRequest, @Body() body: SyncBatchDto) {
    return this.service.processBatch(req.tenant.id, req.user.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      company: req.company,
    });
  }

  @Get('conflicts')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listConflicts(@Req() req: ScopedRequest, @Query('status') status?: string) {
    return this.service.listConflicts(req.tenant.id, status, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('conflicts/:id/resolve')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  resolveConflict(
    @Req() req: ScopedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ResolveConflictDto,
  ) {
    return this.service.resolveConflict(req.tenant.id, id, req.user.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }
}

@Module({
  imports: [DatabaseModule, NotificationsModule],
  controllers: [SyncController],
  providers: [SyncService, FbrFiscalService],
  exports: [SyncService],
})
export class SyncModule {}
