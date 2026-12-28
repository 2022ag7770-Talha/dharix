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
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { verifyManagerPin } from '../../common/utils/pin-hash';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { FbrFiscalService } from './fbr-fiscal.service';

export class ReturnLineInputDto {
  @IsString() originalSaleItemId!: string;
  @IsInt() @Min(1) quantityReturned!: number;
  @IsOptional() @IsString() serialNumber?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) serialNumbers?: string[];
  @IsIn(['RESELLABLE', 'DAMAGED_DEFECTIVE']) restockCondition!: 'RESELLABLE' | 'DAMAGED_DEFECTIVE';
}

export class ExchangeItemInputDto {
  @IsString() productId!: string;
  @IsInt() @Min(1) quantity!: number;
  @IsOptional() @IsArray() @IsString({ each: true }) serialNumbers?: string[];
}

export class ExchangePayloadDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ExchangeItemInputDto) items!: ExchangeItemInputDto[];
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) discount?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) taxRate?: number;
  @IsOptional() @IsIn(['cash', 'card', 'bank', 'easypaisa', 'jazzcash', 'credit']) paymentMethod?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amountPaid?: number;
  @IsOptional() @IsString() customerId?: string;
}

export class CreateSaleReturnDto {
  @IsString() originalSaleId!: string;
  @IsOptional() @IsString() shiftId?: string;
  @IsIn(['DEFECTIVE', 'WRONG_ITEM', 'CUSTOMER_CHANGED_MIND', 'WARRANTY_CLAIM', 'OTHER'])
  returnReason!: 'DEFECTIVE' | 'WRONG_ITEM' | 'CUSTOMER_CHANGED_MIND' | 'WARRANTY_CLAIM' | 'OTHER';
  @IsIn(['CASH', 'CARD', 'EASYPAISA', 'JAZZCASH', 'KHATA_CREDIT', 'EXCHANGE_OFFSET'])
  refundMethod!: 'CASH' | 'CARD' | 'EASYPAISA' | 'JAZZCASH' | 'KHATA_CREDIT' | 'EXCHANGE_OFFSET';
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() approvedByUserId?: string;
  @IsOptional() @IsString() overrideReason?: string;
  @IsOptional() @IsString() managerPin?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ReturnLineInputDto) items!: ReturnLineInputDto[];
  @IsOptional() @ValidateNested() @Type(() => ExchangePayloadDto) exchange?: ExchangePayloadDto;
}

