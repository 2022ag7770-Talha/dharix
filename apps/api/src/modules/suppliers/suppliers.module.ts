import { randomUUID } from 'node:crypto';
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
  Min,
  ValidateNested,
} from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';

export class CreateSupplierDto {
  @IsString() name!: string;
  @IsOptional() @IsString() companyName?: string;
  @IsOptional() @IsString() contactPerson?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() ntn?: string;
  @IsOptional() @IsString() strn?: string;
  @IsOptional() @IsString() ntnStrn?: string;
  @IsOptional() @IsInt() @Min(0) paymentTermsDays?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) openingBalance?: number;
}

export class UpdateSupplierDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() companyName?: string;
  @IsOptional() @IsString() contactPerson?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() ntn?: string;
  @IsOptional() @IsString() strn?: string;
  @IsOptional() @IsString() ntnStrn?: string;
  @IsOptional() @IsInt() @Min(0) paymentTermsDays?: number;
}

export class CreatePurchaseOrderItemDto {
  @IsString() productId!: string;
  @IsInt() @Min(1) orderedQty!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost!: number;
}

export class CreatePurchaseOrderDto {
  @IsString() supplierId!: string;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsIn(['DRAFT', 'ORDERED']) status?: 'DRAFT' | 'ORDERED';
  @IsOptional() @IsString() expectedDeliveryDate?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) taxAmount?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) shippingCost?: number;
  @IsOptional() @IsString() notes?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => CreatePurchaseOrderItemDto)
  items!: CreatePurchaseOrderItemDto[];
}

export class UpdatePoStatusDto {
  @IsIn(['DRAFT', 'ORDERED', 'CANCELLED']) status!: 'DRAFT' | 'ORDERED' | 'CANCELLED';
}

export class GrnLineInputDto {
  @IsOptional() @IsString() poItemId?: string;
  @IsString() productId!: string;
  @IsInt() @Min(1) quantityReceived!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost!: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) sellingPriceUpdate?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) capturedSerials?: string[];
}

export class CreateFullGrnDto {
  @IsString() supplierId!: string;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsString() purchaseOrderId?: string;
  @IsOptional() @IsString() supplierInvoiceRef?: string;
  @IsIn(['PAID_CASH', 'PAID_BANK', 'CREDIT_PAYABLE', 'PARTIAL'])
  paymentStatus!: 'PAID_CASH' | 'PAID_BANK' | 'CREDIT_PAYABLE' | 'PARTIAL';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amountPaid?: number;
  @IsOptional() @IsString() notes?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => GrnLineInputDto)
  items!: GrnLineInputDto[];
}

export class RtvLineInputDto {
  @IsString() productId!: string;
  @IsInt() @Min(1) quantityReturned!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost!: number;
  @IsOptional() @IsArray() @IsString({ each: true }) returnedSerials?: string[];
  @IsOptional() @IsIn(['DEFECTIVE', 'RESELLABLE_EXCESS', 'EXPIRED', 'DAMAGED'])
  condition?: 'DEFECTIVE' | 'RESELLABLE_EXCESS' | 'EXPIRED' | 'DAMAGED';
}

export class CreateRtvDto {
  @IsString() supplierId!: string;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsString() grnId?: string;
  @IsOptional()
  @IsIn(['DEFECTIVE', 'DAMAGED_IN_TRANSIT', 'EXCESS_STOCK', 'EXPIRED', 'WRONG_ITEM', 'WARRANTY_RETURN', 'OTHER'])
  reason?: string;
  @IsOptional()
  @IsIn(['DEBIT_PAYABLE', 'CASH_REFUND', 'BANK_REFUND', 'REPLACEMENT_PENDING'])
  settlementType?: string;
  @IsOptional() @IsString() notes?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => RtvLineInputDto)
  items!: RtvLineInputDto[];
}

export class ReceiveGrnItemDto {
  @IsString() productId!: string;
  @IsInt() @Min(1) quantity!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) unitCost!: number;
}

export class CreateGrnDto {
  @IsString() supplierId!: string;
  @IsOptional() @IsString() orderNumber?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ReceiveGrnItemDto) items!: ReceiveGrnItemDto[];
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) paidAmount?: number;
  @IsOptional() @IsString() paymentMethod?: string;
  @IsOptional() @IsString() notes?: string;
}

export class RecordSupplierPaymentDto {
  @IsString() supplierId!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount!: number;
  @IsOptional() @IsString() paymentMethod?: string;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsBoolean() recordAsExpense?: boolean;
}

export class SupplierFilterQueryDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsString() hasBalance?: string;
}

