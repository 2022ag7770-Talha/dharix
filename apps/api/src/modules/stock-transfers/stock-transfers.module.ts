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
import {
  IsArray,
  IsBoolean,
  IsInt,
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
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';

export class TransferItemInputDto {
  @IsString() productId!: string;
  @IsInt() @Min(1) dispatchedQty!: number;
  @IsOptional() @IsArray() @IsString({ each: true }) dispatchedSerials?: string[];
}

export class CreateStockTransferDto {
  @IsString() fromStoreId!: string;
  @IsString() toStoreId!: string;
  @IsOptional() @IsString() courierOrDriverName?: string;
  @IsOptional() @IsString() trackingOrVehicleRef?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsBoolean() dispatchImmediately?: boolean;
  @IsArray() @ValidateNested({ each: true }) @Type(() => TransferItemInputDto) items!: TransferItemInputDto[];
}

export class ReceiveTransferItemDto {
  @IsString() transferItemId!: string;
  @IsInt() @Min(0) receivedQty!: number;
  @IsOptional() @IsInt() @Min(0) missingOrDamagedQty?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) receivedSerials?: string[];
}

export class ReceiveStockTransferDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ReceiveTransferItemDto) items!: ReceiveTransferItemDto[];
  @IsOptional() @IsString() discrepancyNotes?: string;
}

export class ResolveDiscrepancyDto {
  @IsString() resolutionNotes!: string;
  @IsOptional() @IsBoolean() markCompleted?: boolean;
}