type ScopedRequest = {
  tenant: { id: string };
  user?: { id: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  storeUser?: { role?: string } | null;
};

@Injectable()
export class SaleReturnsService {
  private readonly fbrFiscalService: FbrFiscalService;

  constructor(
    private readonly prisma: AppPrismaService,
    fbrFiscalService?: FbrFiscalService,
  ) {
    this.fbrFiscalService = fbrFiscalService ?? new FbrFiscalService(prisma);
  }

  private computeProportionalItemRefund(
    sale: { subtotal: Prisma.Decimal | number | string; discount: Prisma.Decimal | number | string },
    saleItem: {
      quantity: number;
      unitPrice: Prisma.Decimal | number | string;
      taxAmount?: Prisma.Decimal | number | string | null;
    },
    quantityReturned: number,
  ) {
    const subtotal = new Prisma.Decimal(sale.subtotal || 0);
    const totalDiscount = new Prisma.Decimal(sale.discount || 0);
    const unitPrice = new Prisma.Decimal(saleItem.unitPrice || 0);
    const grossLine = unitPrice.mul(quantityReturned);

    const proportionalDiscount =
      subtotal.gt(0) && totalDiscount.gt(0)
        ? grossLine.mul(totalDiscount).div(subtotal).toDecimalPlaces(2)
        : new Prisma.Decimal(0);

    const netTaxable = Prisma.Decimal.max(grossLine.sub(proportionalDiscount), new Prisma.Decimal(0));
    const itemTaxTotal = new Prisma.Decimal(saleItem.taxAmount ?? 0);
    const proportionalTax =
      saleItem.quantity > 0 && itemTaxTotal.gt(0)
        ? itemTaxTotal.mul(quantityReturned).div(saleItem.quantity).toDecimalPlaces(2)
        : new Prisma.Decimal(0);

    const lineRefundTotal = netTaxable.add(proportionalTax).toDecimalPlaces(2);
    const unitPriceRefunded =
      quantityReturned > 0 ? lineRefundTotal.div(quantityReturned).toDecimalPlaces(2) : new Prisma.Decimal(0);

    return {
      grossLine,
      proportionalDiscount,
      netTaxable,
      proportionalTax,
      lineRefundTotal,
      unitPriceRefunded,
    };
  }

  /**
   * Smart unified lookup across Receipt/Invoice #, IMEI/Serial #, and Customer Phone/Name.
   */
  async lookupInvoices(
    businessId: string,
    queryText?: string,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const q = (queryText ?? '').trim();

    let serialMatchedSaleIds: string[] = [];
    let matchedSerialValue: string | null = null;

    if (q) {
      const [serialRows, saleItemSerialRows] = await Promise.all([
        typeof this.prisma.productSerial?.findMany === 'function'
          ? this.prisma.productSerial.findMany({
              where: {
                businessId,
                serialNumber: { contains: q, mode: 'insensitive' },
                saleId: { not: null },
              },
              select: { saleId: true, serialNumber: true },
              take: 15,
            })
          : [],
        typeof this.prisma.saleItem?.findMany === 'function'
          ? this.prisma.saleItem.findMany({
              where: {
                sale: { businessId },
                OR: [
                  { serialNumber: { contains: q, mode: 'insensitive' } },
                  { serialNumbers: { has: q } },
                ],
              },
              select: { saleId: true, serialNumber: true, serialNumbers: true },
              take: 15,
            })
          : [],
      ]);

      const idSet = new Set<string>();
      for (const r of serialRows) {
        if (r.saleId) idSet.add(r.saleId);
        if (!matchedSerialValue && r.serialNumber) matchedSerialValue = r.serialNumber;
      }
      for (const r of saleItemSerialRows) {
        idSet.add(r.saleId);
        if (!matchedSerialValue) {
          const exactInArray = (r.serialNumbers ?? []).find((s) => s.toLowerCase().includes(q.toLowerCase()));
          matchedSerialValue = exactInArray || r.serialNumber || null;
        }
      }
      serialMatchedSaleIds = Array.from(idSet);
    }

    const where: Prisma.SaleWhereInput = {
      businessId,
      ...(scope?.storeId ? { storeId: scope.storeId } : {}),
      status: { not: 'VOID' },
      ...(q
        ? {
            OR: [
              { saleNumber: { contains: q, mode: 'insensitive' } },
              { customer: { phone: { contains: q, mode: 'insensitive' } } },
              { customer: { name: { contains: q, mode: 'insensitive' } } },
              ...(serialMatchedSaleIds.length > 0 ? [{ id: { in: serialMatchedSaleIds } }] : []),
            ],
          }
        : {}),
    };

    const sales = await this.prisma.sale.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 15,
      include: {
        customer: { select: { id: true, name: true, phone: true, outstandingBalance: true, creditLimit: true } },
        createdBy: { select: { id: true, name: true, email: true } },
        store: { select: { id: true, name: true, city: true, registerNumber: true } },
        payments: true,
        items: {
          include: {
            returnItems: { select: { serialNumber: true, quantityReturned: true, restockCondition: true } },
          },
        },
        returns: {
          select: {
            id: true,
            returnReceiptNumber: true,
            totalRefundAmount: true,
            isExchange: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    const productIds = Array.from(new Set(sales.flatMap((s) => s.items.map((i) => i.productId))));
    const productsMeta =
      productIds.length > 0
        ? await this.prisma.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, requiresSerial: true, trackSerials: true, serialLabel: true },
          })
        : [];
    const productMetaMap = new Map(productsMeta.map((p) => [p.id, p]));

    return sales.map((sale) => {
      const items = sale.items.map((item) => {
        const meta = productMetaMap.get(item.productId);
        const alreadyReturned = Math.max(item.quantityReturned ?? 0, item.returnedQuantity ?? 0);
        const remainingReturnable = Math.max(0, item.quantity - alreadyReturned);
        const originalSerials =
          (item.serialNumbers?.length ?? 0) > 0
            ? item.serialNumbers
            : item.serialNumber
              ? item.serialNumber.split(',').map((s) => s.trim()).filter(Boolean)
              : [];

        const returnedSerialSet = new Set(
          (item.returnItems ?? [])
            .flatMap((ri) => (ri.serialNumber ? ri.serialNumber.split(',').map((s) => s.trim().toLowerCase()) : []))
            .filter(Boolean),
        );
        const returnableSerials = originalSerials.filter((s) => !returnedSerialSet.has(s.toLowerCase()));

        const oneUnitMath = this.computeProportionalItemRefund(sale, item, 1);
        const isMatchedBySerial = Boolean(
          q &&
            originalSerials.some((sn) => sn.toLowerCase().includes(q.toLowerCase())),
        );

        return {
          id: item.id,
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          quantity: item.quantity,
          quantityReturned: alreadyReturned,
          remainingReturnable,
          unitPrice: Number(item.unitPrice),
          taxRate: Number(item.taxRate ?? 0),
          taxAmount: Number(item.taxAmount ?? 0),
          lineTotal: Number(item.lineTotal),
          proportionalNetUnitPrice: oneUnitMath.unitPriceRefunded.toNumber(),
          proportionalUnitDiscount: oneUnitMath.proportionalDiscount.toNumber(),
          proportionalUnitTax: oneUnitMath.proportionalTax.toNumber(),
          requiresSerial: Boolean(meta?.requiresSerial || meta?.trackSerials || originalSerials.length > 0),
          serialLabel: meta?.serialLabel || 'IMEI / Serial',
          originalSerials,
          returnableSerials,
          isMatchedBySerial,
        };
      });

      const hasReturnableItems = items.some((i) => i.remainingReturnable > 0);
      return {
        id: sale.id,
        saleNumber: sale.saleNumber,
        createdAt: sale.createdAt,
        status: sale.status,
        paymentMethod: sale.paymentMethod,
        subtotal: Number(sale.subtotal),
        discount: Number(sale.discount),
        taxAmount: Number(sale.taxAmount ?? 0),
        total: Number(sale.total),
        amountPaid: Number(sale.amountPaid),
        outstanding: Number(sale.outstanding ?? 0),
        store: sale.store,
        cashier: sale.createdBy,
        customer: sale.customer
          ? {
              id: sale.customer.id,
              name: sale.customer.name,
              phone: sale.customer.phone,
              outstandingBalance: Number(sale.customer.outstandingBalance ?? 0),
              creditLimit: sale.customer.creditLimit !== null ? Number(sale.customer.creditLimit) : null,
            }
          : null,
        items,
        returns: sale.returns.map((r) => ({
          id: r.id,
          returnReceiptNumber: r.returnReceiptNumber,
          totalRefundAmount: Number(r.totalRefundAmount),
          isExchange: r.isExchange,
          createdAt: r.createdAt,
        })),
        hasReturnableItems,
        matchedSerial: items.some((i) => i.isMatchedBySerial) ? matchedSerialValue : null,
      };
    });
  }

  async processReturnOrExchange(
    businessId: string,
    data: CreateSaleReturnDto,
    processedByUserId?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    if (!data.items || data.items.length === 0) {
      throw new BadRequestException('Select at least one item to return or exchange');
    }

    return this.prisma.$transaction(async (tx) => {
      const originalSale = await tx.sale.findFirst({
        where: { id: data.originalSaleId, businessId },
        include: {
          items: {
            include: {
              returnItems: { select: { serialNumber: true, quantityReturned: true } },
            },
          },
          customer: true,
          business: true,
        },
      });

      if (!originalSale) {
        throw new NotFoundException('Original invoice not found');
      }

      if (originalSale.status === 'VOID') {
        throw new BadRequestException('Cannot process a return on a VOID invoice');
      }

      // 1. Enforce Manager PIN authorization for SALESPERSON accounts when enabled
      let resolvedApprovedByUserId = data.approvedByUserId;
      const requirePin = originalSale.business?.requireManagerPinForReturns ?? true;

      if (scope?.storeRole === 'SALESPERSON' && requirePin) {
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
          throw new ForbiddenException('Manager 4-digit PIN authorization is required to finalize returns or exchanges');
        }
        resolvedApprovedByUserId = verifiedManagerId;
      }

      // 2. Validate every returned line item, serial match, and compute proportional refund
      let totalRefundAmount = new Prisma.Decimal(0);
      let totalTaxRefunded = new Prisma.Decimal(0);

      const preparedReturnLines: Array<{
        saleItem: (typeof originalSale.items)[number];
        quantityReturned: number;
        verifiedSerials: string[];
        restockCondition: 'RESELLABLE' | 'DAMAGED_DEFECTIVE';
        unitPriceRefunded: Prisma.Decimal;
        taxRefunded: Prisma.Decimal;
        lineRefundTotal: Prisma.Decimal;
      }> = [];

      for (const reqItem of data.items) {
        const saleItem = originalSale.items.find((i) => i.id === reqItem.originalSaleItemId);
        if (!saleItem) {
          throw new BadRequestException(`Line item ${reqItem.originalSaleItemId} does not belong to this invoice`);
        }

        const alreadyReturned = Math.max(saleItem.quantityReturned ?? 0, saleItem.returnedQuantity ?? 0);
        const remainingReturnable = saleItem.quantity - alreadyReturned;
        if (reqItem.quantityReturned <= 0 || reqItem.quantityReturned > remainingReturnable) {
          throw new BadRequestException(
            `Cannot return ${reqItem.quantityReturned} of ${saleItem.productName}; only ${remainingReturnable} remaining`,
          );
        }

        const originalSerials =
          (saleItem.serialNumbers?.length ?? 0) > 0
            ? saleItem.serialNumbers
            : saleItem.serialNumber
              ? saleItem.serialNumber.split(',').map((s) => s.trim()).filter(Boolean)
              : [];

        const submittedSerials = (
          reqItem.serialNumbers && reqItem.serialNumbers.length > 0
            ? reqItem.serialNumbers
            : reqItem.serialNumber
              ? reqItem.serialNumber.split(',')
              : []
        )
          .map((s) => s.trim())
          .filter(Boolean);

        if (originalSerials.length > 0) {
          if (submittedSerials.length !== reqItem.quantityReturned) {
            throw new BadRequestException(
              `${saleItem.productName} requires verifying ${reqItem.quantityReturned} exact IMEI/Serial number(s) from the original invoice`,
            );
          }

          const previouslyReturnedSerials = new Set(
            (saleItem.returnItems ?? [])
              .flatMap((ri) => (ri.serialNumber ? ri.serialNumber.split(',').map((s) => s.trim().toLowerCase()) : []))
              .filter(Boolean),
          );
          const originalMap = new Map(originalSerials.map((s) => [s.toLowerCase(), s]));
          const seenNow = new Set<string>();

          for (const sn of submittedSerials) {
            const key = sn.toLowerCase();
            if (!originalMap.has(key)) {
              throw new BadRequestException(
                `Mismatched IMEI/Serial "${sn}" for ${saleItem.productName} — does not match original invoice record`,
              );
            }
            if (previouslyReturnedSerials.has(key)) {
              throw new BadRequestException(`IMEI/Serial "${sn}" has already been returned`);
            }
            if (seenNow.has(key)) {
              throw new BadRequestException(`Duplicate IMEI/Serial "${sn}" in return request`);
            }
            seenNow.add(key);
          }
        }

        const math = this.computeProportionalItemRefund(originalSale, saleItem, reqItem.quantityReturned);
        totalRefundAmount = totalRefundAmount.add(math.lineRefundTotal);
        totalTaxRefunded = totalTaxRefunded.add(math.proportionalTax);

        preparedReturnLines.push({
          saleItem,
          quantityReturned: reqItem.quantityReturned,
          verifiedSerials: submittedSerials,
          restockCondition: reqItem.restockCondition,
          unitPriceRefunded: math.unitPriceRefunded,
          taxRefunded: math.proportionalTax,
          lineRefundTotal: math.lineRefundTotal,
        });
      }

      // 3. Resolve Exchange replacement totals if this is an atomic same-transaction exchange
      const isExchange = Boolean(data.exchange && data.exchange.items && data.exchange.items.length > 0);
      let replacementLines: Array<{
        product: {
          id: string;
          name: string;
          sku: string;
          pctCode?: string | null;
          salePrice: Prisma.Decimal;
          costPrice: Prisma.Decimal;
          taxRate?: Prisma.Decimal | null;
          requiresSerial?: boolean;
          trackSerials?: boolean;
          serialLabel?: string | null;
        };
        inventory: { id: string; available: number };
        quantity: number;
        unitPrice: Prisma.Decimal;
        unitCost: Prisma.Decimal;
        lineTotal: Prisma.Decimal;
        serialNumbers: string[];
      }> = [];
      let replacementSubtotal = new Prisma.Decimal(0);
      let replacementDiscount = new Prisma.Decimal(0);
      let replacementTax = new Prisma.Decimal(0);
      let replacementTotal = new Prisma.Decimal(0);
      let replacementGstBreakdown: ReturnType<FbrFiscalService['computeGstBreakdown']> | null = null;

      if (isExchange && data.exchange) {
        const uniqueExchangeProductIds = Array.from(new Set(data.exchange.items.map((i) => i.productId)));
        const exchangeProducts = await tx.product.findMany({
          where: { businessId, isActive: true, id: { in: uniqueExchangeProductIds } },
          include: { inventoryItems: true },
        });
        if (exchangeProducts.length !== uniqueExchangeProductIds.length) {
          throw new BadRequestException('One or more replacement products are unavailable');
        }

        replacementLines = data.exchange.items.map((item) => {
          const product = exchangeProducts.find((p) => p.id === item.productId)!;
          const inventory = product.inventoryItems[0];
          if (!inventory || inventory.available < item.quantity) {
            throw new BadRequestException(`Insufficient stock for replacement item ${product.name}`);
          }
          const serialNumbers = (item.serialNumbers ?? []).map((s) => s.trim()).filter(Boolean);
          const requiresSerial = Boolean(product.requiresSerial || product.trackSerials);
          if (requiresSerial && new Set(serialNumbers.map((s) => s.toLowerCase())).size !== item.quantity) {
            throw new BadRequestException(
              `Replacement item ${product.name} requires ${item.quantity} unique ${product.serialLabel || 'IMEI/Serial'}(s)`,
            );
          }
          const unitPrice = new Prisma.Decimal(product.salePrice);
          const unitCost = new Prisma.Decimal(product.costPrice);
          const lineTotal = unitPrice.mul(item.quantity);
          return { product, inventory, quantity: item.quantity, unitPrice, unitCost, lineTotal, serialNumbers };
        });

        replacementSubtotal = replacementLines.reduce((sum, l) => sum.add(l.lineTotal), new Prisma.Decimal(0));
        replacementDiscount = new Prisma.Decimal(data.exchange.discount ?? 0);
        replacementGstBreakdown = this.fbrFiscalService.computeGstBreakdown({
          lines: replacementLines.map((line) => ({
            productId: line.product.id,
            sku: line.product.sku,
            name: line.product.name,
            pctCode: line.product.pctCode,
            productTaxRate: line.product.taxRate,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            lineTotal: line.lineTotal,
          })),
          discount: replacementDiscount,
          overrideTaxRate: data.exchange.taxRate,
          businessDefaultTaxRate: originalSale.business?.defaultTaxRate,
        });
        replacementTax = replacementGstBreakdown.totalTax;
        replacementTotal = replacementGstBreakdown.grandTotal;
      }

      // Net balance: positive = customer pays difference, negative = store refunds difference
      const netExchangeDifference = isExchange ? replacementTotal.sub(totalRefundAmount) : totalRefundAmount.neg();
      const refundDueToCustomer = netExchangeDifference.lt(0) ? netExchangeDifference.abs() : new Prisma.Decimal(0);
      const effectiveRefundMethod =
        isExchange && netExchangeDifference.gte(0) ? 'EXCHANGE_OFFSET' : data.refundMethod;
      const netCashRefunded =
        effectiveRefundMethod === 'CASH' && refundDueToCustomer.gt(0)
          ? refundDueToCustomer
          : new Prisma.Decimal(0);

      // 4. Generate RET-YYYY-XXXX Receipt Number & Create SaleReturn
      const year = new Date().getFullYear();
      const priorCount =
        typeof tx.saleReturn?.count === 'function'
          ? await tx.saleReturn.count({ where: { businessId } })
          : 0;
      const returnReceiptNumber = `RET-${year}-${String(priorCount + 1).padStart(4, '0')}-${randomUUID().slice(0, 4).toUpperCase()}`;

      const saleReturn = await tx.saleReturn.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          ...(data.shiftId ? { shiftId: data.shiftId } : {}),
          originalSaleId: originalSale.id,
          returnReceiptNumber,
          ...(processedByUserId ? { processedByUserId } : {}),
          ...(resolvedApprovedByUserId ? { approvedByUserId: resolvedApprovedByUserId } : {}),
          returnReason: data.returnReason,
          refundMethod: effectiveRefundMethod,
          totalRefundAmount,
          taxRefunded: totalTaxRefunded,
          netCashRefunded,
          isExchange,
          notes: data.notes?.trim() || undefined,
        },
      });

      // 5. Record SaleReturnItems, update SaleItem quantities, and execute Condition-Based Restocking
      for (const line of preparedReturnLines) {
        await tx.saleReturnItem.create({
          data: {
            saleReturnId: saleReturn.id,
            originalSaleItemId: line.saleItem.id,
            productId: line.saleItem.productId,
            productName: line.saleItem.productName,
            sku: line.saleItem.sku,
            quantityReturned: line.quantityReturned,
            unitPriceRefunded: line.unitPriceRefunded,
            taxRefunded: line.taxRefunded,
            lineRefundTotal: line.lineRefundTotal,
            serialNumber: line.verifiedSerials.length > 0 ? line.verifiedSerials.join(', ') : null,
            restockCondition: line.restockCondition,
          },
        });

        const nextReturnedQty = Math.max(line.saleItem.quantityReturned ?? 0, line.saleItem.returnedQuantity ?? 0) + line.quantityReturned;
        await tx.saleItem.update({
          where: { id: line.saleItem.id },
          data: {
            quantityReturned: nextReturnedQty,
            returnedQuantity: nextReturnedQty,
          },
        });

        const inventory = await tx.inventoryItem.findUnique({
          where: { businessId_productId: { businessId, productId: line.saleItem.productId } },
        });

        if (line.restockCondition === 'RESELLABLE') {
          if (inventory) {
            await tx.inventoryItem.update({
              where: { id: inventory.id },
              data: {
                onHand: { increment: line.quantityReturned },
                available: { increment: line.quantityReturned },
              },
            });
            await tx.inventoryMovement.create({
              data: {
                inventoryId: inventory.id,
                type: 'RETURN',
                quantity: line.quantityReturned,
                unitCost: line.saleItem.unitCost,
                reason: `Return ${returnReceiptNumber} (Resellable · ${data.returnReason})`,
                referenceId: saleReturn.id,
                ...(processedByUserId ? { createdById: processedByUserId } : {}),
              },
            });
          }
          await tx.product.update({
            where: { id: line.saleItem.productId },
            data: { stockQuantity: { increment: line.quantityReturned } },
          });

          if (line.verifiedSerials.length > 0 && typeof tx.productSerial?.updateMany === 'function') {
            await tx.productSerial.updateMany({
              where: { businessId, serialNumber: { in: line.verifiedSerials } },
              data: { status: 'RETURNED', saleId: null, saleItemId: null, soldAt: null },
            });
          }
        } else {
          // DAMAGED_DEFECTIVE: Do NOT add back to sellable inventory; quarantine serial as DEFECTIVE
          if (inventory) {
            await tx.inventoryMovement.create({
              data: {
                inventoryId: inventory.id,
                type: 'ADJUSTMENT',
                quantity: 0,
                unitCost: line.saleItem.unitCost,
                reason: `Defective return ${returnReceiptNumber} quarantined (${line.quantityReturned} unit(s), not restocked)`,
                referenceId: saleReturn.id,
                ...(processedByUserId ? { createdById: processedByUserId } : {}),
              },
            });
          }
          if (line.verifiedSerials.length > 0 && typeof tx.productSerial?.updateMany === 'function') {
            await tx.productSerial.updateMany({
              where: { businessId, serialNumber: { in: line.verifiedSerials } },
              data: { status: 'DEFECTIVE', saleId: null, saleItemId: null },
            });
          }
        }
      }

      // 6. Update original Sale status (PARTIAL_RETURN | RETURNED | EXCHANGED) & Khata Credit Adjustment
      const refreshedItems = await tx.saleItem.findMany({ where: { saleId: originalSale.id } });
      const allReturned = refreshedItems.every((i) => Math.max(i.quantityReturned ?? 0, i.returnedQuantity ?? 0) >= i.quantity);
      const nextSaleStatus = isExchange ? 'EXCHANGED' : allReturned ? 'RETURNED' : 'PARTIAL_RETURN';

      const currentOutstanding = new Prisma.Decimal(originalSale.outstanding ?? 0);
      let nextOutstanding = currentOutstanding;

      if (effectiveRefundMethod === 'KHATA_CREDIT' && originalSale.customer && refundDueToCustomer.gt(0)) {
        const khataCredit = refundDueToCustomer;
        nextOutstanding = Prisma.Decimal.max(currentOutstanding.sub(khataCredit), new Prisma.Decimal(0));
        const priorBal = new Prisma.Decimal(originalSale.customer.outstandingBalance ?? 0);
        const balanceAfter = priorBal.sub(khataCredit).toDecimalPlaces(2);
        await tx.customer.update({
          where: { id: originalSale.customer.id },
          data: { outstandingBalance: balanceAfter, currentBalance: balanceAfter },
        });
        await tx.customerLedgerEntry.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            ...(data.shiftId ? { shiftId: data.shiftId } : {}),
            customerId: originalSale.customer.id,
            type: 'credit',
            entryType: 'RETURN_CREDIT_ADJUSTMENT',
            referenceId: saleReturn.id,
            referenceNumber: returnReceiptNumber,
            amount: khataCredit,
            debitAmount: new Prisma.Decimal(0),
            creditAmount: khataCredit,
            balanceAfter,
            runningBalance: balanceAfter,
            ...(processedByUserId ? { recordedByUserId: processedByUserId } : {}),
            notes: `Return credit ${returnReceiptNumber} for ${originalSale.saleNumber}`,
          },
        });
      }

      await tx.sale.update({
        where: { id: originalSale.id },
        data: {
          status: nextSaleStatus,
          outstanding: nextOutstanding,
        },
      });

      // 6b. Automatic proportional Commission Clawback on Return
      if (
        typeof tx.commissionLedger?.findFirst === 'function' &&
        typeof tx.commissionLedger?.create === 'function'
      ) {
        const originalCommissionEntry = await tx.commissionLedger.findFirst({
          where: {
            businessId,
            saleId: originalSale.id,
            entryType: 'EARNED_ON_SALE',
          },
          orderBy: { createdAt: 'desc' },
        });
        if (originalCommissionEntry && new Prisma.Decimal(originalCommissionEntry.commissionAmount).gt(0)) {
          const returnedNetExclTax = Prisma.Decimal.max(
            totalRefundAmount.sub(totalTaxRefunded),
            new Prisma.Decimal(0),
          );
          const originalNetBasis = Prisma.Decimal.max(
            new Prisma.Decimal(originalCommissionEntry.netSaleBasis ?? 0).gt(0)
              ? new Prisma.Decimal(originalCommissionEntry.netSaleBasis)
              : new Prisma.Decimal(originalSale.subtotal).sub(originalSale.discount),
            new Prisma.Decimal(0),
          );
          if (returnedNetExclTax.gt(0) && originalNetBasis.gt(0)) {
            const origComm = new Prisma.Decimal(originalCommissionEntry.commissionAmount);
            const rawClawback = origComm.mul(returnedNetExclTax).div(originalNetBasis).toDecimalPlaces(2);
            const clawbackAmount = rawClawback.gt(origComm) ? origComm : rawClawback;
            if (clawbackAmount.gt(0)) {
              await tx.commissionLedger.create({
                data: {
                  businessId,
                  ...(scope?.companyId ? { companyId: scope.companyId } : originalCommissionEntry.companyId ? { companyId: originalCommissionEntry.companyId } : {}),
                  ...(scope?.storeId ? { storeId: scope.storeId } : originalCommissionEntry.storeId ? { storeId: originalCommissionEntry.storeId } : {}),
                  staffUserId: originalCommissionEntry.staffUserId,
                  saleId: originalSale.id,
                  saleReturnId: saleReturn.id,
                  entryType: 'CLAWBACK_ON_RETURN',
                  netSaleBasis: returnedNetExclTax.neg(),
                  commissionAmount: clawbackAmount.neg(),
                  notes: `Proportional commission clawback on return ${returnReceiptNumber} (for ${originalSale.saleNumber})`,
                },
              });
            }
          }
        }
      }

      // 6c. Automatic Proportional Loyalty Points Clawback, Points Restoration & Gift Card Refund Credit
      let resolvedCompanyIdForReturn = scope?.companyId || originalSale.companyId || null;
      if (!resolvedCompanyIdForReturn && typeof tx.company?.findUnique === 'function') {
        const comp = await tx.company.findUnique({ where: { businessId }, select: { id: true } });
        resolvedCompanyIdForReturn = comp?.id ?? null;
      }

      const originalTotalNum = Number(originalSale.total ?? 0);
      const returnRatio =
        originalTotalNum > 0 ? Math.min(1, Math.max(0, totalRefundAmount.toNumber() / originalTotalNum)) : 0;

      let loyaltyPointsClawedBack = 0;
      let loyaltyPointsRestored = 0;
      let giftCardRefundedPkr = new Prisma.Decimal(0);

      if (
        originalSale.customer &&
        resolvedCompanyIdForReturn &&
        typeof tx.loyaltyLedgerEntry?.create === 'function'
      ) {
        const origEarned = Number((originalSale as { loyaltyPointsEarned?: number }).loyaltyPointsEarned ?? 0);
        const origRedeemed = Number((originalSale as { loyaltyPointsRedeemed?: number }).loyaltyPointsRedeemed ?? 0);
        let custPts = Number((originalSale.customer as { loyaltyPointsBalance?: number }).loyaltyPointsBalance ?? 0);

        if (origEarned > 0 && returnRatio > 0) {
          loyaltyPointsClawedBack = Math.round(origEarned * returnRatio);
          if (loyaltyPointsClawedBack > 0) {
            custPts = Math.max(0, custPts - loyaltyPointsClawedBack);
            await tx.loyaltyLedgerEntry.create({
              data: {
                companyId: resolvedCompanyIdForReturn,
                storeId: scope?.storeId || originalSale.storeId || null,
                customerId: originalSale.customer.id,
                saleId: originalSale.id,
                saleReturnId: saleReturn.id,
                entryType: 'CLAWBACK_ON_RETURN',
                pointsDelta: -loyaltyPointsClawedBack,
                balanceAfter: custPts,
                notes: `Clawed back ${loyaltyPointsClawedBack} earned pts on return ${returnReceiptNumber}`,
              },
            });
          }
        }

        if (origRedeemed > 0 && returnRatio > 0) {
          loyaltyPointsRestored = Math.round(origRedeemed * returnRatio);
          if (loyaltyPointsRestored > 0) {
            custPts += loyaltyPointsRestored;
            await tx.loyaltyLedgerEntry.create({
              data: {
                companyId: resolvedCompanyIdForReturn,
                storeId: scope?.storeId || originalSale.storeId || null,
                customerId: originalSale.customer.id,
                saleId: originalSale.id,
                saleReturnId: saleReturn.id,
                entryType: 'RESTORED_ON_RETURN',
                pointsDelta: loyaltyPointsRestored,
                balanceAfter: custPts,
                notes: `Restored ${loyaltyPointsRestored} redeemed pts on return ${returnReceiptNumber}`,
              },
            });
          }
        }

        if (loyaltyPointsClawedBack > 0 || loyaltyPointsRestored > 0) {
          await tx.customer.update({
            where: { id: originalSale.customer.id },
            data: { loyaltyPointsBalance: custPts },
          });
        }
      }

      // Restore Gift Card balance proportionally if original sale was paid (partially or fully) via Gift Card
      const origGcPaid = new Prisma.Decimal((originalSale as { giftCardAmountPkr?: Prisma.Decimal | number }).giftCardAmountPkr ?? 0);
      if (
        origGcPaid.gt(0) &&
        returnRatio > 0 &&
        typeof tx.giftCardTransaction?.findMany === 'function' &&
        typeof tx.giftCard?.update === 'function'
      ) {
        const gcTxns = await tx.giftCardTransaction.findMany({
          where: { saleId: originalSale.id, type: 'REDEEMED' },
          include: { giftCard: true },
        });
        let remainingToRestore = Prisma.Decimal.min(
          origGcPaid.mul(returnRatio).toDecimalPlaces(2),
          totalRefundAmount,
        );
        for (const gcTxn of gcTxns) {
          if (remainingToRestore.lte(0) || !gcTxn.giftCard || gcTxn.giftCard.status === 'VOIDED') continue;
          const creditBack = Prisma.Decimal.min(new Prisma.Decimal(gcTxn.amountPkr), remainingToRestore).toDecimalPlaces(2);
          if (creditBack.lte(0)) continue;
          const nextBal = new Prisma.Decimal(gcTxn.giftCard.currentBalancePkr).add(creditBack).toDecimalPlaces(2);
          await tx.giftCard.update({
            where: { id: gcTxn.giftCardId },
            data: { currentBalancePkr: nextBal, status: 'ACTIVE' },
          });
          await tx.giftCardTransaction.create({
            data: {
              giftCardId: gcTxn.giftCardId,
              storeId: scope?.storeId || originalSale.storeId || null,
              saleId: originalSale.id,
              saleReturnId: saleReturn.id,
              type: 'REFUND_CREDIT',
              amountPkr: creditBack,
              balanceAfterPkr: nextBal,
              notes: `Refund credit from return ${returnReceiptNumber}`,
            },
          });
          giftCardRefundedPkr = giftCardRefundedPkr.add(creditBack);
          remainingToRestore = remainingToRestore.sub(creditBack);
        }
      }

      if (loyaltyPointsClawedBack > 0 || loyaltyPointsRestored > 0 || giftCardRefundedPkr.gt(0)) {
        await tx.saleReturn.update({
          where: { id: saleReturn.id },
          data: {
            loyaltyPointsClawedBack,
            loyaltyPointsRestored,
            giftCardRefundedPkr,
          },
        });
      }

      // 7. Create linked Replacement Sale if Same-Transaction Exchange
      let exchangeSale: { id: string; saleNumber: string; total: Prisma.Decimal } | null = null;
      if (isExchange && data.exchange && replacementGstBreakdown) {
        const exchangeCustomerId = data.exchange.customerId || originalSale.customerId || undefined;
        const exchangeCustomer = exchangeCustomerId
          ? await tx.customer.findFirst({ where: { id: exchangeCustomerId, businessId, isActive: true } })
          : null;

        const differenceDue = netExchangeDifference.gt(0) ? netExchangeDifference : new Prisma.Decimal(0);
        const paymentMethod = data.exchange.paymentMethod || 'cash';
        const rawPaid =
          data.exchange.amountPaid !== undefined
            ? new Prisma.Decimal(data.exchange.amountPaid)
            : paymentMethod === 'credit'
              ? new Prisma.Decimal(0)
              : differenceDue;
        const appliedPaid = rawPaid.gt(differenceDue) ? differenceDue : rawPaid;
        const exchangeOutstanding = Prisma.Decimal.max(differenceDue.sub(appliedPaid), new Prisma.Decimal(0));

        if (exchangeOutstanding.gt(0) && !exchangeCustomer) {
          throw new BadRequestException('A customer is required to place the exchange balance on Khata credit');
        }

        const saleNumber = `EXC-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;
        const createdExchangeSale = await tx.sale.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            ...(data.shiftId ? { shiftId: data.shiftId } : {}),
            exchangeForReturnId: saleReturn.id,
            customerId: exchangeCustomer?.id,
            ...(processedByUserId ? { createdById: processedByUserId } : {}),
            ...(resolvedApprovedByUserId ? { approvedByUserId: resolvedApprovedByUserId } : {}),
            saleNumber,
            subtotal: replacementSubtotal,
            discount: replacementDiscount,
            taxAmount: replacementTax,
            total: replacementTotal,
            amountPaid: appliedPaid,
            outstanding: exchangeOutstanding,
            paymentMethod: differenceDue.gt(0) ? paymentMethod : 'exchange',
            status: 'COMPLETED',
          },
        });

        for (let idx = 0; idx < replacementLines.length; idx++) {
          const line = replacementLines[idx]!;
          const taxInfo = replacementGstBreakdown.itemTaxes[idx]!;
          const createdSaleItem = await tx.saleItem.create({
            data: {
              saleId: createdExchangeSale.id,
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

          if (line.serialNumbers.length > 0 && typeof tx.productSerial?.findFirst === 'function') {
            const soldAt = new Date();
            for (const sn of line.serialNumbers) {
              const existingSerial = await tx.productSerial.findFirst({ where: { businessId, serialNumber: sn } });
              if (existingSerial) {
                if (existingSerial.status === 'SOLD') {
                  throw new BadRequestException(`Replacement IMEI/Serial "${sn}" is already SOLD`);
                }
                await tx.productSerial.update({
                  where: { id: existingSerial.id },
                  data: { status: 'SOLD', saleId: createdExchangeSale.id, saleItemId: createdSaleItem.id, soldAt },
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
                    saleId: createdExchangeSale.id,
                    saleItemId: createdSaleItem.id,
                    soldAt,
                  },
                });
              }
            }
          }

          const stockUpdate = await tx.inventoryItem.updateMany({
            where: { id: line.inventory.id, available: { gte: line.quantity } },
            data: { onHand: { decrement: line.quantity }, available: { decrement: line.quantity } },
          });
          if (stockUpdate.count !== 1) {
            throw new BadRequestException(`Stock changed for replacement item ${line.product.name}; retry`);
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
              reason: `Exchange ${returnReceiptNumber}`,
              referenceId: createdExchangeSale.id,
              ...(processedByUserId ? { createdById: processedByUserId } : {}),
            },
          });
        }

        if (appliedPaid.gt(0)) {
          await tx.payment.create({
            data: {
              saleId: createdExchangeSale.id,
              amount: appliedPaid,
              method: paymentMethod,
              reference: returnReceiptNumber,
            },
          });
        }

        if (exchangeCustomer && exchangeOutstanding.gt(0)) {
          const balanceAfter = new Prisma.Decimal(exchangeCustomer.outstandingBalance ?? 0).add(exchangeOutstanding);
          await tx.customer.update({
            where: { id: exchangeCustomer.id },
            data: { outstandingBalance: balanceAfter },
          });
          await tx.customerLedgerEntry.create({
            data: {
              businessId,
              customerId: exchangeCustomer.id,
              type: 'invoice',
              referenceId: createdExchangeSale.id,
              amount: exchangeOutstanding,
              balanceAfter,
              notes: `Exchange balance ${saleNumber} (${returnReceiptNumber})`,
            },
          });
        }

        exchangeSale = createdExchangeSale;
      }

      if (typeof tx.auditLog?.create === 'function') {
        await tx.auditLog.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            ...(processedByUserId ? { actorUserId: processedByUserId } : {}),
            ...(resolvedApprovedByUserId ? { approvedByUserId: resolvedApprovedByUserId } : {}),
            action: isExchange ? 'POS_EXCHANGE' : 'POS_RETURN',
            entityType: 'sale_return',
            entityId: saleReturn.id,
            reason: data.overrideReason || data.notes || `${data.returnReason} (${returnReceiptNumber})`,
            metadata: {
              returnReceiptNumber,
              originalSaleNumber: originalSale.saleNumber,
              totalRefundAmount: totalRefundAmount.toNumber(),
              netCashRefunded: netCashRefunded.toNumber(),
              exchangeSaleId: exchangeSale?.id ?? null,
            },
          },
        });
      }

      return {
        id: saleReturn.id,
        returnReceiptNumber: saleReturn.returnReceiptNumber,
        originalSaleId: originalSale.id,
        originalSaleNumber: originalSale.saleNumber,
        returnReason: saleReturn.returnReason,
        refundMethod: saleReturn.refundMethod,
        totalRefundAmount: totalRefundAmount.toNumber(),
        taxRefunded: totalTaxRefunded.toNumber(),
        netCashRefunded: netCashRefunded.toNumber(),
        isExchange,
        netExchangeDifference: netExchangeDifference.toNumber(),
        exchangeSaleId: exchangeSale?.id ?? null,
        exchangeSaleNumber: exchangeSale?.saleNumber ?? null,
        approvedByUserId: resolvedApprovedByUserId ?? null,
      };
    });
  }

  async getReturnReceipt(businessId: string, id: string) {
    const record = await this.prisma.saleReturn.findFirst({
      where: { id, businessId },
      include: {
        business: { select: { name: true, phone: true, address: true, ntn: true, strn: true } },
        store: { select: { name: true, city: true, address: true, phone: true, registerNumber: true } },
        originalSale: {
          select: {
            id: true,
            saleNumber: true,
            createdAt: true,
            paymentMethod: true,
            total: true,
            customer: { select: { id: true, name: true, phone: true } },
          },
        },
        processedBy: { select: { id: true, name: true, email: true } },
        approvedBy: { select: { id: true, name: true, email: true } },
        items: true,
        exchangeSales: {
          include: {
            items: true,
            payments: true,
          },
        },
      },
    });

    if (!record) {
      throw new NotFoundException('Return / exchange receipt not found');
    }

    return {
      ...record,
      totalRefundAmount: Number(record.totalRefundAmount),
      taxRefunded: Number(record.taxRefunded),
      netCashRefunded: Number(record.netCashRefunded),
      items: record.items.map((i) => ({
        ...i,
        unitPriceRefunded: Number(i.unitPriceRefunded),
        taxRefunded: Number(i.taxRefunded),
        lineRefundTotal: Number(i.lineRefundTotal),
      })),
      exchangeSales: record.exchangeSales.map((s) => ({
        ...s,
        subtotal: Number(s.subtotal),
        discount: Number(s.discount),
        taxAmount: Number(s.taxAmount),
        total: Number(s.total),
        amountPaid: Number(s.amountPaid),
        outstanding: Number(s.outstanding),
        items: s.items.map((si) => ({
          ...si,
          unitPrice: Number(si.unitPrice),
          lineTotal: Number(si.lineTotal),
        })),
      })),
    };
  }

  async listReturns(businessId: string, scope?: { companyId?: string; storeId?: string }) {
    const rows = await this.prisma.saleReturn.findMany({
      where: {
        businessId,
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
      },
      include: {
        originalSale: { select: { id: true, saleNumber: true, customer: { select: { name: true } } } },
        processedBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });

    return rows.map((r) => ({
      ...r,
      totalRefundAmount: Number(r.totalRefundAmount),
      taxRefunded: Number(r.taxRefunded),
      netCashRefunded: Number(r.netCashRefunded),
    }));
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('returns')
export class SaleReturnsController {
  constructor(private readonly service: SaleReturnsService) {}

  @Get('lookup')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  lookup(@Req() req: ScopedRequest, @Query('q') q?: string) {
    return this.service.lookupInvoices(req.tenant.id, q, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
    });
  }

  @Get()
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  list(@Req() req: ScopedRequest) {
    return this.service.listReturns(req.tenant.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
    });
  }

  @Get(':id')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  getOne(@Req() req: ScopedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getReturnReceipt(req.tenant.id, id);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  create(@Req() req: ScopedRequest, @Body() body: CreateSaleReturnDto) {
    return this.service.processReturnOrExchange(req.tenant.id, body, req.user?.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [SaleReturnsController],
  providers: [FbrFiscalService, SaleReturnsService],
  exports: [SaleReturnsService],
})
export class SaleReturnsModule {}