type ScopedReq = {
  tenant: { id: string };
  user?: { id: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  storeUser?: { role?: string } | null;
};

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: AppPrismaService) {}

  private assertManagerOrOwner(storeRole?: string) {
    if (storeRole === 'SALESPERSON') {
      throw new ForbiddenException(
        'Access denied: Purchase Orders, Supplier Ledger, and Cost Prices are restricted to Company Owners and Store Managers',
      );
    }
  }

  /**
   * Weighted Average Cost Formula:
   * ((oldStock * oldCost) + (receivedQty * newUnitCost)) / (oldStock + receivedQty)
   */
  computeWeightedAverageCost(
    oldStock: number,
    oldCost: Prisma.Decimal | number | string,
    receivedQty: number,
    newUnitCost: Prisma.Decimal | number | string,
  ): Prisma.Decimal {
    const safeOldStock = Math.max(0, Number(oldStock) || 0);
    const oldCostDec = new Prisma.Decimal(oldCost || 0);
    const newCostDec = new Prisma.Decimal(newUnitCost || 0);
    const totalQty = safeOldStock + receivedQty;
    if (totalQty <= 0) return newCostDec.toDecimalPlaces(2);
    if (safeOldStock === 0) return newCostDec.toDecimalPlaces(2);

    return oldCostDec
      .mul(safeOldStock)
      .add(newCostDec.mul(receivedQty))
      .div(totalQty)
      .toDecimalPlaces(2);
  }

  async listSuppliers(businessId: string, query: SupplierFilterQueryDto, scope?: { storeRole?: string }) {
    this.assertManagerOrOwner(scope?.storeRole);
    const where: Prisma.SupplierWhereInput = {
      businessId,
      isActive: true,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { companyName: { contains: query.search, mode: 'insensitive' } },
              { contactPerson: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const suppliers = await this.prisma.supplier.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { purchaseOrders: true, goodsReceivedNotes: true, ledgerEntries: true },
        },
      },
    });

    const mapped = suppliers.map((s) => ({
      ...s,
      payableBalance: Number(s.payableBalance ?? s.outstandingBalance ?? 0),
      outstandingBalance: Number(s.outstandingBalance ?? s.payableBalance ?? 0),
    }));

    if (query.hasBalance === 'true') {
      return mapped.filter((s) => s.payableBalance > 0 || s.outstandingBalance > 0);
    }

    return mapped;
  }

  async getSupplierStats(businessId: string, scope?: { storeRole?: string }) {
    this.assertManagerOrOwner(scope?.storeRole);
    const suppliers = await this.prisma.supplier.findMany({
      where: { businessId, isActive: true },
      select: { outstandingBalance: true, payableBalance: true },
    });

    const totalPayables = suppliers.reduce(
      (sum, s) => sum.add(new Prisma.Decimal(s.payableBalance ?? s.outstandingBalance ?? 0)),
      new Prisma.Decimal(0),
    );

    const supplierCount = suppliers.length;
    const withPayablesCount = suppliers.filter((s) =>
      new Prisma.Decimal(s.payableBalance ?? s.outstandingBalance ?? 0).gt(0),
    ).length;

    const currentMonthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const [grnCount, openPoCount] = await Promise.all([
      typeof this.prisma.goodsReceivedNote?.count === 'function'
        ? this.prisma.goodsReceivedNote.count({
            where: { businessId, receivedAt: { gte: currentMonthStart } },
          })
        : 0,
      this.prisma.purchaseOrder.count({
        where: { businessId, status: { in: ['DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED'] } },
      }),
    ]);

    return {
      totalPayables: totalPayables.toNumber(),
      activeSuppliersCount: supplierCount,
      withPayablesCount,
      monthlyDeliveriesCount: grnCount,
      openPurchaseOrdersCount: openPoCount,
    };
  }

  async getSupplier(businessId: string, id: string, scope?: { storeRole?: string }) {
    this.assertManagerOrOwner(scope?.storeRole);
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, businessId, isActive: true },
      include: {
        purchaseOrders: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: {
            store: { select: { id: true, name: true, city: true } },
            items: {
              include: { product: { select: { id: true, name: true, sku: true, requiresSerial: true } } },
            },
          },
        },
        goodsReceivedNotes: {
          orderBy: { receivedAt: 'desc' },
          take: 25,
          include: {
            store: { select: { id: true, name: true, city: true } },
            purchaseOrder: { select: { id: true, poNumber: true, orderNumber: true } },
            _count: { select: { items: true, serials: true } },
          },
        },
        ledgerEntries: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });

    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    return supplier;
  }

  async createSupplier(
    businessId: string,
    data: CreateSupplierDto,
    scope?: { companyId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    return this.prisma.$transaction(async (tx) => {
      const openingBalance = new Prisma.Decimal(data.openingBalance ?? 0);

      const supplier = await tx.supplier.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          name: data.name.trim(),
          companyName: data.companyName?.trim() || undefined,
          contactPerson: data.contactPerson?.trim() || undefined,
          phone: data.phone?.trim() || undefined,
          email: data.email?.trim() || undefined,
          address: data.address?.trim() || undefined,
          ntn: data.ntn?.trim() || undefined,
          strn: data.strn?.trim() || undefined,
          ntnStrn: data.ntnStrn?.trim() || data.ntn?.trim() || undefined,
          paymentTermsDays: Number(data.paymentTermsDays ?? 0),
          payableBalance: openingBalance,
          outstandingBalance: openingBalance,
        },
      });

      if (openingBalance.gt(0)) {
        await tx.supplierLedgerEntry.create({
          data: {
            businessId,
            supplierId: supplier.id,
            type: 'OPENING_BALANCE',
            amount: openingBalance,
            balanceAfter: openingBalance,
            notes: 'Opening payable balance',
          },
        });
      }

      return supplier;
    });
  }

  async updateSupplier(businessId: string, id: string, data: UpdateSupplierDto, scope?: { storeRole?: string }) {
    await this.getSupplier(businessId, id, scope);

    return this.prisma.supplier.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.companyName !== undefined ? { companyName: data.companyName } : {}),
        ...(data.contactPerson !== undefined ? { contactPerson: data.contactPerson } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.email !== undefined ? { email: data.email } : {}),
        ...(data.address !== undefined ? { address: data.address } : {}),
        ...(data.ntn !== undefined ? { ntn: data.ntn } : {}),
        ...(data.strn !== undefined ? { strn: data.strn } : {}),
        ...(data.ntnStrn !== undefined ? { ntnStrn: data.ntnStrn } : {}),
        ...(data.paymentTermsDays !== undefined ? { paymentTermsDays: data.paymentTermsDays } : {}),
      },
    });
  }

  async deleteSupplier(businessId: string, id: string, scope?: { storeRole?: string }) {
    await this.getSupplier(businessId, id, scope);

    return this.prisma.supplier.update({
      where: { id },
      data: { isActive: false },
    });
  }

  // =========================================================
  // PURCHASE ORDERS WORKFLOW
  // =========================================================

  async listPurchaseOrders(businessId: string, scope?: { storeId?: string; storeRole?: string }) {
    this.assertManagerOrOwner(scope?.storeRole);
    const orders = await this.prisma.purchaseOrder.findMany({
      where: {
        businessId,
        ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, phone: true, contactPerson: true, ntnStrn: true } },
        store: { select: { id: true, name: true, city: true } },
        createdBy: { select: { id: true, name: true } },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                salePrice: true,
                costPrice: true,
                requiresSerial: true,
                trackSerials: true,
                serialLabel: true,
                unit: true,
              },
            },
          },
        },
        _count: { select: { goodsReceivedNotes: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return orders.map((po) => ({
      ...po,
      poNumber: po.poNumber || po.orderNumber,
      subtotal: Number(po.subtotal || po.totalAmount),
      taxAmount: Number(po.taxAmount || 0),
      shippingCost: Number(po.shippingCost || 0),
      totalAmount: Number(po.totalAmount),
      paidAmount: Number(po.paidAmount || 0),
      items: po.items.map((item) => {
        const ordered = item.orderedQty > 0 ? item.orderedQty : item.quantity;
        const received = item.receivedQty ?? 0;
        return {
          ...item,
          orderedQty: ordered,
          receivedQty: received,
          pendingQty: Math.max(0, ordered - received),
          unitCost: Number(item.unitCost),
          lineTotal: Number(item.lineTotal),
        };
      }),
    }));
  }

  async createPurchaseOrder(
    businessId: string,
    data: CreatePurchaseOrderDto,
    createdByUserId?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    if (!data.items || data.items.length === 0) {
      throw new BadRequestException('At least one product line item is required for a Purchase Order');
    }

    const supplier = await this.prisma.supplier.findFirst({
      where: { id: data.supplierId, businessId, isActive: true },
    });
    if (!supplier) {
      throw new NotFoundException('Selected supplier not found');
    }

    const targetStoreId = data.storeId || scope?.storeId || undefined;
    const year = new Date().getFullYear();
    const existingCount = await this.prisma.purchaseOrder.count({ where: { businessId } });
    const poNumber = `PO-${year}-${String(existingCount + 1).padStart(4, '0')}-${randomUUID().slice(0, 3).toUpperCase()}`;

    return this.prisma.$transaction(async (tx) => {
      let subtotal = new Prisma.Decimal(0);
      const preparedItems: Array<{
        productId: string;
        orderedQty: number;
        unitCost: Prisma.Decimal;
        lineTotal: Prisma.Decimal;
      }> = [];

      for (const line of data.items) {
        const product = await tx.product.findFirst({
          where: { id: line.productId, businessId, isActive: true },
        });
        if (!product) {
          throw new BadRequestException(`Product ${line.productId} not found`);
        }
        const unitCost = new Prisma.Decimal(line.unitCost);
        const lineTotal = unitCost.mul(line.orderedQty).toDecimalPlaces(2);
        subtotal = subtotal.add(lineTotal);
        preparedItems.push({ productId: product.id, orderedQty: line.orderedQty, unitCost, lineTotal });
      }

      const taxAmount = new Prisma.Decimal(data.taxAmount ?? 0);
      const shippingCost = new Prisma.Decimal(data.shippingCost ?? 0);
      const totalAmount = subtotal.add(taxAmount).add(shippingCost).toDecimalPlaces(2);

      const po = await tx.purchaseOrder.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(targetStoreId ? { storeId: targetStoreId } : {}),
          supplierId: supplier.id,
          orderNumber: poNumber,
          poNumber,
          status: data.status || 'ORDERED',
          orderDate: new Date(),
          ...(data.expectedDeliveryDate ? { expectedDeliveryDate: new Date(data.expectedDeliveryDate) } : {}),
          subtotal,
          taxAmount,
          shippingCost,
          totalAmount,
          paidAmount: 0,
          notes: data.notes?.trim() || undefined,
          ...(createdByUserId ? { createdByUserId } : {}),
          items: {
            create: preparedItems.map((i) => ({
              productId: i.productId,
              quantity: i.orderedQty,
              orderedQty: i.orderedQty,
              receivedQty: 0,
              unitCost: i.unitCost,
              lineTotal: i.lineTotal,
            })),
          },
        },
        include: {
          supplier: { select: { id: true, name: true, phone: true } },
          store: { select: { id: true, name: true, city: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });

      return po;
    });
  }

  async updatePurchaseOrderStatus(
    businessId: string,
    poId: string,
    status: 'DRAFT' | 'ORDERED' | 'CANCELLED',
    scope?: { storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id: poId, businessId } });
    if (!po) throw new NotFoundException('Purchase Order not found');
    if (po.status === 'RECEIVED') {
      throw new BadRequestException('Completed Purchase Orders cannot change status');
    }
    return this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { status },
    });
  }

  // =========================================================
  // GOODS RECEIVED NOTES (GRN) + BULK IMEI + WEIGHTED AVG COST
  // =========================================================

  async listGrns(businessId: string, scope?: { storeId?: string; storeRole?: string }) {
    this.assertManagerOrOwner(scope?.storeRole);
    const grns = await this.prisma.goodsReceivedNote.findMany({
      where: {
        businessId,
        ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        store: { select: { id: true, name: true, city: true } },
        purchaseOrder: { select: { id: true, poNumber: true, orderNumber: true, status: true } },
        receivedBy: { select: { id: true, name: true } },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                barcode: true,
                salePrice: true,
                unit: true,
                taxRate: true,
                requiresSerial: true,
                serialLabel: true,
              },
            },
          },
        },
        _count: { select: { serials: true } },
      },
      orderBy: { receivedAt: 'desc' },
      take: 50,
    });

    return grns.map((g) => ({
      ...g,
      totalReceivedCost: Number(g.totalReceivedCost),
      amountPaid: Number(g.amountPaid),
      items: g.items.map((item) => ({
        ...item,
        unitCost: Number(item.unitCost),
        sellingPriceUpdate: item.sellingPriceUpdate !== null ? Number(item.sellingPriceUpdate) : null,
      })),
    }));
  }

  async createFullGrn(
    businessId: string,
    data: CreateFullGrnDto,
    receivedByUserId?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    if (!data.items || data.items.length === 0) {
      throw new BadRequestException('At least one received item is required for GRN');
    }

    return this.prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findFirst({
        where: { id: data.supplierId, businessId, isActive: true },
      });
      if (!supplier) {
        throw new NotFoundException('Supplier not found');
      }

      const linkedPo = data.purchaseOrderId
        ? await tx.purchaseOrder.findFirst({
            where: { id: data.purchaseOrderId, businessId },
            include: { items: true },
          })
        : null;

      if (data.purchaseOrderId && !linkedPo) {
        throw new NotFoundException('Linked Purchase Order not found');
      }
      if (linkedPo && (linkedPo.status === 'CANCELLED' || linkedPo.status === 'RECEIVED')) {
        throw new BadRequestException(`Purchase Order is already ${linkedPo.status}`);
      }

      const targetStoreId = data.storeId || linkedPo?.storeId || scope?.storeId || undefined;

      // Validate products, PO pending qty, and bulk serials uniqueness
      const batchSerialSet = new Set<string>();
      const allBatchSerials: string[] = [];
      let totalReceivedCost = new Prisma.Decimal(0);

      const preparedLines: Array<{
        product: {
          id: string;
          name: string;
          sku: string;
          costPrice: Prisma.Decimal;
          salePrice: Prisma.Decimal;
          stockQuantity: number;
          requiresSerial?: boolean;
          trackSerials?: boolean;
          serialLabel?: string | null;
          inventoryItems: Array<{ id: string; onHand: number; available: number }>;
        };
        poItem: { id: string; orderedQty: number; quantity: number; receivedQty: number } | null;
        quantityReceived: number;
        unitCost: Prisma.Decimal;
        sellingPriceUpdate?: Prisma.Decimal;
        capturedSerials: string[];
      }> = [];

      for (const reqItem of data.items) {
        const product = await tx.product.findFirst({
          where: { id: reqItem.productId, businessId, isActive: true },
          include: { inventoryItems: true },
        });
        if (!product) {
          throw new BadRequestException(`Product ${reqItem.productId} not found`);
        }

        let poItem: { id: string; orderedQty: number; quantity: number; receivedQty: number } | null = null;
        if (linkedPo) {
          poItem =
            (reqItem.poItemId ? linkedPo.items.find((i) => i.id === reqItem.poItemId) : null) ??
            linkedPo.items.find((i) => i.productId === reqItem.productId) ??
            null;
          if (poItem) {
            const ordered = poItem.orderedQty > 0 ? poItem.orderedQty : poItem.quantity;
            const remaining = Math.max(0, ordered - (poItem.receivedQty ?? 0));
            if (reqItem.quantityReceived > remaining) {
              throw new BadRequestException(
                `Cannot receive ${reqItem.quantityReceived} of ${product.name}; only ${remaining} pending on PO`,
              );
            }
          }
        }

        const cleanSerials = (reqItem.capturedSerials ?? []).map((s) => s.trim()).filter(Boolean);
        const requiresSerial = Boolean(product.requiresSerial || product.trackSerials);
        if (requiresSerial && cleanSerials.length !== reqItem.quantityReceived) {
          throw new BadRequestException(
            `${product.name} requires ${reqItem.quantityReceived} unique ${product.serialLabel || 'IMEI/Serial'}(s) before finalizing GRN (got ${cleanSerials.length})`,
          );
        }

        for (const sn of cleanSerials) {
          const key = sn.toLowerCase();
          if (batchSerialSet.has(key)) {
            throw new ConflictException(`Duplicate IMEI/Serial "${sn}" detected within this GRN batch`);
          }
          batchSerialSet.add(key);
          allBatchSerials.push(sn);
        }

        const unitCost = new Prisma.Decimal(reqItem.unitCost);
        totalReceivedCost = totalReceivedCost.add(unitCost.mul(reqItem.quantityReceived));

        preparedLines.push({
          product,
          poItem,
          quantityReceived: reqItem.quantityReceived,
          unitCost,
          sellingPriceUpdate:
            reqItem.sellingPriceUpdate !== undefined && reqItem.sellingPriceUpdate > 0
              ? new Prisma.Decimal(reqItem.sellingPriceUpdate)
              : undefined,
          capturedSerials: cleanSerials,
        });
      }

      // Check existing ProductSerial table for duplicates across company/business
      if (allBatchSerials.length > 0 && typeof tx.productSerial?.findMany === 'function') {
        const existingSerials = await tx.productSerial.findMany({
          where: {
            businessId,
            serialNumber: { in: allBatchSerials },
          },
          select: { serialNumber: true },
        });
        if (existingSerials.length > 0) {
          const dupList = existingSerials.map((s) => s.serialNumber).slice(0, 3).join(', ');
          throw new ConflictException(`IMEI/Serial already exists in inventory: ${dupList}`);
        }
      }

      // Payment Settlement Math
      let effectiveAmountPaid = new Prisma.Decimal(0);
      if (data.paymentStatus === 'PAID_CASH' || data.paymentStatus === 'PAID_BANK') {
        effectiveAmountPaid = totalReceivedCost;
      } else if (data.paymentStatus === 'PARTIAL') {
        effectiveAmountPaid = new Prisma.Decimal(data.amountPaid ?? 0);
        if (effectiveAmountPaid.gt(totalReceivedCost)) {
          throw new BadRequestException('Amount paid cannot exceed total GRN cost');
        }
      }

      const year = new Date().getFullYear();
      const grnCount =
        typeof tx.goodsReceivedNote?.count === 'function'
          ? await tx.goodsReceivedNote.count({ where: { businessId } })
          : 0;
      const grnNumber = `GRN-${year}-${String(grnCount + 1).padStart(4, '0')}-${randomUUID().slice(0, 3).toUpperCase()}`;

      const grn = await tx.goodsReceivedNote.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(targetStoreId ? { storeId: targetStoreId } : {}),
          ...(linkedPo ? { purchaseOrderId: linkedPo.id } : {}),
          supplierId: supplier.id,
          grnNumber,
          supplierInvoiceRef: data.supplierInvoiceRef?.trim() || undefined,
          ...(receivedByUserId ? { receivedByUserId } : {}),
          receivedAt: new Date(),
          totalReceivedCost,
          paymentStatus: data.paymentStatus,
          amountPaid: effectiveAmountPaid,
          notes: data.notes?.trim() || undefined,
        },
      });

      // Atomic stock, weighted average cost, PO progress, and bulk ProductSerial insert
      for (const line of preparedLines) {
        await tx.gRNItem.create({
          data: {
            grnId: grn.id,
            ...(line.poItem ? { poItemId: line.poItem.id } : {}),
            productId: line.product.id,
            quantityReceived: line.quantityReceived,
            unitCost: line.unitCost,
            ...(line.sellingPriceUpdate ? { sellingPriceUpdate: line.sellingPriceUpdate } : {}),
            capturedSerials: line.capturedSerials,
          },
        });

        const inventory = line.product.inventoryItems[0];
        const oldStock = inventory ? inventory.onHand : line.product.stockQuantity;
        const newWeightedCost = this.computeWeightedAverageCost(
          oldStock,
          line.product.costPrice,
          line.quantityReceived,
          line.unitCost,
        );

        if (inventory) {
          await tx.inventoryItem.update({
            where: { id: inventory.id },
            data: {
              onHand: { increment: line.quantityReceived },
              available: { increment: line.quantityReceived },
            },
          });
          await tx.inventoryMovement.create({
            data: {
              inventoryId: inventory.id,
              type: 'INCREASE',
              quantity: line.quantityReceived,
              unitCost: line.unitCost,
              reason: `GRN ${grnNumber} (${supplier.name})${linkedPo ? ` · ${linkedPo.poNumber || linkedPo.orderNumber}` : ''}`,
              referenceId: grn.id,
              ...(receivedByUserId ? { createdById: receivedByUserId } : {}),
            },
          });
        } else {
          const createdInv = await tx.inventoryItem.create({
            data: {
              businessId,
              ...(scope?.companyId ? { companyId: scope.companyId } : {}),
              ...(targetStoreId ? { storeId: targetStoreId } : {}),
              productId: line.product.id,
              onHand: line.quantityReceived,
              available: line.quantityReceived,
            },
          });
          await tx.inventoryMovement.create({
            data: {
              inventoryId: createdInv.id,
              type: 'INCREASE',
              quantity: line.quantityReceived,
              unitCost: line.unitCost,
              reason: `GRN ${grnNumber} (${supplier.name})`,
              referenceId: grn.id,
              ...(receivedByUserId ? { createdById: receivedByUserId } : {}),
            },
          });
        }

        await tx.product.update({
          where: { id: line.product.id },
          data: {
            stockQuantity: { increment: line.quantityReceived },
            costPrice: newWeightedCost,
            ...(line.sellingPriceUpdate ? { salePrice: line.sellingPriceUpdate } : {}),
          },
        });

        // Bulk-insert captured IMEI / Serial numbers with full supplier & GRN provenance
        if (line.capturedSerials.length > 0 && typeof tx.productSerial?.createMany === 'function') {
          await tx.productSerial.createMany({
            data: line.capturedSerials.map((serialNumber) => ({
              businessId,
              ...(scope?.companyId ? { companyId: scope.companyId } : {}),
              ...(targetStoreId ? { storeId: targetStoreId } : {}),
              productId: line.product.id,
              serialNumber,
              status: 'IN_STOCK',
              grnId: grn.id,
              supplierId: supplier.id,
            })),
          });
        }

        if (line.poItem) {
          await tx.purchaseOrderItem.update({
            where: { id: line.poItem.id },
            data: {
              receivedQty: { increment: line.quantityReceived },
            },
          });
        }
      }

      // Transition linked PO status (PARTIALLY_RECEIVED vs RECEIVED)
      let nextPoStatus: string | null = null;
      if (linkedPo) {
        const refreshedPoItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: linkedPo.id },
        });
        const allFulfilled = refreshedPoItems.every((i) => {
          const ordered = i.orderedQty > 0 ? i.orderedQty : i.quantity;
          return (i.receivedQty ?? 0) >= ordered;
        });
        nextPoStatus = allFulfilled ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
        await tx.purchaseOrder.update({
          where: { id: linkedPo.id },
          data: {
            status: nextPoStatus,
            paidAmount: { increment: effectiveAmountPaid },
            ...(allFulfilled ? { receivedAt: new Date() } : {}),
          },
        });
      }

      // Update Supplier Payable Balance & Ledger
      let runningBalance = new Prisma.Decimal(supplier.payableBalance ?? supplier.outstandingBalance ?? 0);
      runningBalance = runningBalance.add(totalReceivedCost);

      await tx.supplierLedgerEntry.create({
        data: {
          businessId,
          supplierId: supplier.id,
          type: 'GRN_BILL',
          referenceId: grn.id,
          amount: totalReceivedCost,
          balanceAfter: runningBalance,
          notes: `GRN ${grnNumber}${data.supplierInvoiceRef ? ` (Inv: ${data.supplierInvoiceRef})` : ''}`,
        },
      });

      if (effectiveAmountPaid.gt(0)) {
        runningBalance = runningBalance.sub(effectiveAmountPaid);
        await tx.supplierLedgerEntry.create({
          data: {
            businessId,
            supplierId: supplier.id,
            type: 'PAYMENT',
            referenceId: grn.id,
            amount: effectiveAmountPaid.negated(),
            balanceAfter: runningBalance,
            notes: `Paid at GRN ${grnNumber} (${data.paymentStatus})`,
          },
        });

        if (typeof tx.expense?.create === 'function') {
          await tx.expense.create({
            data: {
              businessId,
              ...(scope?.companyId ? { companyId: scope.companyId } : {}),
              ...(targetStoreId ? { storeId: targetStoreId } : {}),
              category: 'Supplier Payment',
              description: `GRN ${grnNumber} payment to ${supplier.name}`,
              amount: effectiveAmountPaid,
              expenseDate: new Date(),
              notes: `Status: ${data.paymentStatus}`,
            },
          });
        }
      }

      await tx.supplier.update({
        where: { id: supplier.id },
        data: {
          payableBalance: runningBalance,
          outstandingBalance: runningBalance,
        },
      });

      return {
        id: grn.id,
        grnNumber: grn.grnNumber,
        supplierId: supplier.id,
        purchaseOrderId: linkedPo?.id ?? null,
        poStatus: nextPoStatus,
        totalReceivedCost: totalReceivedCost.toNumber(),
        amountPaid: effectiveAmountPaid.toNumber(),
        unpaidAddedToPayable: totalReceivedCost.sub(effectiveAmountPaid).toNumber(),
        supplierPayableBalance: runningBalance.toNumber(),
        serialsCapturedCount: allBatchSerials.length,
      };
    });
  }

  // Legacy quick GRN route preserved for backward compatibility
  async receiveGrn(businessId: string, data: CreateGrnDto, createdById?: string, scope?: { companyId?: string; storeId?: string; storeRole?: string }) {
    const paid = Number(data.paidAmount ?? 0);
    const total = data.items.reduce((acc, i) => acc + i.quantity * i.unitCost, 0);
    const paymentStatus: CreateFullGrnDto['paymentStatus'] =
      paid <= 0
        ? 'CREDIT_PAYABLE'
        : paid >= total
          ? (data.paymentMethod || '').toLowerCase().includes('bank')
            ? 'PAID_BANK'
            : 'PAID_CASH'
          : 'PARTIAL';

    return this.createFullGrn(
      businessId,
      {
        supplierId: data.supplierId,
        supplierInvoiceRef: data.orderNumber,
        paymentStatus,
        amountPaid: paid,
        notes: data.notes,
        items: data.items.map((i) => ({
          productId: i.productId,
          quantityReceived: i.quantity,
          unitCost: i.unitCost,
        })),
      },
      createdById,
      scope,
    );
  }

  async recordPayment(
    businessId: string,
    data: RecordSupplierPaymentDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: data.supplierId, businessId, isActive: true },
    });

    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const payAmount = new Prisma.Decimal(data.amount);
    if (payAmount.lte(0)) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }

    return this.prisma.$transaction(async (tx) => {
      const currentBal = new Prisma.Decimal(supplier.payableBalance ?? supplier.outstandingBalance ?? 0);
      const balanceAfter = currentBal.sub(payAmount);

      const entry = await tx.supplierLedgerEntry.create({
        data: {
          businessId,
          supplierId: supplier.id,
          type: 'PAYMENT',
          referenceId: data.reference,
          amount: payAmount.negated(),
          balanceAfter,
          notes: data.notes || `Supplier payment via ${data.paymentMethod || 'cash'}`,
        },
      });

      await tx.supplier.update({
        where: { id: supplier.id },
        data: {
          payableBalance: balanceAfter,
          outstandingBalance: balanceAfter,
        },
      });

      if (data.recordAsExpense !== false && typeof tx.expense?.create === 'function') {
        await tx.expense.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            category: 'Supplier Payment',
            description: `Supplier payment to ${supplier.name}`,
            amount: payAmount,
            expenseDate: new Date(),
            notes: data.notes ? `${data.notes} (Ref: ${data.reference || 'N/A'})` : `Ref: ${data.reference || 'N/A'}`,
          },
        });
      }

      return { entry, balanceAfter: balanceAfter.toNumber() };
    });
  }

  // =========================================================================
  // RETURN TO VENDOR (RTV) — SINGLE & BULK SUPPLIER RETURNS
  // =========================================================================

  async listRtvs(businessId: string, scope?: { storeId?: string; storeRole?: string }) {
    this.assertManagerOrOwner(scope?.storeRole);
    const rows = await this.prisma.supplierReturn.findMany({
      where: {
        businessId,
        ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
      },
      include: {
        supplier: { select: { id: true, name: true, companyName: true, phone: true, address: true } },
        store: { select: { id: true, name: true, city: true } },
        grn: { select: { id: true, grnNumber: true } },
        returnedBy: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, barcode: true, requiresSerial: true, serialLabel: true } },
          },
        },
      },
      orderBy: { returnedAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      ...r,
      totalDebitAmount: Number(r.totalDebitAmount),
      items: r.items.map((it) => ({
        ...it,
        unitCost: Number(it.unitCost),
        lineTotal: Number(it.lineTotal),
      })),
    }));
  }

  async createRtv(
    businessId: string,
    data: CreateRtvDto,
    returnedByUserId?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    if (!data.items || data.items.length === 0) {
      throw new BadRequestException('At least one returned item is required for RTV');
    }

    return this.prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findFirst({ where: { id: data.supplierId, businessId } });
      if (!supplier) throw new NotFoundException('Supplier not found');

      const targetStoreId = data.storeId || scope?.storeId || null;
      const year = new Date().getFullYear();
      const rtvCount = await tx.supplierReturn.count({ where: { businessId } });
      const rtvNumber = `RTV-${year}-${String(rtvCount + 1).padStart(4, '0')}-${randomUUID().slice(0, 3).toUpperCase()}`;

      let totalDebitDec = new Prisma.Decimal(0);
      const preparedItems: Array<{
        productId: string;
        quantityReturned: number;
        unitCost: Prisma.Decimal;
        lineTotal: Prisma.Decimal;
        returnedSerials: string[];
        condition: string;
        inventoryId: string;
        nextOnHand: number;
        nextAvailable: number;
      }> = [];

      for (const line of data.items) {
        const product = await tx.product.findFirst({ where: { id: line.productId, businessId } });
        if (!product) throw new NotFoundException(`Product ${line.productId} not found`);

        const inv = await tx.inventoryItem.findFirst({
          where: {
            businessId,
            productId: product.id,
            ...(targetStoreId ? { OR: [{ storeId: targetStoreId }, { storeId: null }] } : {}),
          },
          orderBy: { updatedAt: 'desc' },
        });
        if (!inv) {
          throw new BadRequestException(`No inventory record found for "${product.name}" in this branch.`);
        }
        if (inv.onHand < line.quantityReturned) {
          throw new BadRequestException(
            `Cannot return ${line.quantityReturned} unit(s) of "${product.name}" — only ${inv.onHand} in stock.`,
          );
        }

        const cleanSerials = (line.returnedSerials ?? []).map((s) => s.trim()).filter(Boolean);
        const isSerialized = Boolean(product.requiresSerial || product.trackSerials);
        if (isSerialized) {
          if (cleanSerials.length !== line.quantityReturned) {
            throw new BadRequestException(
              `"${product.name}" requires ${line.quantityReturned} exact ${product.serialLabel || 'IMEI/Serial'} number(s) for RTV.`,
            );
          }
          const uniqueSet = new Set(cleanSerials.map((s) => s.toLowerCase()));
          if (uniqueSet.size !== cleanSerials.length) {
            throw new BadRequestException(`Duplicate serial numbers detected in RTV for "${product.name}".`);
          }
          const dbSerials = await tx.productSerial.findMany({
            where: {
              businessId,
              productId: product.id,
              serialNumber: { in: cleanSerials },
            },
          });
          if (dbSerials.length !== cleanSerials.length) {
            throw new BadRequestException(
              `One or more serial/IMEI numbers for "${product.name}" were not found in inventory.`,
            );
          }
          const invalidSerial = dbSerials.find((s) => !['IN_STOCK', 'RETURNED', 'DEFECTIVE'].includes(s.status));
          if (invalidSerial) {
            throw new BadRequestException(
              `Serial "${invalidSerial.serialNumber}" has status ${invalidSerial.status} and cannot be returned to vendor.`,
            );
          }
        }

        const unitCostDec = new Prisma.Decimal(line.unitCost);
        const lineTotalDec = unitCostDec.mul(line.quantityReturned).toDecimalPlaces(2);
        totalDebitDec = totalDebitDec.add(lineTotalDec);

        preparedItems.push({
          productId: product.id,
          quantityReturned: line.quantityReturned,
          unitCost: unitCostDec,
          lineTotal: lineTotalDec,
          returnedSerials: cleanSerials,
          condition: line.condition || 'DEFECTIVE',
          inventoryId: inv.id,
          nextOnHand: Math.max(0, inv.onHand - line.quantityReturned),
          nextAvailable: Math.max(0, inv.available - line.quantityReturned),
        });
      }

      const rtv = await tx.supplierReturn.create({
        data: {
          businessId,
          companyId: scope?.companyId ?? supplier.companyId ?? null,
          storeId: targetStoreId,
          supplierId: supplier.id,
          grnId: data.grnId || null,
          rtvNumber,
          reason: data.reason || 'DEFECTIVE',
          settlementType: data.settlementType || 'DEBIT_PAYABLE',
          totalDebitAmount: totalDebitDec,
          status: 'COMPLETED',
          returnedByUserId: returnedByUserId || null,
          notes: data.notes?.trim() || null,
          items: {
            create: preparedItems.map((it) => ({
              productId: it.productId,
              quantityReturned: it.quantityReturned,
              unitCost: it.unitCost,
              lineTotal: it.lineTotal,
              returnedSerials: it.returnedSerials,
              condition: it.condition,
            })),
          },
        },
        include: {
          supplier: { select: { id: true, name: true, companyName: true, phone: true, address: true } },
          store: { select: { id: true, name: true, city: true } },
          items: {
            include: {
              product: { select: { id: true, name: true, sku: true, barcode: true, requiresSerial: true, serialLabel: true } },
            },
          },
        },
      });

      for (const it of preparedItems) {
        await tx.inventoryItem.update({
          where: { id: it.inventoryId },
          data: { onHand: it.nextOnHand, available: it.nextAvailable },
        });
        await tx.product.update({
          where: { id: it.productId },
          data: { stockQuantity: it.nextOnHand },
        });
        await tx.inventoryMovement.create({
          data: {
            inventoryId: it.inventoryId,
            type: 'DECREASE',
            quantity: it.quantityReturned,
            unitCost: it.unitCost,
            reason: `RTV ${rtvNumber} to ${supplier.name} (${it.condition})`,
            referenceId: rtv.id,
            ...(returnedByUserId ? { createdById: returnedByUserId } : {}),
          },
        });

        if (it.returnedSerials.length > 0) {
          await tx.productSerial.updateMany({
            where: {
              businessId,
              productId: it.productId,
              serialNumber: { in: it.returnedSerials },
            },
            data: {
              status: 'RETURNED_TO_VENDOR',
              notes: `Returned to ${supplier.name} via ${rtvNumber} (${it.condition})`,
            },
          });
        }
      }

      if ((data.settlementType || 'DEBIT_PAYABLE') === 'DEBIT_PAYABLE' && totalDebitDec.gt(0)) {
        const currentPayable = new Prisma.Decimal(supplier.payableBalance ?? supplier.outstandingBalance ?? 0);
        const nextPayable = currentPayable.sub(totalDebitDec);
        await tx.supplier.update({
          where: { id: supplier.id },
          data: {
            payableBalance: nextPayable,
            outstandingBalance: nextPayable,
          },
        });
        await tx.supplierLedgerEntry.create({
          data: {
            businessId,
            supplierId: supplier.id,
            type: 'RETURN',
            referenceId: rtv.id,
            amount: totalDebitDec.negated(),
            balanceAfter: nextPayable,
            notes: `RTV Debit Note ${rtvNumber} (${data.reason || 'DEFECTIVE'})`,
          },
        });
      }

      return {
        ...rtv,
        totalDebitAmount: Number(rtv.totalDebitAmount),
        items: rtv.items.map((x) => ({
          ...x,
          unitCost: Number(x.unitCost),
          lineTotal: Number(x.lineTotal),
        })),
      };
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly service: SuppliersService) {}

  @Get('stats')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  getStats(@Req() req: ScopedReq) {
    return this.service.getSupplierStats(req.tenant.id, { storeRole: req.storeUser?.role });
  }

  @Get('purchase-orders')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  listPurchaseOrders(@Req() req: ScopedReq) {
    return this.service.listPurchaseOrders(req.tenant.id, {
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('purchase-orders')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  createPurchaseOrder(@Req() req: ScopedReq, @Body() body: CreatePurchaseOrderDto) {
    return this.service.createPurchaseOrder(req.tenant.id, body, req.user?.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Patch('purchase-orders/:id/status')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  updatePurchaseOrderStatus(
    @Req() req: ScopedReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdatePoStatusDto,
  ) {
    return this.service.updatePurchaseOrderStatus(req.tenant.id, id, body.status, {
      storeRole: req.storeUser?.role,
    });
  }

  @Get('grns')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  listGrns(@Req() req: ScopedReq) {
    return this.service.listGrns(req.tenant.id, {
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('grns')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  createFullGrn(@Req() req: ScopedReq, @Body() body: CreateFullGrnDto) {
    return this.service.createFullGrn(req.tenant.id, body, req.user?.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('grn')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  receiveGrn(@Req() req: ScopedReq, @Body() body: CreateGrnDto) {
    return this.service.receiveGrn(req.tenant.id, body, req.user?.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Get('rtv')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  listRtvs(@Req() req: ScopedReq) {
    return this.service.listRtvs(req.tenant.id, {
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('rtv')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  createRtv(@Req() req: ScopedReq, @Body() body: CreateRtvDto) {
    return this.service.createRtv(req.tenant.id, body, req.user?.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('payments')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  recordPayment(@Req() req: ScopedReq, @Body() body: RecordSupplierPaymentDto) {
    return this.service.recordPayment(req.tenant.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Get()
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  list(@Req() req: ScopedReq, @Query() query: SupplierFilterQueryDto) {
    return this.service.listSuppliers(req.tenant.id, query, { storeRole: req.storeUser?.role });
  }

  @Get(':id')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  getOne(@Req() req: ScopedReq, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getSupplier(req.tenant.id, id, { storeRole: req.storeUser?.role });
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  create(@Req() req: ScopedReq, @Body() body: CreateSupplierDto) {
    return this.service.createSupplier(req.tenant.id, body, {
      companyId: req.activeCompanyId,
      storeRole: req.storeUser?.role,
    });
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  update(
    @Req() req: ScopedReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateSupplierDto,
  ) {
    return this.service.updateSupplier(req.tenant.id, id, body, { storeRole: req.storeUser?.role });
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER')
  remove(@Req() req: ScopedReq, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteSupplier(req.tenant.id, id, { storeRole: req.storeUser?.role });
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [SuppliersController],
  providers: [SuppliersService],
  exports: [SuppliersService],
})
export class SuppliersModule {}
