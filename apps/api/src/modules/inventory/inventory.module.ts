import { randomUUID } from 'node:crypto';
import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';

export class InventoryMovementDto {
  @IsString() productId!: string;
  @IsIn(['INCREASE', 'DECREASE', 'ADJUSTMENT', 'RETURN']) type!: 'INCREASE' | 'DECREASE' | 'ADJUSTMENT' | 'RETURN';
  @IsInt() @Min(1) quantity!: number;
  @IsOptional() @IsString() reason?: string;
  @IsOptional() @IsString() referenceId?: string;
  @IsOptional() @IsString() supplierId?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) paidAmount?: number;
  @IsOptional() @IsString() paymentMethod?: string;
}

export class BulkInventoryMovementItemDto {
  @IsString() productId!: string;
  @IsIn(['INCREASE', 'DECREASE', 'ADJUSTMENT', 'RETURN']) type!: 'INCREASE' | 'DECREASE' | 'ADJUSTMENT' | 'RETURN';
  @IsInt() @Min(1) quantity!: number;
  @IsOptional() @IsString() reason?: string;
}

export class BulkInventoryMovementDto {
  @IsOptional() @IsString() defaultReason?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => BulkInventoryMovementItemDto)
  items!: BulkInventoryMovementItemDto[];
}

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: AppPrismaService) {}

  async listInventory(
    businessId: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    const rows = await this.prisma.inventoryItem.findMany({
      where: {
        businessId,
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        product: {
          include: {
            category: { select: { id: true, name: true } },
            department: { select: { id: true, name: true } },
            collection: { select: { id: true, name: true } },
            subcategory: { select: { id: true, name: true } },
            serials: {
              where: {
                status: { in: ['IN_STOCK', 'RETURNED'] },
                ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
              },
              include: {
                grn: { select: { grnNumber: true } },
                supplier: { select: { name: true } },
              },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });

    if (scope?.storeRole === 'SALESPERSON') {
      return rows.map((row) => ({
        ...row,
        product: row.product ? { ...row.product, costPrice: null } : row.product,
      }));
    }

    return rows;
  }

  async getProductSerialsInspector(
    businessId: string,
    productId: string,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, businessId },
      select: { id: true, name: true, sku: true, requiresSerial: true, trackSerials: true, serialLabel: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const serials = await this.prisma.productSerial.findMany({
      where: {
        businessId,
        productId,
        ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
      },
      include: {
        grn: { select: { id: true, grnNumber: true, receivedAt: true } },
        supplier: { select: { id: true, name: true } },
        sale: { select: { id: true, saleNumber: true, createdAt: true } },
        store: { select: { id: true, name: true, city: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      product,
      counts: {
        total: serials.length,
        inStock: serials.filter((s) => s.status === 'IN_STOCK').length,
        inTransit: serials.filter((s) => s.status === 'IN_TRANSIT').length,
        sold: serials.filter((s) => s.status === 'SOLD').length,
        returned: serials.filter((s) => s.status === 'RETURNED').length,
        defective: serials.filter((s) => s.status === 'DEFECTIVE').length,
        discrepancyMissing: serials.filter((s) => s.status === 'DISCREPANCY_MISSING').length,
      },
      serials: serials.map((s) => ({
        id: s.id,
        serialNumber: s.serialNumber,
        status: s.status,
        grnId: s.grnId,
        grnNumber: s.grn?.grnNumber ?? null,
        receivedAt: s.grn?.receivedAt ?? s.createdAt,
        supplierId: s.supplierId,
        supplierName: s.supplier?.name ?? null,
        saleId: s.saleId,
        saleNumber: s.sale?.saleNumber ?? null,
        soldAt: s.soldAt,
        storeName: s.store ? `${s.store.name} (${s.store.city})` : null,
        warrantyMonths: s.warrantyMonths,
        notes: s.notes,
      })),
    };
  }

  async listMovements(
    businessId: string,
    productId?: string,
    page = 1,
    limit = 25,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const currentPage = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 25));
    const where = {
      inventory: {
        businessId,
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
        ...(productId ? { productId } : {}),
      },
    };
    const [items, total] = await Promise.all([
      this.prisma.inventoryMovement.findMany({
        where,
        skip: (currentPage - 1) * pageSize,
        take: pageSize,
        include: {
          inventory: { include: { product: true } },
          createdBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);
    return { items, page: currentPage, limit: pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async createMovement(businessId: string, data: InventoryMovementDto, createdById?: string) {
    return this.prisma.$transaction(async (transaction) => {
      const inventoryLookup =
        typeof transaction.inventoryItem?.findUnique === 'function'
          ? transaction.inventoryItem
          : this.prisma.inventoryItem;

      const inventory = await inventoryLookup.findUnique({
        where: { businessId_productId: { businessId, productId: data.productId } },
        include: { product: true },
      });

      if (!inventory) {
        throw new NotFoundException('Inventory record not found');
      }

      let nextOnHand = inventory.onHand;
      if (data.type === 'INCREASE' || data.type === 'RETURN') {
        nextOnHand += data.quantity;
      } else {
        nextOnHand = inventory.onHand - data.quantity;
        if (nextOnHand < 0) throw new BadRequestException('Insufficient stock for this adjustment');
      }

      const reserved = inventory.reserved ?? 0;
      const nextAvailable = Math.max(0, nextOnHand - reserved);

      let referenceId = data.referenceId;
      let movementReason = data.reason;
      const effectiveUnitCost =
        data.unitCost !== undefined
          ? new Prisma.Decimal(data.unitCost)
          : inventory.product?.costPrice !== undefined
            ? new Prisma.Decimal(inventory.product.costPrice)
            : undefined;

      // Optional Supplier GRN Linkage when receiving inward stock
      if (data.type === 'INCREASE' && data.supplierId && typeof transaction.supplier?.findFirst === 'function') {
        const supplier = await transaction.supplier.findFirst({
          where: { id: data.supplierId, businessId, isActive: true },
        });
        if (!supplier) {
          throw new NotFoundException('Selected supplier not found');
        }

        const unitCostVal = effectiveUnitCost ?? new Prisma.Decimal(0);
        const totalBill = unitCostVal.mul(data.quantity);
        const paidAmount = new Prisma.Decimal(data.paidAmount ?? 0);

        if (paidAmount.gt(totalBill)) {
          throw new BadRequestException('Paid amount cannot exceed GRN total bill');
        }

        const orderNumber = `GRN-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 4).toUpperCase()}`;
        const purchaseOrder = await transaction.purchaseOrder.create({
          data: {
            businessId,
            supplierId: supplier.id,
            orderNumber,
            status: 'RECEIVED',
            totalAmount: totalBill,
            paidAmount,
            notes: data.reason || `Inward GRN from /inventory`,
          },
        });

        await transaction.purchaseOrderItem.create({
          data: {
            purchaseOrderId: purchaseOrder.id,
            productId: data.productId,
            quantity: data.quantity,
            unitCost: unitCostVal,
            lineTotal: totalBill,
          },
        });

        let runningBalance = new Prisma.Decimal(supplier.outstandingBalance).add(totalBill);
        await transaction.supplierLedgerEntry.create({
          data: {
            businessId,
            supplierId: supplier.id,
            type: 'GRN_BILL',
            referenceId: purchaseOrder.id,
            amount: totalBill,
            balanceAfter: runningBalance,
            notes: `GRN #${orderNumber} — ${inventory.product?.name ?? 'Stock'} (${data.quantity} units)`,
          },
        });

        if (paidAmount.gt(0)) {
          runningBalance = runningBalance.sub(paidAmount);
          await transaction.supplierLedgerEntry.create({
            data: {
              businessId,
              supplierId: supplier.id,
              type: 'PAYMENT',
              referenceId: purchaseOrder.id,
              amount: paidAmount.negated(),
              balanceAfter: runningBalance,
              notes: `Paid on GRN #${orderNumber} via ${data.paymentMethod || 'cash'}`,
            },
          });

          if (typeof transaction.expense?.create === 'function') {
            await transaction.expense.create({
              data: {
                businessId,
                category: 'Supplier Payment',
                description: `Payment for GRN #${orderNumber} (${supplier.name})`,
                amount: paidAmount,
                expenseDate: new Date(),
                notes: `Auto-logged from inward GRN via ${data.paymentMethod || 'cash'}`,
              },
            });
          }
        }

        await transaction.supplier.update({
          where: { id: supplier.id },
          data: { outstandingBalance: runningBalance },
        });

        referenceId = purchaseOrder.id;
        movementReason = data.reason
          ? `GRN #${orderNumber} (${supplier.name}) — ${data.reason}`
          : `GRN #${orderNumber} from ${supplier.name}`;
      }

      const updatedInventory = await transaction.inventoryItem.update({
        where: { id: inventory.id },
        data: { onHand: nextOnHand, available: nextAvailable },
      });
      await transaction.inventoryMovement.create({
        data: {
          inventoryId: updatedInventory.id,
          type: data.type,
          quantity: data.quantity,
          ...(effectiveUnitCost !== undefined ? { unitCost: effectiveUnitCost } : {}),
          reason: movementReason,
          referenceId,
          ...(createdById ? { createdById } : {}),
        },
      });
      await transaction.product.update({
        where: { id: data.productId },
        data: {
          stockQuantity: nextOnHand,
          ...(data.type === 'INCREASE' && data.unitCost !== undefined ? { costPrice: data.unitCost } : {}),
        },
      });
      return updatedInventory;
    });
  }

  async createBulkMovements(
    businessId: string,
    data: BulkInventoryMovementDto,
    createdById?: string,
    scope?: { storeId?: string },
  ) {
    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new BadRequestException('At least one stock adjustment line is required.');
    }
    if (data.items.length > 500) {
      throw new BadRequestException('Maximum 500 bulk adjustment rows allowed per batch.');
    }

    return this.prisma.$transaction(async (tx) => {
      const results: Array<{ productId: string; onHand: number; available: number }> = [];
      for (const item of data.items) {
        const inventory = await tx.inventoryItem.findFirst({
          where: {
            businessId,
            productId: item.productId,
            ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
          },
          orderBy: { updatedAt: 'desc' },
        });
        if (!inventory) {
          throw new NotFoundException(`Inventory record not found for product ${item.productId}`);
        }
        const delta = item.type === 'DECREASE' ? -item.quantity : item.quantity;
        const nextOnHand = item.type === 'ADJUSTMENT' ? item.quantity : inventory.onHand + delta;
        const nextAvailable = item.type === 'ADJUSTMENT' ? item.quantity : inventory.available + delta;
        if (nextOnHand < 0 || nextAvailable < 0) {
          throw new BadRequestException(`Adjustment for product ${item.productId} would result in negative stock.`);
        }
        const updated = await tx.inventoryItem.update({
          where: { id: inventory.id },
          data: { onHand: nextOnHand, available: nextAvailable },
        });
        await tx.inventoryMovement.create({
          data: {
            inventoryId: updated.id,
            type: item.type,
            quantity: item.quantity,
            reason: item.reason?.trim() || data.defaultReason?.trim() || 'Bulk stock adjustment',
            ...(createdById ? { createdById } : {}),
          },
        });
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQuantity: nextOnHand },
        });
        results.push({ productId: item.productId, onHand: nextOnHand, available: nextAvailable });
      }
      return { adjustedCount: results.length, results };
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  async getInventory(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string; activeStoreId?: string; storeUser?: { role?: string } | null },
  ) {
    return this.inventoryService.listInventory(request.tenant.id, {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
      storeRole: request.storeUser?.role,
    });
  }

  @Get('products/:productId/serials')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  async getProductSerials(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string; activeStoreId?: string },
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.inventoryService.getProductSerialsInspector(request.tenant.id, productId, {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
    });
  }

  @Post('movements')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  async createMovement(
    @Req() request: { tenant: { id: string }; user?: { id: string } },
    @Body() body: InventoryMovementDto,
  ) {
    return this.inventoryService.createMovement(request.tenant.id, body, request.user?.id);
  }

  @Post('movements/bulk')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  async createBulkMovements(
    @Req() request: { tenant: { id: string }; user?: { id: string }; activeStoreId?: string },
    @Body() body: BulkInventoryMovementDto,
  ) {
    return this.inventoryService.createBulkMovements(request.tenant.id, body, request.user?.id, {
      storeId: request.activeStoreId,
    });
  }

  @Get('movements')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  async getMovements(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string; activeStoreId?: string },
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.listMovements(request.tenant.id, undefined, Number(page), Number(limit), {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
    });
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [InventoryController],
  providers: [InventoryService],
})
export class InventoryModule {}