type ScopedTransferReq = {
  tenant: { id: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  user: { id: string; isSuperAdmin?: boolean; isDharixManager?: boolean };
  storeUser?: { role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON'; storeId?: string | null } | null;
};

type TransferActorScope = {
  companyId?: string;
  activeStoreId?: string;
  storeRole?: string;
  assignedStoreId?: string | null;
  isSuperAdmin?: boolean;
  isDharixManager?: boolean;
};

@Injectable()
export class StockTransfersService {
  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  private async resolveCompany(businessId: string, providedCompanyId?: string) {
    const company = providedCompanyId
      ? await this.prisma.company.findUnique({
          where: { id: providedCompanyId },
          include: { stores: { where: { isActive: true }, orderBy: { createdAt: 'asc' } } },
        })
      : await this.prisma.company.findUnique({
          where: { businessId },
          include: { stores: { where: { isActive: true }, orderBy: { createdAt: 'asc' } } },
        });
    if (!company) throw new NotFoundException('Company context not found');
    return company;
  }

  private assertNotSalesperson(scope?: TransferActorScope) {
    if (scope?.isSuperAdmin || scope?.isDharixManager) return;
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }
  }

  private assertMultiBranchEligible(company: { planTier: string; stores: Array<{ id: string }> }) {
    const eligible =
      company.planTier === 'PRO' ||
      company.planTier === 'ENTERPRISE' ||
      company.stores.length > 1;
    if (!eligible) {
      throw new ForbiddenException({
        code: 'MULTI_BRANCH_UPGRADE_REQUIRED',
        message:
          'Inter-branch stock transfers require a multi-branch plan (PRO or ENTERPRISE) with at least 2 active branches.',
      });
    }
  }

  private async ensureDestinationProduct(
    tx: Prisma.TransactionClient,
    businessId: string,
    companyId: string,
    toStore: { id: string; name: string },
    srcProduct: {
      id: string;
      sku: string;
      name: string;
      description: string | null;
      barcode: string | null;
      costPrice: Prisma.Decimal;
      salePrice: Prisma.Decimal;
      stockAlertLevel: number;
      unit: string;
      taxRate: Prisma.Decimal | null;
      pctCode: string | null;
      trackSerials: boolean;
      requiresSerial: boolean;
      serialLabel: string;
      categoryId: string | null;
      departmentId: string | null;
      collectionId: string | null;
      subcategoryId: string | null;
    },
  ) {
    // 1. Try matching existing product in destination branch by exact name or barcode
    const existing = await tx.product.findFirst({
      where: {
        businessId,
        storeId: toStore.id,
        isActive: true,
        OR: [
          { name: { equals: srcProduct.name, mode: 'insensitive' } },
          ...(srcProduct.barcode ? [{ barcode: srcProduct.barcode }] : []),
        ],
      },
    });
    if (existing) {
      const inv = await tx.inventoryItem.findUnique({
        where: { businessId_productId: { businessId, productId: existing.id } },
      });
      if (!inv) {
        await tx.inventoryItem.create({
          data: {
            businessId,
            companyId,
            storeId: toStore.id,
            productId: existing.id,
            onHand: existing.stockQuantity,
            available: existing.stockQuantity,
            inTransitInQty: 0,
          },
        });
      }
      return existing;
    }

    // 2. Auto-provision mirror product in destination branch with unique branch SKU
    const branchCode = toStore.name
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3) || 'BR';
    let candidateSku = `${srcProduct.sku}-${branchCode}`;
    const clash = await tx.product.findUnique({
      where: { businessId_sku: { businessId, sku: candidateSku } },
    });
    if (clash) {
      candidateSku = `${srcProduct.sku}-${branchCode}${Math.floor(10 + Math.random() * 89)}`;
    }

    const cloned = await tx.product.create({
      data: {
        businessId,
        companyId,
        storeId: toStore.id,
        categoryId: srcProduct.categoryId,
        departmentId: srcProduct.departmentId,
        collectionId: srcProduct.collectionId,
        subcategoryId: srcProduct.subcategoryId,
        sku: candidateSku,
        name: srcProduct.name,
        description: srcProduct.description,
        barcode: srcProduct.barcode,
        costPrice: srcProduct.costPrice,
        salePrice: srcProduct.salePrice,
        stockQuantity: 0,
        stockAlertLevel: srcProduct.stockAlertLevel,
        unit: srcProduct.unit,
        taxRate: srcProduct.taxRate ?? 0,
        pctCode: srcProduct.pctCode,
        trackSerials: srcProduct.trackSerials,
        requiresSerial: srcProduct.requiresSerial,
        serialLabel: srcProduct.serialLabel,
        isActive: true,
      },
    });

    await tx.inventoryItem.create({
      data: {
        businessId,
        companyId,
        storeId: toStore.id,
        productId: cloned.id,
        onHand: 0,
        available: 0,
        inTransitInQty: 0,
      },
    });

    return cloned;
  }

  async listTransfers(
    businessId: string,
    scope: TransferActorScope,
    filters?: { direction?: 'all' | 'incoming' | 'outgoing' | 'discrepancy'; status?: string },
  ) {
    const company = await this.resolveCompany(businessId, scope.companyId);
    const activeStoreId = scope.activeStoreId || scope.assignedStoreId || company.stores[0]?.id || null;
    const multiBranchEligible =
      company.planTier === 'PRO' ||
      company.planTier === 'ENTERPRISE' ||
      company.stores.length > 1;

    const where: Prisma.StockTransferWhereInput = {
      companyId: company.id,
      ...(filters?.status ? { status: filters.status } : {}),
    };

    if (scope.storeRole === 'STORE_MANAGER' && scope.assignedStoreId) {
      where.OR = [{ fromStoreId: scope.assignedStoreId }, { toStoreId: scope.assignedStoreId }];
    }

    if (filters?.direction === 'incoming' && activeStoreId) {
      where.toStoreId = activeStoreId;
    } else if (filters?.direction === 'outgoing' && activeStoreId) {
      where.fromStoreId = activeStoreId;
    } else if (filters?.direction === 'discrepancy') {
      where.status = { in: ['DISCREPANCY_HOLD', 'PARTIALLY_RECEIVED'] };
    }

    const transfers = await this.prisma.stockTransfer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        fromStore: { select: { id: true, name: true, displayName: true, city: true, address: true, phone: true } },
        toStore: { select: { id: true, name: true, displayName: true, city: true, address: true, phone: true } },
        dispatchedBy: { select: { id: true, name: true, email: true } },
        receivedBy: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                barcode: true,
                unit: true,
                requiresSerial: true,
                trackSerials: true,
                serialLabel: true,
              },
            },
          },
        },
      },
    });

    const incomingInTransitCount = await this.prisma.stockTransfer.count({
      where: {
        companyId: company.id,
        status: 'IN_TRANSIT',
        ...(activeStoreId ? { toStoreId: activeStoreId } : {}),
      },
    });

    const discrepancyCount = await this.prisma.stockTransfer.count({
      where: {
        companyId: company.id,
        status: { in: ['DISCREPANCY_HOLD', 'PARTIALLY_RECEIVED'] },
      },
    });

    const totalInTransitValuation = transfers
      .filter((t) => t.status === 'IN_TRANSIT')
      .reduce((acc, t) => acc + Number(t.totalCostValuation ?? 0), 0);

    return {
      multiBranchEligible,
      planTier: company.planTier,
      activeStoreId,
      incomingInTransitCount,
      discrepancyCount,
      totalInTransitValuation,
      stores: company.stores.map((s) => ({
        id: s.id,
        name: s.displayName || s.name,
        city: s.city,
        address: s.address,
        phone: s.phone,
        registerNumber: s.registerNumber,
      })),
      transfers: transfers.map((t) => ({
        ...t,
        totalCostValuation: Number(t.totalCostValuation ?? 0),
        items: t.items.map((item) => ({
          ...item,
          unitCost: Number(item.unitCost ?? 0),
        })),
      })),
    };
  }

  async getBranchCatalog(businessId: string, storeId: string, scope: TransferActorScope) {
    this.assertNotSalesperson(scope);
    const company = await this.resolveCompany(businessId, scope.companyId);
    const store = company.stores.find((s) => s.id === storeId);
    if (!store) throw new NotFoundException('Source branch not found');

    const products = await this.prisma.product.findMany({
      where: { businessId, storeId: store.id, isActive: true },
      orderBy: { name: 'asc' },
      include: {
        department: { select: { id: true, name: true } },
        collection: { select: { id: true, name: true } },
        inventoryItems: { where: { businessId } },
        serials: {
          where: { status: { in: ['IN_STOCK', 'RETURNED'] }, activeTransferId: null },
          orderBy: { createdAt: 'asc' },
          select: { id: true, serialNumber: true, status: true },
        },
      },
    });

    return products.map((p) => {
      const inv = p.inventoryItems[0];
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        unit: p.unit,
        costPrice: Number(p.costPrice ?? 0),
        salePrice: Number(p.salePrice ?? 0),
        availableStock: inv?.available ?? p.stockQuantity,
        inTransitInQty: inv?.inTransitInQty ?? 0,
        requiresSerial: Boolean(p.requiresSerial || p.trackSerials),
        serialLabel: p.serialLabel || 'IMEI',
        departmentName: p.department?.name ?? null,
        collectionName: p.collection?.name ?? null,
        availableSerials: p.serials.map((s) => s.serialNumber),
      };
    });
  }

  async createTransfer(
    businessId: string,
    userId: string,
    data: CreateStockTransferDto,
    scope: TransferActorScope,
  ) {
    this.assertNotSalesperson(scope);
    const company = await this.resolveCompany(businessId, scope.companyId);
    this.assertMultiBranchEligible(company);

    if (data.fromStoreId === data.toStoreId) {
      throw new BadRequestException('Source branch and destination branch must be different');
    }

    const fromStore = company.stores.find((s) => s.id === data.fromStoreId);
    const toStore = company.stores.find((s) => s.id === data.toStoreId);
    if (!fromStore || !toStore) {
      throw new NotFoundException('Selected source or destination branch not found in this company');
    }

    if (
      scope.storeRole === 'STORE_MANAGER' &&
      !scope.isSuperAdmin &&
      !scope.isDharixManager &&
      scope.assignedStoreId &&
      scope.assignedStoreId !== fromStore.id
    ) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Store Managers can only dispatch stock from their assigned branch.',
      });
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new BadRequestException('At least one product item is required for a stock transfer');
    }

    const dispatchNow = data.dispatchImmediately !== false;

    const dispatchedResult = await this.prisma.$transaction(async (tx) => {
      const year = new Date().getFullYear();
      const existingCount = await tx.stockTransfer.count({ where: { companyId: company.id } });
      let transferNumber = `TRF-${year}-${String(existingCount + 1).padStart(4, '0')}`;
      const clash = await tx.stockTransfer.findUnique({ where: { transferNumber } });
      if (clash) {
        transferNumber = `TRF-${year}-${String(existingCount + 1).padStart(4, '0')}-${Math.floor(10 + Math.random() * 89)}`;
      }

      let totalValuation = new Prisma.Decimal(0);
      const preparedItems: Array<{
        srcProduct: any;
        dstProductId: string | null;
        dispatchedQty: number;
        unitCost: Prisma.Decimal;
        dispatchedSerials: string[];
      }> = [];

      for (const line of data.items) {
        const srcProduct = await tx.product.findFirst({
          where: { id: line.productId, businessId, storeId: fromStore.id, isActive: true },
          include: { inventoryItems: { where: { businessId } } },
        });
        if (!srcProduct) {
          throw new BadRequestException(`Product ${line.productId} not found in source branch ${fromStore.name}`);
        }

        const inv = srcProduct.inventoryItems[0];
        const availableQty = inv?.available ?? srcProduct.stockQuantity;
        if (line.dispatchedQty > availableQty) {
          throw new BadRequestException(
            `Insufficient stock for "${srcProduct.name}" at ${fromStore.name} (Available: ${availableQty}, Requested: ${line.dispatchedQty})`,
          );
        }

        const isSerialized = Boolean(srcProduct.requiresSerial || srcProduct.trackSerials);
        const cleanSerials = Array.from(
          new Set((line.dispatchedSerials ?? []).map((s) => s.trim()).filter(Boolean)),
        );

        if (isSerialized) {
          if (cleanSerials.length !== line.dispatchedQty) {
            throw new BadRequestException(
              `"${srcProduct.name}" requires exactly ${line.dispatchedQty} unique ${srcProduct.serialLabel || 'IMEI'} number(s) before dispatch (provided: ${cleanSerials.length})`,
            );
          }
          // Verify all serials are available and NOT IN_TRANSIT or SOLD
          const dbSerials = await tx.productSerial.findMany({
            where: { businessId, productId: srcProduct.id, serialNumber: { in: cleanSerials } },
          });
          for (const sn of cleanSerials) {
            const match = dbSerials.find((s) => s.serialNumber === sn);
            if (match && !['IN_STOCK', 'RETURNED'].includes(match.status)) {
              throw new BadRequestException(
                `${srcProduct.serialLabel || 'IMEI'} "${sn}" is currently ${match.status} and cannot be dispatched`,
              );
            }
          }
        }

        const dstProduct = dispatchNow
          ? await this.ensureDestinationProduct(tx, businessId, company.id, toStore, srcProduct)
          : null;

        const unitCost = new Prisma.Decimal(srcProduct.costPrice ?? 0);
        totalValuation = totalValuation.add(unitCost.mul(line.dispatchedQty));
        preparedItems.push({
          srcProduct,
          dstProductId: dstProduct?.id ?? null,
          dispatchedQty: line.dispatchedQty,
          unitCost,
          dispatchedSerials: cleanSerials,
        });
      }

      const transfer = await tx.stockTransfer.create({
        data: {
          businessId,
          companyId: company.id,
          transferNumber,
          fromStoreId: fromStore.id,
          toStoreId: toStore.id,
          status: dispatchNow ? 'IN_TRANSIT' : 'DRAFT',
          courierOrDriverName: data.courierOrDriverName?.trim() || null,
          trackingOrVehicleRef: data.trackingOrVehicleRef?.trim() || null,
          dispatchedByUserId: userId,
          dispatchedAt: dispatchNow ? new Date() : null,
          totalCostValuation: totalValuation,
          notes: data.notes?.trim() || null,
          items: {
            create: preparedItems.map((item) => ({
              productId: item.srcProduct.id,
              destinationProductId: item.dstProductId,
              dispatchedQty: item.dispatchedQty,
              receivedQty: 0,
              missingOrDamagedQty: 0,
              unitCost: item.unitCost,
              dispatchedSerials: item.dispatchedSerials,
              receivedSerials: [],
            })),
          },
        },
        include: {
          fromStore: { select: { id: true, name: true, displayName: true, city: true } },
          toStore: { select: { id: true, name: true, displayName: true, city: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true, requiresSerial: true } } } },
        },
      });

      if (dispatchNow) {
        for (const item of preparedItems) {
          // 1. Deduct source branch stock
          await tx.product.update({
            where: { id: item.srcProduct.id },
            data: { stockQuantity: { decrement: item.dispatchedQty } },
          });
          const srcInv = await tx.inventoryItem.findUnique({
            where: { businessId_productId: { businessId, productId: item.srcProduct.id } },
          });
          if (srcInv) {
            await tx.inventoryItem.update({
              where: { id: srcInv.id },
              data: {
                onHand: { decrement: item.dispatchedQty },
                available: { decrement: item.dispatchedQty },
              },
            });
            await tx.inventoryMovement.create({
              data: {
                inventoryId: srcInv.id,
                type: 'DECREASE',
                quantity: item.dispatchedQty,
                unitCost: item.unitCost,
                reason: `Dispatched ${transferNumber} to ${toStore.displayName || toStore.name}`,
                referenceId: transfer.id,
                createdById: userId,
              },
            });
          }

          // 2. Increment destination branch inTransitInQty
          if (item.dstProductId) {
            await tx.inventoryItem.updateMany({
              where: { businessId, productId: item.dstProductId },
              data: { inTransitInQty: { increment: item.dispatchedQty } },
            });
          }

          // 3. Lock all dispatched IMEIs/Serials to IN_TRANSIT
          for (const sn of item.dispatchedSerials) {
            const existingSerial = await tx.productSerial.findFirst({
              where: { businessId, serialNumber: sn },
            });
            if (existingSerial) {
              await tx.productSerial.update({
                where: { id: existingSerial.id },
                data: { status: 'IN_TRANSIT', activeTransferId: transfer.id },
              });
            } else {
              await tx.productSerial.create({
                data: {
                  businessId,
                  companyId: company.id,
                  storeId: fromStore.id,
                  productId: item.srcProduct.id,
                  serialNumber: sn,
                  status: 'IN_TRANSIT',
                  activeTransferId: transfer.id,
                },
              });
            }
          }
        }
      }

      return {
        ...transfer,
        totalCostValuation: Number(transfer.totalCostValuation ?? 0),
      };
    });

    if (this.notificationsService && data.dispatchImmediately !== false) {
      void this.notificationsService
        .checkAndNotifyLowStock({
          businessId,
          companyId: company.id,
          storeId: fromStore.id,
          productIds: data.items.map((i) => i.productId),
        })
        .catch(() => {});
    }

    return dispatchedResult;
  }

  async receiveTransfer(
    businessId: string,
    transferId: string,
    userId: string,
    data: ReceiveStockTransferDto,
    scope: TransferActorScope,
  ) {
    this.assertNotSalesperson(scope);
    const company = await this.resolveCompany(businessId, scope.companyId);

    const transfer = await this.prisma.stockTransfer.findFirst({
      where: { id: transferId, companyId: company.id },
      include: {
        fromStore: true,
        toStore: true,
        items: { include: { product: true } },
      },
    });
    if (!transfer) throw new NotFoundException('Stock transfer not found');

    if (!['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status)) {
      throw new BadRequestException(`Transfer ${transfer.transferNumber} cannot be received (status: ${transfer.status})`);
    }

    if (
      scope.storeRole === 'STORE_MANAGER' &&
      !scope.isSuperAdmin &&
      !scope.isDharixManager &&
      scope.assignedStoreId &&
      scope.assignedStoreId !== transfer.toStoreId
    ) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Only the destination branch Manager or Company Owner can receive this shipment.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      let hasDiscrepancy = false;
      const missingSummary: string[] = [];

      for (const tItem of transfer.items) {
        const input = data.items.find((i) => i.transferItemId === tItem.id);
        const isSerialized = tItem.dispatchedSerials.length > 0 || Boolean(tItem.product.requiresSerial);

        let actualReceivedQty = input ? Number(input.receivedQty) : tItem.dispatchedQty;
        let actualMissingQty = input?.missingOrDamagedQty !== undefined
          ? Number(input.missingOrDamagedQty)
          : Math.max(0, tItem.dispatchedQty - actualReceivedQty);
        let verifiedSerials: string[] = [];

        if (isSerialized && tItem.dispatchedSerials.length > 0) {
          const scannedList = Array.from(
            new Set((input?.receivedSerials ?? []).map((s) => s.trim()).filter(Boolean)),
          );
          const expectedSet = new Set(tItem.dispatchedSerials);
          const unexpected = scannedList.filter((sn) => !expectedSet.has(sn));
          if (unexpected.length > 0) {
            throw new BadRequestException(
              `Unexpected IMEI/Serial(s) scanned for "${tItem.product.name}": ${unexpected.join(', ')} (not part of ${transfer.transferNumber})`,
            );
          }
          verifiedSerials = scannedList;
          actualReceivedQty = verifiedSerials.length;
          actualMissingQty = tItem.dispatchedSerials.length - verifiedSerials.length;
        } else {
          if (actualReceivedQty < 0 || actualReceivedQty > tItem.dispatchedQty) {
            throw new BadRequestException(
              `Invalid received quantity for "${tItem.product.name}" (max: ${tItem.dispatchedQty})`,
            );
          }
          actualMissingQty = Math.max(0, tItem.dispatchedQty - actualReceivedQty);
        }

        if (actualMissingQty > 0) {
          hasDiscrepancy = true;
          missingSummary.push(`${tItem.product.name}: missing/damaged ${actualMissingQty} of ${tItem.dispatchedQty}`);
        }

        // Resolve or ensure destination branch product
        let dstProductId = tItem.destinationProductId;
        if (!dstProductId) {
          const ensured = await this.ensureDestinationProduct(
            tx,
            businessId,
            company.id,
            transfer.toStore,
            tItem.product,
          );
          dstProductId = ensured.id;
        }

        await tx.stockTransferItem.update({
          where: { id: tItem.id },
          data: {
            destinationProductId: dstProductId,
            receivedQty: actualReceivedQty,
            missingOrDamagedQty: actualMissingQty,
            receivedSerials: verifiedSerials,
          },
        });

        // Update destination branch Inventory & Product stock
        const dstInv = await tx.inventoryItem.findUnique({
          where: { businessId_productId: { businessId, productId: dstProductId } },
        });
        if (dstInv) {
          const nextInTransit = Math.max(0, (dstInv.inTransitInQty ?? 0) - tItem.dispatchedQty);
          await tx.inventoryItem.update({
            where: { id: dstInv.id },
            data: {
              inTransitInQty: nextInTransit,
              ...(actualReceivedQty > 0
                ? { onHand: { increment: actualReceivedQty }, available: { increment: actualReceivedQty } }
                : {}),
            },
          });
          if (actualReceivedQty > 0) {
            await tx.inventoryMovement.create({
              data: {
                inventoryId: dstInv.id,
                type: 'INCREASE',
                quantity: actualReceivedQty,
                unitCost: tItem.unitCost,
                reason: `Received ${transfer.transferNumber} from ${transfer.fromStore.displayName || transfer.fromStore.name}`,
                referenceId: transfer.id,
                createdById: userId,
              },
            });
          }
        }

        if (actualReceivedQty > 0) {
          await tx.product.update({
            where: { id: dstProductId },
            data: { stockQuantity: { increment: actualReceivedQty } },
          });
        }

        // Update ProductSerial statuses
        if (tItem.dispatchedSerials.length > 0) {
          const verifiedSet = new Set(verifiedSerials);
          for (const sn of tItem.dispatchedSerials) {
            if (verifiedSet.has(sn)) {
              await tx.productSerial.updateMany({
                where: { businessId, serialNumber: sn },
                data: {
                  storeId: transfer.toStoreId,
                  productId: dstProductId,
                  status: 'IN_STOCK',
                  activeTransferId: null,
                },
              });
            } else {
              await tx.productSerial.updateMany({
                where: { businessId, serialNumber: sn },
                data: {
                  status: 'DISCREPANCY_MISSING',
                  activeTransferId: transfer.id,
                },
              });
            }
          }
        }
      }

      const finalStatus = hasDiscrepancy ? 'DISCREPANCY_HOLD' : 'COMPLETED';
      const compiledNotes = hasDiscrepancy
        ? [data.discrepancyNotes?.trim(), ...missingSummary].filter(Boolean).join(' | ')
        : null;

      const updated = await tx.stockTransfer.update({
        where: { id: transfer.id },
        data: {
          status: finalStatus,
          receivedByUserId: userId,
          receivedAt: new Date(),
          ...(compiledNotes ? { discrepancyNotes: compiledNotes } : {}),
        },
        include: {
          fromStore: { select: { id: true, name: true, displayName: true, city: true } },
          toStore: { select: { id: true, name: true, displayName: true, city: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });

      if (hasDiscrepancy && typeof tx.auditLog?.create === 'function') {
        await tx.auditLog.create({
          data: {
            businessId,
            companyId: company.id,
            storeId: transfer.toStoreId,
            actorUserId: userId,
            action: 'STOCK_TRANSFER_DISCREPANCY',
            entityType: 'stock_transfer',
            entityId: transfer.id,
            reason: `Discrepancy on ${transfer.transferNumber}: ${compiledNotes}`,
            metadata: { transferNumber: transfer.transferNumber, missingSummary },
          },
        });
      }

      return {
        ...updated,
        totalCostValuation: Number(updated.totalCostValuation ?? 0),
        hasDiscrepancy,
      };
    });
  }

  async resolveDiscrepancy(
    businessId: string,
    transferId: string,
    userId: string,
    data: ResolveDiscrepancyDto,
    scope: TransferActorScope,
  ) {
    if (!scope.isSuperAdmin && scope.storeRole !== 'COMPANY_OWNER') {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Only the Company Owner can resolve stock transfer discrepancies.',
      });
    }
    const company = await this.resolveCompany(businessId, scope.companyId);
    const transfer = await this.prisma.stockTransfer.findFirst({
      where: { id: transferId, companyId: company.id },
    });
    if (!transfer) throw new NotFoundException('Stock transfer not found');

    return this.prisma.stockTransfer.update({
      where: { id: transfer.id },
      data: {
        status: data.markCompleted !== false ? 'COMPLETED' : 'PARTIALLY_RECEIVED',
        discrepancyNotes: `${transfer.discrepancyNotes ? `${transfer.discrepancyNotes} | ` : ''}Resolved by Owner: ${data.resolutionNotes.trim()}`,
      },
    });
  }

  async cancelTransfer(
    businessId: string,
    transferId: string,
    userId: string,
    scope: TransferActorScope,
  ) {
    this.assertNotSalesperson(scope);
    const company = await this.resolveCompany(businessId, scope.companyId);
    const transfer = await this.prisma.stockTransfer.findFirst({
      where: { id: transferId, companyId: company.id },
      include: { items: true },
    });
    if (!transfer) throw new NotFoundException('Stock transfer not found');

    if (!['DRAFT', 'IN_TRANSIT'].includes(transfer.status)) {
      throw new BadRequestException(`Cannot cancel transfer in status ${transfer.status}`);
    }

    if (
      scope.storeRole === 'STORE_MANAGER' &&
      !scope.isSuperAdmin &&
      scope.assignedStoreId &&
      scope.assignedStoreId !== transfer.fromStoreId
    ) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Company Owner to cancel transfers from other branches.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      if (transfer.status === 'IN_TRANSIT') {
        for (const item of transfer.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: item.dispatchedQty } },
          });
          const srcInv = await tx.inventoryItem.findUnique({
            where: { businessId_productId: { businessId, productId: item.productId } },
          });
          if (srcInv) {
            await tx.inventoryItem.update({
              where: { id: srcInv.id },
              data: {
                onHand: { increment: item.dispatchedQty },
                available: { increment: item.dispatchedQty },
              },
            });
            await tx.inventoryMovement.create({
              data: {
                inventoryId: srcInv.id,
                type: 'RETURN',
                quantity: item.dispatchedQty,
                unitCost: item.unitCost,
                reason: `Cancelled transfer ${transfer.transferNumber} — stock restored`,
                referenceId: transfer.id,
                createdById: userId,
              },
            });
          }
          if (item.destinationProductId) {
            const dstInv = await tx.inventoryItem.findUnique({
              where: { businessId_productId: { businessId, productId: item.destinationProductId } },
            });
            if (dstInv) {
              await tx.inventoryItem.update({
                where: { id: dstInv.id },
                data: { inTransitInQty: Math.max(0, (dstInv.inTransitInQty ?? 0) - item.dispatchedQty) },
              });
            }
          }
          if (item.dispatchedSerials.length > 0) {
            await tx.productSerial.updateMany({
              where: { businessId, serialNumber: { in: item.dispatchedSerials } },
              data: { status: 'IN_STOCK', activeTransferId: null },
            });
          }
        }
      }

      return tx.stockTransfer.update({
        where: { id: transfer.id },
        data: { status: 'CANCELLED' },
      });
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('stock-transfers')
export class StockTransfersController {
  constructor(private readonly service: StockTransfersService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  list(
    @Req() req: ScopedTransferReq,
    @Query('direction') direction?: 'all' | 'incoming' | 'outgoing' | 'discrepancy',
    @Query('status') status?: string,
  ) {
    return this.service.listTransfers(
      req.tenant.id,
      {
        companyId: req.activeCompanyId,
        activeStoreId: req.activeStoreId,
        storeRole: req.storeUser?.role,
        assignedStoreId: req.storeUser?.storeId,
        isSuperAdmin: req.user.isSuperAdmin,
        isDharixManager: req.user.isDharixManager,
      },
      { direction, status },
    );
  }

  @Get('branch-catalog/:storeId')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  branchCatalog(@Req() req: ScopedTransferReq, @Param('storeId', ParseUUIDPipe) storeId: string) {
    return this.service.getBranchCatalog(req.tenant.id, storeId, {
      companyId: req.activeCompanyId,
      activeStoreId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    });
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  create(@Req() req: ScopedTransferReq, @Body() body: CreateStockTransferDto) {
    return this.service.createTransfer(req.tenant.id, req.user.id, body, {
      companyId: req.activeCompanyId,
      activeStoreId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    });
  }

  @Post(':id/receive')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  receive(
    @Req() req: ScopedTransferReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReceiveStockTransferDto,
  ) {
    return this.service.receiveTransfer(req.tenant.id, id, req.user.id, body, {
      companyId: req.activeCompanyId,
      activeStoreId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    });
  }

  @Post(':id/resolve-discrepancy')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  resolveDiscrepancy(
    @Req() req: ScopedTransferReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ResolveDiscrepancyDto,
  ) {
    return this.service.resolveDiscrepancy(req.tenant.id, id, req.user.id, body, {
      companyId: req.activeCompanyId,
      activeStoreId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    });
  }

  @Post(':id/cancel')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  cancel(@Req() req: ScopedTransferReq, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancelTransfer(req.tenant.id, id, req.user.id, {
      companyId: req.activeCompanyId,
      activeStoreId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    });
  }
}

@Module({
  imports: [DatabaseModule, NotificationsModule],
  controllers: [StockTransfersController],
  providers: [StockTransfersService],
  exports: [StockTransfersService],
})
export class StockTransfersModule {}
