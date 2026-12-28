import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Optional, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Min, MinLength, ValidateNested } from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { RealtimeEventsService } from '../events/realtime-events.module';

export class QuickAddProductDto {
  @IsString() @MinLength(1, { message: 'Item Name is required' }) name!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01, { message: 'Retail Price must be greater than 0' }) salePrice!: number;
  @IsOptional() @IsInt() @Min(0) openingStock?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) costPrice?: number;
  @IsOptional() @IsString() unit?: string;
}

export class CategoryDto {
  @IsString() name!: string;
  @IsOptional() @IsString() slug?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() parentId?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) customCommissionPercent?: number;
}

export class DepartmentDto {
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsString() code?: string;
}

export class CollectionDto {
  @IsString() @MinLength(1) departmentId!: string;
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsString() code?: string;
}

export class SubcategoryDto {
  @IsString() @MinLength(1) departmentId!: string;
  @IsOptional() @IsString() collectionId?: string;
  @IsString() @MinLength(1) name!: string;
}

export class ProductDto {
  @IsOptional() @IsString() categoryId?: string;
  @IsString() @MinLength(1, { message: 'Department is required' }) departmentId!: string;
  @IsString() @MinLength(1, { message: 'Collection is required' }) collectionId!: string;
  @IsOptional() @IsString() subcategoryId?: string;
  @IsOptional() @IsString() sku?: string;
  @IsString() @MinLength(1, { message: 'Item Name is required' }) name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() barcode?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) costPrice?: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01, { message: 'Retail Price must be greater than 0' }) salePrice!: number;
  @IsOptional() @IsNumber() @Min(0) stockAlertLevel?: number;
  @IsOptional() @IsInt() @Min(0) initialStock?: number;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) taxRate?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) customCommissionPercent?: number;
  @IsOptional() @IsString() pctCode?: string;
  @IsOptional() @IsBoolean() trackSerials?: boolean;
  @IsOptional() @IsBoolean() requiresSerial?: boolean;
  @IsOptional() @IsString() serialLabel?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) initialSerials?: string[];
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class BulkImportProductRowDto {
  @IsString() name!: string;
  @IsString() department!: string;
  @IsString() collection!: string;
  @IsOptional() @IsString() subcategory?: string;
  @IsNumber({ maxDecimalPlaces: 2 }) salePrice!: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) costPrice?: number;
  @IsOptional() @IsString() sku?: string;
  @IsOptional() @IsString() barcode?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) taxRate?: number;
  @IsOptional() @IsBoolean() requiresSerial?: boolean;
  @IsOptional() @IsString() serialLabel?: string;
  @IsOptional() @IsInt() @Min(0) openingStock?: number;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() unit?: string;
}

export class BulkImportProductsDto {
  @IsOptional() @IsIn(['SKIP', 'UPDATE']) duplicateStrategy?: 'SKIP' | 'UPDATE';
  @IsArray() @ValidateNested({ each: true }) @Type(() => BulkImportProductRowDto) rows!: BulkImportProductRowDto[];
}

function toCatalogCode(name: string): string {
  return (
    name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'ITEM'
  );
}

function generateAutoSku(name: string, indexOffset = 0): string {
  const prefix =
    name
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4) || 'ITEM';
  const rand = Math.floor(1000 + Math.random() * 9000) + indexOffset;
  return `${prefix}-${String(rand).slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
}

function generateAutoEan13(): string {
  let body = '';
  for (let i = 0; i < 9; i += 1) body += Math.floor(Math.random() * 10).toString();
  const twelve = `896${body}`;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const d = Number(twelve[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${twelve}${check}`;
}

export class ProductVariantDto {
  @IsString() name!: string;
  @IsOptional() @IsString() size?: string;
  @IsOptional() @IsString() color?: string;
  @IsOptional() @IsString() pack?: string;
  @IsString() sku!: string;
  @IsOptional() @IsString() barcode?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) costPrice?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) salePrice?: number;
  @IsOptional() @IsInt() @Min(0) stockQuantity?: number;
}

export class AddProductSerialsDto {
  @IsOptional() @IsString() serialNumber?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) serialNumbers?: string[];
  @IsOptional() @IsInt() @Min(0) warrantyMonths?: number;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsBoolean() adjustStock?: boolean;
}

function isUniqueConstraintError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === 'P2002';
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  async quickAddProduct(
    businessId: string,
    data: QuickAddProductDto,
    actorId?: string,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const cleanName = data.name.trim();
    if (!cleanName) throw new BadRequestException('Item Name is required');
    const salePrice = Number(data.salePrice);
    if (!Number.isFinite(salePrice) || salePrice <= 0) {
      throw new BadRequestException('Retail Price must be greater than 0');
    }
    const openingStock =
      data.openingStock !== undefined && data.openingStock !== null
        ? Math.max(0, Math.floor(Number(data.openingStock)))
        : 100;
    const costPrice =
      data.costPrice !== undefined && data.costPrice !== null
        ? Math.max(0, Number(data.costPrice))
        : Number((salePrice * 0.8).toFixed(2));

    const resolvedCompanyId = await this.resolveCompanyId(businessId, scope?.companyId);

    const created = await this.prisma.$transaction(async (tx) => {
      // Ensure default "General" Department & "General Items" Collection exist for quick checkout creation
      let dept = await tx.department.findFirst({
        where: { companyId: resolvedCompanyId, code: 'GENERAL' },
      });
      if (!dept) {
        dept = await tx.department.create({
          data: {
            companyId: resolvedCompanyId,
            businessId,
            name: 'General',
            code: 'GENERAL',
            isActive: true,
          },
        });
      }

      let col = await tx.collection.findFirst({
        where: { companyId: resolvedCompanyId, departmentId: dept.id, code: 'GENERAL-ITEMS' },
      });
      if (!col) {
        col = await tx.collection.create({
          data: {
            companyId: resolvedCompanyId,
            departmentId: dept.id,
            name: 'General Items',
            code: 'GENERAL-ITEMS',
            isActive: true,
          },
        });
      }

      const sku = generateAutoSku(cleanName);
      const barcode = generateAutoEan13();

      const product = await tx.product.create({
        data: {
          businessId,
          companyId: resolvedCompanyId,
          storeId: scope?.storeId ?? null,
          departmentId: dept.id,
          collectionId: col.id,
          sku,
          barcode,
          name: cleanName,
          costPrice,
          salePrice,
          stockQuantity: openingStock,
          stockAlertLevel: 5,
          unit: data.unit?.trim() || 'pcs',
          taxRate: 0,
          isActive: true,
        },
      });

      const inventory = await tx.inventoryItem.create({
        data: {
          businessId,
          companyId: resolvedCompanyId,
          storeId: scope?.storeId ?? null,
          productId: product.id,
          onHand: openingStock,
          available: openingStock,
          lowStockThreshold: 5,
          preferredReorderQty: 10,
        },
      });

      if (openingStock > 0) {
        await tx.inventoryMovement.create({
          data: {
            inventoryId: inventory.id,
            type: 'INCREASE',
            quantity: openingStock,
            unitCost: costPrice,
            reason: 'Quick Add product created during POS checkout',
            ...(actorId ? { createdById: actorId } : {}),
          },
        });
      }

      return tx.product.findUnique({
        where: { id: product.id },
        include: {
          department: { select: { id: true, name: true, code: true } },
          collection: { select: { id: true, name: true, code: true } },
          subcategory: { select: { id: true, name: true } },
          inventoryItems: true,
        },
      });
    });

    this.realtimeEvents?.emit({
      type: 'PRODUCT_QUICK_ADDED',
      businessId,
      companyId: resolvedCompanyId,
      storeId: scope?.storeId,
      scopes: ['products', 'inventory', 'dashboard'],
    });

    return created;
  }

  async resolveCompanyId(businessId: string, providedCompanyId?: string): Promise<string> {
    if (providedCompanyId) return providedCompanyId;
    const company = await this.prisma.company.findUnique({
      where: { businessId },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Company context not found');
    return company.id;
  }

  async getCatalogHierarchy(businessId: string, companyId?: string) {
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    const departments = await this.prisma.department.findMany({
      where: { companyId: resolvedCompanyId, isActive: true },
      orderBy: { name: 'asc' },
      include: {
        collections: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
          include: {
            subcategories: {
              where: { isActive: true },
              orderBy: { name: 'asc' },
            },
            _count: { select: { products: true } },
          },
        },
        subcategories: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
        },
        _count: { select: { products: true } },
      },
    });
    return { departments };
  }

  async listDepartments(businessId: string, companyId?: string) {
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    return this.prisma.department.findMany({
      where: { companyId: resolvedCompanyId, isActive: true },
      orderBy: { name: 'asc' },
      include: {
        collections: { where: { isActive: true }, orderBy: { name: 'asc' } },
        _count: { select: { products: true, collections: true } },
      },
    });
  }

  async createDepartment(businessId: string, companyId: string | undefined, data: DepartmentDto) {
    const name = data.name?.trim();
    if (!name) throw new BadRequestException('Department name is required');
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);

    const existing = await this.prisma.department.findFirst({
      where: { companyId: resolvedCompanyId, name: { equals: name, mode: 'insensitive' }, isActive: true },
    });
    if (existing) {
      throw new ConflictException(`Department "${existing.name}" already exists`);
    }

    const code = data.code?.trim() ? toCatalogCode(data.code) : toCatalogCode(name);
    try {
      return await this.prisma.department.create({
        data: {
          companyId: resolvedCompanyId,
          businessId,
          name,
          code,
          isActive: true,
        },
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return this.prisma.department.create({
          data: {
            companyId: resolvedCompanyId,
            businessId,
            name,
            code: `${code}-${Math.floor(100 + Math.random() * 900)}`,
            isActive: true,
          },
        });
      }
      throw err;
    }
  }

  async updateDepartment(businessId: string, companyId: string | undefined, id: string, data: Partial<DepartmentDto>) {
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    const dept = await this.prisma.department.findFirst({ where: { id, companyId: resolvedCompanyId } });
    if (!dept) throw new NotFoundException('Department not found');
    const name = data.name?.trim();
    return this.prisma.department.update({
      where: { id: dept.id },
      data: {
        ...(name ? { name } : {}),
        ...(data.code?.trim() ? { code: toCatalogCode(data.code) } : {}),
      },
    });
  }

  async archiveDepartment(businessId: string, companyId: string | undefined, id: string) {
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    const dept = await this.prisma.department.findFirst({ where: { id, companyId: resolvedCompanyId } });
    if (!dept) throw new NotFoundException('Department not found');
    return this.prisma.department.update({ where: { id: dept.id }, data: { isActive: false } });
  }

  async listCollections(businessId: string, companyId?: string, departmentId?: string) {
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    return this.prisma.collection.findMany({
      where: {
        companyId: resolvedCompanyId,
        isActive: true,
        ...(departmentId ? { departmentId } : {}),
      },
      orderBy: { name: 'asc' },
      include: {
        department: { select: { id: true, name: true, code: true } },
        subcategories: { where: { isActive: true }, orderBy: { name: 'asc' } },
        _count: { select: { products: true } },
      },
    });
  }

  async createCollection(businessId: string, companyId: string | undefined, data: CollectionDto) {
    const name = data.name?.trim();
    if (!name) throw new BadRequestException('Collection name is required');
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    const dept = await this.prisma.department.findFirst({
      where: { id: data.departmentId, companyId: resolvedCompanyId, isActive: true },
    });
    if (!dept) throw new NotFoundException('Selected Department not found');

    const existing = await this.prisma.collection.findFirst({
      where: {
        companyId: resolvedCompanyId,
        departmentId: dept.id,
        name: { equals: name, mode: 'insensitive' },
        isActive: true,
      },
    });
    if (existing) {
      throw new ConflictException(`Collection "${existing.name}" already exists in ${dept.name}`);
    }

    const code = data.code?.trim() ? toCatalogCode(data.code) : toCatalogCode(name);
    try {
      return await this.prisma.collection.create({
        data: {
          companyId: resolvedCompanyId,
          departmentId: dept.id,
          name,
          code,
          isActive: true,
        },
        include: { department: { select: { id: true, name: true, code: true } } },
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        return this.prisma.collection.create({
          data: {
            companyId: resolvedCompanyId,
            departmentId: dept.id,
            name,
            code: `${code}-${Math.floor(100 + Math.random() * 900)}`,
            isActive: true,
          },
          include: { department: { select: { id: true, name: true, code: true } } },
        });
      }
      throw err;
    }
  }

  async updateCollection(businessId: string, companyId: string | undefined, id: string, data: Partial<CollectionDto>) {
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    const col = await this.prisma.collection.findFirst({ where: { id, companyId: resolvedCompanyId } });
    if (!col) throw new NotFoundException('Collection not found');
    return this.prisma.collection.update({
      where: { id: col.id },
      data: {
        ...(data.name?.trim() ? { name: data.name.trim() } : {}),
        ...(data.code?.trim() ? { code: toCatalogCode(data.code) } : {}),
        ...(data.departmentId ? { departmentId: data.departmentId } : {}),
      },
    });
  }

  async archiveCollection(businessId: string, companyId: string | undefined, id: string) {
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    const col = await this.prisma.collection.findFirst({ where: { id, companyId: resolvedCompanyId } });
    if (!col) throw new NotFoundException('Collection not found');
    return this.prisma.collection.update({ where: { id: col.id }, data: { isActive: false } });
  }

  async listSubcategories(businessId: string, companyId?: string, departmentId?: string, collectionId?: string) {
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    return this.prisma.subcategory.findMany({
      where: {
        companyId: resolvedCompanyId,
        isActive: true,
        ...(departmentId ? { departmentId } : {}),
        ...(collectionId ? { collectionId } : {}),
      },
      orderBy: { name: 'asc' },
      include: {
        department: { select: { id: true, name: true } },
        collection: { select: { id: true, name: true } },
        _count: { select: { products: true } },
      },
    });
  }

  async createSubcategory(businessId: string, companyId: string | undefined, data: SubcategoryDto) {
    const name = data.name?.trim();
    if (!name) throw new BadRequestException('Subcategory name is required');
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    const dept = await this.prisma.department.findFirst({
      where: { id: data.departmentId, companyId: resolvedCompanyId, isActive: true },
    });
    if (!dept) throw new NotFoundException('Selected Department not found');

    if (data.collectionId) {
      const col = await this.prisma.collection.findFirst({
        where: { id: data.collectionId, companyId: resolvedCompanyId, departmentId: dept.id, isActive: true },
      });
      if (!col) throw new NotFoundException('Selected Collection not found in this Department');
    }

    const existing = await this.prisma.subcategory.findFirst({
      where: {
        companyId: resolvedCompanyId,
        departmentId: dept.id,
        collectionId: data.collectionId || null,
        name: { equals: name, mode: 'insensitive' },
        isActive: true,
      },
    });
    if (existing) {
      throw new ConflictException(`Subcategory "${existing.name}" already exists`);
    }

    return this.prisma.subcategory.create({
      data: {
        companyId: resolvedCompanyId,
        departmentId: dept.id,
        collectionId: data.collectionId || null,
        name,
        isActive: true,
      },
      include: {
        department: { select: { id: true, name: true } },
        collection: { select: { id: true, name: true } },
      },
    });
  }

  async archiveSubcategory(businessId: string, companyId: string | undefined, id: string) {
    const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId);
    const sub = await this.prisma.subcategory.findFirst({ where: { id, companyId: resolvedCompanyId } });
    if (!sub) throw new NotFoundException('Subcategory not found');
    return this.prisma.subcategory.update({ where: { id: sub.id }, data: { isActive: false } });
  }

  async listCategories(businessId: string) {
    return this.prisma.category.findMany({
      where: { businessId, isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async listProducts(
    businessId: string,
    search?: string,
    categoryId?: string,
    page = 1,
    limit = 25,
    scope?: {
      companyId?: string;
      storeId?: string;
      storeRole?: string;
      departmentId?: string;
      collectionId?: string;
      subcategoryId?: string;
    },
  ) {
    const currentPage = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(limit) || 25));
    const trimmedSearch = search?.trim();
    const where: Prisma.ProductWhereInput = {
      businessId,
      isActive: true,
      ...(scope?.storeId ? { storeId: scope.storeId } : {}),
      ...(scope?.departmentId ? { departmentId: scope.departmentId } : {}),
      ...(scope?.collectionId ? { collectionId: scope.collectionId } : {}),
      ...(scope?.subcategoryId ? { subcategoryId: scope.subcategoryId } : {}),
      ...(trimmedSearch
        ? {
            OR: [
              { barcode: { equals: trimmedSearch, mode: 'insensitive' } },
              { sku: { equals: trimmedSearch, mode: 'insensitive' } },
              {
                serials: {
                  some: {
                    serialNumber: { equals: trimmedSearch, mode: 'insensitive' },
                    status: { in: ['IN_STOCK', 'RETURNED'] },
                  },
                },
              },
              { barcode: { contains: trimmedSearch, mode: 'insensitive' } },
              { sku: { contains: trimmedSearch, mode: 'insensitive' } },
              { name: { contains: trimmedSearch, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(categoryId && !scope?.departmentId
        ? { AND: [{ OR: [{ categoryId }, { departmentId: categoryId }] }] }
        : {}),
    };
    const [rawItems, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip: (currentPage - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          category: true,
          department: { select: { id: true, name: true, code: true } },
          collection: { select: { id: true, name: true, code: true, departmentId: true } },
          subcategory: { select: { id: true, name: true, collectionId: true, departmentId: true } },
          variants: { where: { isActive: true } },
          serials: { where: { status: { in: ['IN_STOCK', 'RETURNED'] } } },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    const hideCost = scope?.storeRole === 'SALESPERSON';
    const sanitize = <T extends { costPrice: unknown; variants?: Array<{ costPrice: unknown }> }>(list: T[]) =>
      hideCost
        ? list.map((item) => ({
            ...item,
            costPrice: null,
            variants: item.variants?.map((v) => ({ ...v, costPrice: null })),
          }))
        : list;

    if (!trimmedSearch) {
      return { items: sanitize(rawItems), page: currentPage, limit: pageSize, total, totalPages: Math.ceil(total / pageSize) };
    }

    const normalizedQuery = trimmedSearch.toLowerCase();
    const scoreProduct = (item: {
      sku: string;
      barcode?: string | null;
      name: string;
      serials?: Array<{ serialNumber: string }>;
    }) => {
      const skuLower = item.sku.toLowerCase();
      const barcodeLower = item.barcode?.toLowerCase() ?? '';
      const exactSerial = item.serials?.some((s) => s.serialNumber.toLowerCase() === normalizedQuery);
      if (exactSerial || barcodeLower === normalizedQuery || skuLower === normalizedQuery) return 0;
      if (barcodeLower.startsWith(normalizedQuery) || skuLower.startsWith(normalizedQuery)) return 1;
      if (barcodeLower.includes(normalizedQuery) || skuLower.includes(normalizedQuery)) return 2;
      if (item.name.toLowerCase().startsWith(normalizedQuery)) return 3;
      return 4;
    };

    const items = sanitize([...rawItems].sort((a, b) => scoreProduct(a) - scoreProduct(b)));

    return { items, page: currentPage, limit: pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }

  async createCategory(businessId: string, data: CategoryDto) {
    const slug = data.slug ?? data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    try {
      return await this.prisma.category.create({
        data: {
          businessId,
          name: data.name,
          slug,
          description: data.description,
          parentId: data.parentId,
          ...(data.customCommissionPercent !== undefined ? { customCommissionPercent: data.customCommissionPercent } : {}),
        },
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictException('A category with this name/slug already exists');
      }
      throw err;
    }
  }

  async createProduct(
    businessId: string,
    data: ProductDto,
    createdById?: string,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const cleanName = data.name?.trim();
    if (!cleanName) throw new BadRequestException('Item Name is required');
    if (!data.departmentId?.trim()) throw new BadRequestException('Department is required');
    if (!data.collectionId?.trim()) throw new BadRequestException('Collection is required');
    const numericSalePrice = Number(data.salePrice);
    if (!Number.isFinite(numericSalePrice) || numericSalePrice <= 0) {
      throw new BadRequestException('Retail Price must be a valid number greater than 0');
    }

    const resolvedCompanyId = await this.resolveCompanyId(businessId, scope?.companyId);

    const department = await this.prisma.department.findFirst({
      where: { id: data.departmentId, companyId: resolvedCompanyId, isActive: true },
    });
    if (!department) throw new BadRequestException('Selected Department does not exist');

    const collection = await this.prisma.collection.findFirst({
      where: { id: data.collectionId, companyId: resolvedCompanyId, departmentId: department.id, isActive: true },
    });
    if (!collection) {
      throw new BadRequestException('Selected Collection does not belong to the chosen Department');
    }

    if (data.subcategoryId) {
      const subcategory = await this.prisma.subcategory.findFirst({
        where: { id: data.subcategoryId, companyId: resolvedCompanyId, departmentId: department.id, isActive: true },
      });
      if (!subcategory) throw new BadRequestException('Selected Subcategory does not belong to this Department');
    }

    if (data.categoryId) {
      const category = await this.prisma.category.findFirst({ where: { id: data.categoryId, businessId, isActive: true } });
      if (!category) throw new NotFoundException('Category not found');
    }

    const finalSku = data.sku?.trim() || generateAutoSku(cleanName);
    const finalBarcode = data.barcode?.trim() || generateAutoEan13();
    const numericCostPrice = Math.max(0, Number(data.costPrice ?? 0) || 0);
    const cleanSerials = (data.initialSerials ?? []).map((s) => s.trim()).filter(Boolean);
    const openingStock = cleanSerials.length > 0 ? Math.max(cleanSerials.length, Number(data.initialStock ?? 0)) : Math.max(0, Number(data.initialStock ?? 0));
    const shouldTrackSerials = Boolean(data.requiresSerial || data.trackSerials || cleanSerials.length > 0);

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const product = await transaction.product.create({
          data: {
            businessId,
            companyId: resolvedCompanyId,
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            categoryId: data.categoryId || undefined,
            departmentId: department.id,
            collectionId: collection.id,
            subcategoryId: data.subcategoryId || undefined,
            sku: finalSku,
            name: cleanName,
            description: data.description?.trim() || undefined,
            barcode: finalBarcode,
            costPrice: numericCostPrice,
            salePrice: numericSalePrice,
            stockQuantity: openingStock,
            stockAlertLevel: data.stockAlertLevel ?? 0,
            unit: data.unit ?? 'pcs',
            ...(data.taxRate !== undefined ? { taxRate: data.taxRate } : {}),
            ...(data.customCommissionPercent !== undefined ? { customCommissionPercent: data.customCommissionPercent } : {}),
            ...(data.pctCode ? { pctCode: data.pctCode } : {}),
            ...(shouldTrackSerials ? { trackSerials: true, requiresSerial: true } : {}),
            ...(data.serialLabel ? { serialLabel: data.serialLabel.trim() } : {}),
          },
          include: {
            department: { select: { id: true, name: true, code: true } },
            collection: { select: { id: true, name: true, code: true } },
            subcategory: { select: { id: true, name: true } },
          },
        });
        const invItem = await transaction.inventoryItem.create({
          data: {
            businessId,
            companyId: resolvedCompanyId,
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            productId: product.id,
            onHand: openingStock,
            available: openingStock,
          },
        });
        if (openingStock > 0 && typeof transaction.inventoryMovement?.create === 'function') {
          await transaction.inventoryMovement.create({
            data: {
              inventoryId: invItem.id,
              type: 'INCREASE',
              quantity: openingStock,
              unitCost: numericCostPrice,
              reason: 'Initial opening stock',
              ...(createdById ? { createdById } : {}),
            },
          });
        }
        if (cleanSerials.length > 0 && typeof transaction.productSerial?.create === 'function') {
          for (const serialNumber of cleanSerials) {
            await transaction.productSerial.create({
              data: {
                businessId,
                companyId: resolvedCompanyId,
                ...(scope?.storeId ? { storeId: scope.storeId } : {}),
                productId: product.id,
                serialNumber,
                status: 'IN_STOCK',
              },
            });
          }
        }
        return product;
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictException(`A product with SKU "${finalSku}" or duplicate serial number already exists`);
      }
      throw err;
    }
  }

  async importProductsBatch(
    businessId: string,
    data: BulkImportProductsDto,
    createdById?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException('Only Company Owners and Store Managers can bulk-import products');
    }
    if (!Array.isArray(data.rows) || data.rows.length === 0) {
      throw new BadRequestException('Import sheet contains no rows');
    }
    if (data.rows.length > 1000) {
      throw new BadRequestException('Maximum 1,000 items allowed per Excel upload batch');
    }

    const resolvedCompanyId = await this.resolveCompanyId(businessId, scope?.companyId);
    const duplicateStrategy = data.duplicateStrategy === 'UPDATE' ? 'UPDATE' : 'SKIP';

    return this.prisma.$transaction(async (tx) => {
      const existingDepts = await tx.department.findMany({
        where: { companyId: resolvedCompanyId, isActive: true },
      });
      const existingCols = await tx.collection.findMany({
        where: { companyId: resolvedCompanyId, isActive: true },
      });
      const existingSubs = await tx.subcategory.findMany({
        where: { companyId: resolvedCompanyId, isActive: true },
      });
      const existingProducts = await tx.product.findMany({
        where: { businessId, isActive: true },
        select: { id: true, sku: true, barcode: true, stockQuantity: true, costPrice: true },
      });

      const deptMap = new Map<string, { id: string; name: string }>();
      for (const d of existingDepts) deptMap.set(d.name.trim().toLowerCase(), d);

      const colMap = new Map<string, { id: string; name: string; departmentId: string }>();
      for (const c of existingCols) colMap.set(`${c.departmentId}::${c.name.trim().toLowerCase()}`, c);

      const subMap = new Map<string, { id: string; name: string }>();
      for (const s of existingSubs) subMap.set(`${s.departmentId}::${s.collectionId || ''}::${s.name.trim().toLowerCase()}`, s);

      const skuMap = new Map<string, (typeof existingProducts)[number]>();
      const barcodeMap = new Map<string, (typeof existingProducts)[number]>();
      for (const p of existingProducts) {
        skuMap.set(p.sku.trim().toLowerCase(), p);
        if (p.barcode) barcodeMap.set(p.barcode.trim().toLowerCase(), p);
      }

      let importedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let createdDepartments = 0;
      let createdCollections = 0;
      let createdSubcategories = 0;
      const errors: Array<{ rowNumber: number; message: string }> = [];

      for (let i = 0; i < data.rows.length; i += 1) {
        const row = data.rows[i];
        const rowNumber = i + 2; // Excel row index (row 1 is headers)
        const name = row.name?.trim();
        const deptName = row.department?.trim();
        const colName = row.collection?.trim();
        const subName = row.subcategory?.trim() || '';
        const salePrice = Number(row.salePrice);

        if (!name || !deptName || !colName || !Number.isFinite(salePrice) || salePrice <= 0) {
          errors.push({
            rowNumber,
            message: 'Missing compulsory field(s): Item Name*, Department*, Collection*, and Retail Price* (> 0) are required.',
          });
          skippedCount += 1;
          continue;
        }

        // 1. Resolve or auto-create Department (case-insensitive)
        const deptKey = deptName.toLowerCase();
        let dept = deptMap.get(deptKey);
        if (!dept) {
          const baseCode = toCatalogCode(deptName);
          const uniqueCode = `${baseCode}-${Math.floor(100 + Math.random() * 899)}`;
          const created = await tx.department.create({
            data: {
              companyId: resolvedCompanyId,
              businessId,
              name: deptName,
              code: existingDepts.some((d) => d.code === baseCode) ? uniqueCode : baseCode,
              isActive: true,
            },
          });
          dept = created;
          deptMap.set(deptKey, created);
          createdDepartments += 1;
        }

        // 2. Resolve or auto-create Collection under Department (case-insensitive)
        const colKey = `${dept.id}::${colName.toLowerCase()}`;
        let col = colMap.get(colKey);
        if (!col) {
          const baseCode = toCatalogCode(colName);
          const uniqueCode = `${baseCode}-${Math.floor(100 + Math.random() * 899)}`;
          const created = await tx.collection.create({
            data: {
              companyId: resolvedCompanyId,
              departmentId: dept.id,
              name: colName,
              code: existingCols.some((c) => c.departmentId === dept!.id && c.code === baseCode)
                ? uniqueCode
                : baseCode,
              isActive: true,
            },
          });
          col = created;
          colMap.set(colKey, created);
          createdCollections += 1;
        }

        // 3. Resolve or auto-create optional Subcategory
        let subcategoryId: string | undefined;
        if (subName) {
          const subKey = `${dept.id}::${col.id}::${subName.toLowerCase()}`;
          let sub = subMap.get(subKey);
          if (!sub) {
            const created = await tx.subcategory.create({
              data: {
                companyId: resolvedCompanyId,
                departmentId: dept.id,
                collectionId: col.id,
                name: subName,
                isActive: true,
              },
            });
            sub = created;
            subMap.set(subKey, created);
            createdSubcategories += 1;
          }
          subcategoryId = sub.id;
        }

        const rawSku = row.sku?.trim() || '';
        const rawBarcode = row.barcode?.trim() || rawSku;
        const matchedExisting =
          (rawSku ? skuMap.get(rawSku.toLowerCase()) : undefined) ||
          (rawBarcode ? barcodeMap.get(rawBarcode.toLowerCase()) : undefined);

        const costPrice = Math.max(0, Number(row.costPrice ?? 0) || 0);
        const taxRate = Math.max(0, Number(row.taxRate ?? 0) || 0);
        const openingStock = Math.max(0, Math.floor(Number(row.openingStock ?? 0) || 0));
        const requiresSerial = Boolean(row.requiresSerial);

        if (matchedExisting) {
          if (duplicateStrategy === 'SKIP') {
            skippedCount += 1;
            continue;
          }
          await tx.product.update({
            where: { id: matchedExisting.id },
            data: {
              name,
              departmentId: dept.id,
              collectionId: col.id,
              subcategoryId: subcategoryId ?? null,
              salePrice,
              ...(costPrice > 0 ? { costPrice } : {}),
              taxRate,
              requiresSerial,
              trackSerials: requiresSerial,
              ...(row.description?.trim() ? { description: row.description.trim() } : {}),
              ...(openingStock > 0 ? { stockQuantity: { increment: openingStock } } : {}),
            },
          });
          if (openingStock > 0) {
            const inv = await tx.inventoryItem.findUnique({
              where: { businessId_productId: { businessId, productId: matchedExisting.id } },
            });
            if (inv) {
              await tx.inventoryItem.update({
                where: { id: inv.id },
                data: { onHand: { increment: openingStock }, available: { increment: openingStock } },
              });
              await tx.inventoryMovement.create({
                data: {
                  inventoryId: inv.id,
                  type: 'INCREASE',
                  quantity: openingStock,
                  unitCost: costPrice || matchedExisting.costPrice,
                  reason: 'Excel bulk import stock update',
                  ...(createdById ? { createdById } : {}),
                },
              });
            }
          }
          updatedCount += 1;
          continue;
        }

        // Generate unique SKU & barcode if blank
        let finalSku = rawSku || generateAutoSku(name, i);
        while (skuMap.has(finalSku.toLowerCase())) {
          finalSku = generateAutoSku(name, i + Math.floor(Math.random() * 999));
        }
        const finalBarcode = rawBarcode || generateAutoEan13();

        const createdProduct = await tx.product.create({
          data: {
            businessId,
            companyId: resolvedCompanyId,
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            departmentId: dept.id,
            collectionId: col.id,
            subcategoryId,
            sku: finalSku,
            barcode: finalBarcode,
            name,
            description: row.description?.trim() || undefined,
            costPrice,
            salePrice,
            stockQuantity: openingStock,
            stockAlertLevel: 5,
            unit: row.unit?.trim() || 'pcs',
            taxRate,
            requiresSerial,
            trackSerials: requiresSerial,
            serialLabel: row.serialLabel?.trim() || (requiresSerial ? 'IMEI' : 'Serial Number'),
            isActive: true,
          },
        });

        const invItem = await tx.inventoryItem.create({
          data: {
            businessId,
            companyId: resolvedCompanyId,
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            productId: createdProduct.id,
            onHand: openingStock,
            available: openingStock,
          },
        });
        if (openingStock > 0) {
          await tx.inventoryMovement.create({
            data: {
              inventoryId: invItem.id,
              type: 'INCREASE',
              quantity: openingStock,
              unitCost: costPrice,
              reason: 'Excel bulk import opening stock',
              ...(createdById ? { createdById } : {}),
            },
          });
        }

        const recordSummary = {
          id: createdProduct.id,
          sku: createdProduct.sku,
          barcode: createdProduct.barcode,
          stockQuantity: createdProduct.stockQuantity,
          costPrice: createdProduct.costPrice,
        };
        skuMap.set(finalSku.toLowerCase(), recordSummary);
        if (finalBarcode) barcodeMap.set(finalBarcode.toLowerCase(), recordSummary);
        importedCount += 1;
      }

      return {
        importedCount,
        updatedCount,
        skippedCount,
        createdDepartments,
        createdCollections,
        createdSubcategories,
        errors,
      };
    });
  }

  async getProduct(businessId: string, id: string, storeRole?: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, businessId },
      include: {
        category: true,
        department: { select: { id: true, name: true, code: true } },
        collection: { select: { id: true, name: true, code: true, departmentId: true } },
        subcategory: { select: { id: true, name: true, collectionId: true, departmentId: true } },
        inventoryItems: true,
        variants: { where: { isActive: true }, orderBy: { createdAt: 'asc' } },
        serials: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    if (storeRole === 'SALESPERSON') {
      return {
        ...product,
        costPrice: null,
        variants: product.variants.map((v) => ({ ...v, costPrice: null })),
      };
    }
    return product;
  }

  async updateProduct(businessId: string, id: string, data: Partial<ProductDto>, companyId?: string) {
    const product = await this.prisma.product.findFirst({ where: { id, businessId } });
    if (!product) throw new NotFoundException('Product not found');
    if (data.name !== undefined && !data.name.trim()) {
      throw new BadRequestException('Item Name cannot be empty');
    }
    if (data.salePrice !== undefined && (!Number.isFinite(Number(data.salePrice)) || Number(data.salePrice) <= 0)) {
      throw new BadRequestException('Retail Price must be greater than 0');
    }
    if (data.departmentId || data.collectionId || data.subcategoryId) {
      const resolvedCompanyId = await this.resolveCompanyId(businessId, companyId || product.companyId || undefined);
      const targetDeptId = data.departmentId ?? product.departmentId;
      if (data.departmentId) {
        const dept = await this.prisma.department.findFirst({
          where: { id: data.departmentId, companyId: resolvedCompanyId, isActive: true },
        });
        if (!dept) throw new BadRequestException('Selected Department not found');
      }
      if (data.collectionId) {
        const col = await this.prisma.collection.findFirst({
          where: {
            id: data.collectionId,
            companyId: resolvedCompanyId,
            ...(targetDeptId ? { departmentId: targetDeptId } : {}),
            isActive: true,
          },
        });
        if (!col) throw new BadRequestException('Selected Collection does not belong to the chosen Department');
      }
      if (data.subcategoryId) {
        const sub = await this.prisma.subcategory.findFirst({
          where: { id: data.subcategoryId, companyId: resolvedCompanyId, isActive: true },
        });
        if (!sub) throw new BadRequestException('Selected Subcategory not found');
      }
    }
    if (data.categoryId) {
      const category = await this.prisma.category.findFirst({ where: { id: data.categoryId, businessId, isActive: true } });
      if (!category) throw new NotFoundException('Category not found');
    }
    const { initialStock: _unusedInitialStock, initialSerials: _unusedInitialSerials, ...updatePayload } = data;
    try {
      return await this.prisma.product.update({
        where: { id },
        data: updatePayload,
        include: {
          department: { select: { id: true, name: true, code: true } },
          collection: { select: { id: true, name: true, code: true } },
          subcategory: { select: { id: true, name: true } },
        },
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictException('A product with this SKU already exists');
      }
      throw err;
    }
  }

  async archiveProduct(businessId: string, id: string) {
    const product = await this.prisma.product.findFirst({ where: { id, businessId } });
    if (!product) throw new NotFoundException('Product not found');
    return this.prisma.product.update({ where: { id }, data: { isActive: false } });
  }

  async addVariant(businessId: string, productId: string, data: ProductVariantDto) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, businessId } });
    if (!product) throw new NotFoundException('Product not found');

    try {
      return await this.prisma.productVariant.create({
        data: {
          businessId,
          productId,
          name: data.name,
          size: data.size,
          color: data.color,
          pack: data.pack,
          sku: data.sku,
          barcode: data.barcode,
          costPrice: data.costPrice,
          salePrice: data.salePrice,
          stockQuantity: data.stockQuantity ?? 0,
        },
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictException(`A variant with SKU "${data.sku}" already exists`);
      }
      throw err;
    }
  }

  async removeVariant(businessId: string, productId: string, variantId: string) {
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId, businessId },
    });
    if (!variant) throw new NotFoundException('Variant not found');
    return this.prisma.productVariant.update({
      where: { id: variantId },
      data: { isActive: false },
    });
  }

  async addSerials(businessId: string, productId: string, data: AddProductSerialsDto, createdById?: string) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, businessId } });
    if (!product) throw new NotFoundException('Product not found');

    const rawList = [
      ...(data.serialNumber ? [data.serialNumber] : []),
      ...(data.serialNumbers ?? []),
    ];
    const cleanSerials = Array.from(new Set(rawList.map((s) => s.trim()).filter(Boolean)));
    if (cleanSerials.length === 0) {
      throw new BadRequestException('At least one serial or IMEI number is required');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = [];
        for (const serialNumber of cleanSerials) {
          const item = await tx.productSerial.create({
            data: {
              businessId,
              productId,
              serialNumber,
              status: 'IN_STOCK',
              warrantyMonths: data.warrantyMonths ?? 12,
              notes: data.notes,
            },
          });
          created.push(item);
        }

        await tx.product.update({
          where: { id: productId },
          data: {
            trackSerials: true,
            ...(data.adjustStock !== false ? { stockQuantity: { increment: cleanSerials.length } } : {}),
          },
        });

        if (data.adjustStock !== false) {
          const inv = await tx.inventoryItem.findUnique({
            where: { businessId_productId: { businessId, productId } },
          });
          if (inv) {
            await tx.inventoryItem.update({
              where: { id: inv.id },
              data: {
                onHand: { increment: cleanSerials.length },
                available: { increment: cleanSerials.length },
              },
            });
            await tx.inventoryMovement.create({
              data: {
                inventoryId: inv.id,
                type: 'INCREASE',
                quantity: cleanSerials.length,
                unitCost: product.costPrice,
                reason: `Registered ${cleanSerials.length} IMEI/Serial(s)`,
                ...(createdById ? { createdById } : {}),
              },
            });
          }
        }

        return created;
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictException('One or more serial/IMEI numbers are already registered');
      }
      throw err;
    }
  }

  async removeSerial(businessId: string, productId: string, serialId: string) {
    const serial = await this.prisma.productSerial.findFirst({
      where: { id: serialId, productId, businessId },
    });
    if (!serial) throw new NotFoundException('Serial/IMEI record not found');
    return this.prisma.productSerial.delete({ where: { id: serialId } });
  }

  async updateCategory(businessId: string, id: string, data: Partial<CategoryDto>) {
    const category = await this.prisma.category.findFirst({ where: { id, businessId } });
    if (!category) throw new NotFoundException('Category not found');
    try {
      return await this.prisma.category.update({ where: { id }, data });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictException('A category with this slug already exists');
      }
      throw err;
    }
  }

  async generateUniqueBarcode(businessId: string, format: 'EAN13' | 'CODE128' = 'EAN13', prefix = 'DHX') {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      let candidate: string;
      if (format === 'CODE128') {
        const cleanPrefix = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'DHX';
        const rand = Math.floor(100000 + Math.random() * 900000);
        candidate = `${cleanPrefix}-${rand}`;
      } else {
        let body = '';
        for (let i = 0; i < 9; i += 1) body += Math.floor(Math.random() * 10).toString();
        const twelve = `896${body}`;
        let sum = 0;
        for (let i = 0; i < 12; i += 1) {
          const d = Number(twelve[i]);
          sum += i % 2 === 0 ? d : d * 3;
        }
        const check = (10 - (sum % 10)) % 10;
        candidate = `${twelve}${check}`;
      }

      const existing = await this.prisma.product.findFirst({
        where: { businessId, OR: [{ barcode: candidate }, { sku: candidate }] },
        select: { id: true },
      });
      if (!existing) {
        return { barcode: candidate, format };
      }
    }
    throw new ConflictException('Could not generate a unique barcode; please retry');
  }

  async archiveCategory(businessId: string, id: string) {
    const category = await this.prisma.category.findFirst({ where: { id, businessId } });
    if (!category) throw new NotFoundException('Category not found');
    return this.prisma.category.update({ where: { id }, data: { isActive: false } });
  }

  async getSampleDataSummary(businessId: string, storeId?: string) {
    const where = {
      businessId,
      isActive: true,
      isSampleData: true,
      ...(storeId ? { OR: [{ storeId }, { storeId: null }] } : {}),
    };
    const sampleProducts = await this.prisma.product.findMany({
      where,
      select: { id: true },
    });
    const ids = sampleProducts.map((p) => p.id);
    if (ids.length === 0) {
      return { sampleProductCount: 0, deletableCount: 0, archiveOnlyCount: 0 };
    }
    const [soldLinks, poLinks, grnLinks, transferLinks, rtvLinks] = await Promise.all([
      this.prisma.saleItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
      this.prisma.purchaseOrderItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
      this.prisma.gRNItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
      this.prisma.stockTransferItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
      this.prisma.supplierReturnItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
    ]);
    const referenced = new Set<string>([
      ...soldLinks.map((x) => x.productId).filter((id): id is string => Boolean(id)),
      ...poLinks.map((x) => x.productId),
      ...grnLinks.map((x) => x.productId),
      ...transferLinks.map((x) => x.productId),
      ...rtvLinks.map((x) => x.productId),
    ]);
    const archiveOnlyCount = ids.filter((id) => referenced.has(id)).length;
    return {
      sampleProductCount: ids.length,
      deletableCount: ids.length - archiveOnlyCount,
      archiveOnlyCount,
    };
  }

  async clearSampleData(
    businessId: string,
    scope?: { storeId?: string; storeRole?: string; actorUserId?: string },
  ) {
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException('Only Company Owners and Store Managers can clear demo/sample data');
    }

    const where = {
      businessId,
      isActive: true,
      isSampleData: true,
      ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
    };

    return this.prisma.$transaction(async (tx) => {
      const sampleProducts = await tx.product.findMany({
        where,
        select: { id: true, name: true },
      });
      const ids = sampleProducts.map((p) => p.id);
      if (ids.length === 0) {
        return { cleared: true, deletedCount: 0, archivedCount: 0, message: 'No demo/sample products remain.' };
      }

      const [soldLinks, poLinks, grnLinks, transferLinks, rtvLinks] = await Promise.all([
        tx.saleItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
        tx.purchaseOrderItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
        tx.gRNItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
        tx.stockTransferItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
        tx.supplierReturnItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ['productId'] }),
      ]);

      const referenced = new Set<string>([
        ...soldLinks.map((x) => x.productId).filter((id): id is string => Boolean(id)),
        ...poLinks.map((x) => x.productId),
        ...grnLinks.map((x) => x.productId),
        ...transferLinks.map((x) => x.productId),
        ...rtvLinks.map((x) => x.productId),
      ]);

      const hardDeleteIds = ids.filter((id) => !referenced.has(id));
      const softArchiveIds = ids.filter((id) => referenced.has(id));

      if (hardDeleteIds.length > 0) {
        await tx.productSerial.deleteMany({ where: { businessId, productId: { in: hardDeleteIds } } });
        const invRows = await tx.inventoryItem.findMany({
          where: { businessId, productId: { in: hardDeleteIds } },
          select: { id: true },
        });
        const invIds = invRows.map((i) => i.id);
        if (invIds.length > 0) {
          await tx.inventoryMovement.deleteMany({ where: { inventoryId: { in: invIds } } });
          await tx.inventoryItem.deleteMany({ where: { id: { in: invIds } } });
        }
        await tx.productVariant.deleteMany({ where: { businessId, productId: { in: hardDeleteIds } } });
        await tx.product.deleteMany({ where: { businessId, id: { in: hardDeleteIds } } });
      }

      if (softArchiveIds.length > 0) {
        await tx.product.updateMany({
          where: { businessId, id: { in: softArchiveIds } },
          data: { isActive: false, isSampleData: false },
        });
      }

      return {
        cleared: true,
        deletedCount: hardDeleteIds.length,
        archivedCount: softArchiveIds.length,
        message: `Cleared ${hardDeleteIds.length + softArchiveIds.length} demo/sample product(s) cleanly without affecting store settings, branding, or users.`,
      };
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get('hierarchy')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getHierarchy(@Req() request: { tenant: { id: string }; activeCompanyId?: string }) {
    return this.productsService.getCatalogHierarchy(request.tenant.id, request.activeCompanyId);
  }

  @Get('departments')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getDepartments(@Req() request: { tenant: { id: string }; activeCompanyId?: string }) {
    return this.productsService.listDepartments(request.tenant.id, request.activeCompanyId);
  }

  @Post('departments')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async createDepartment(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Body() body: DepartmentDto,
  ) {
    return this.productsService.createDepartment(request.tenant.id, request.activeCompanyId, body);
  }

  @Patch('departments/:id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async updateDepartment(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Partial<DepartmentDto>,
  ) {
    return this.productsService.updateDepartment(request.tenant.id, request.activeCompanyId, id, body);
  }

  @Delete('departments/:id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async archiveDepartment(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.productsService.archiveDepartment(request.tenant.id, request.activeCompanyId, id);
  }

  @Get('collections')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getCollections(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Query('departmentId') departmentId?: string,
  ) {
    return this.productsService.listCollections(request.tenant.id, request.activeCompanyId, departmentId);
  }

  @Post('collections')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async createCollection(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Body() body: CollectionDto,
  ) {
    return this.productsService.createCollection(request.tenant.id, request.activeCompanyId, body);
  }

  @Patch('collections/:id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async updateCollection(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Partial<CollectionDto>,
  ) {
    return this.productsService.updateCollection(request.tenant.id, request.activeCompanyId, id, body);
  }

  @Delete('collections/:id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async archiveCollection(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.productsService.archiveCollection(request.tenant.id, request.activeCompanyId, id);
  }

  @Get('subcategories')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getSubcategories(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Query('departmentId') departmentId?: string,
    @Query('collectionId') collectionId?: string,
  ) {
    return this.productsService.listSubcategories(request.tenant.id, request.activeCompanyId, departmentId, collectionId);
  }

  @Post('subcategories')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async createSubcategory(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Body() body: SubcategoryDto,
  ) {
    return this.productsService.createSubcategory(request.tenant.id, request.activeCompanyId, body);
  }

  @Delete('subcategories/:id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async archiveSubcategory(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.productsService.archiveSubcategory(request.tenant.id, request.activeCompanyId, id);
  }

  @Post('import-batch')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async importBatch(
    @Req() request: { tenant: { id: string }; user?: { id: string }; activeCompanyId?: string; activeStoreId?: string; storeUser?: { role: string } },
    @Body() body: BulkImportProductsDto,
  ) {
    return this.productsService.importProductsBatch(request.tenant.id, body, request.user?.id, {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
      storeRole: request.storeUser?.role,
    });
  }

  @Get('categories')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getCategories(@Req() request: { tenant: { id: string } }) {
    return this.productsService.listCategories(request.tenant.id);
  }

  @Post('quick-add')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async quickAddProduct(
    @Req() request: { tenant: { id: string }; user?: { id: string }; activeCompanyId?: string; activeStoreId?: string },
    @Body() body: QuickAddProductDto,
  ) {
    return this.productsService.quickAddProduct(request.tenant.id, body, request.user?.id, {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
    });
  }

  @Post('generate-barcode')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async generateBarcode(
    @Req() request: { tenant: { id: string } },
    @Body() body?: { format?: 'EAN13' | 'CODE128'; prefix?: string },
  ) {
    return this.productsService.generateUniqueBarcode(
      request.tenant.id,
      body?.format === 'CODE128' ? 'CODE128' : 'EAN13',
      body?.prefix,
    );
  }

  @Get('sample-data/summary')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getSampleDataSummaryRoute(
    @Req() request: { tenant: { id: string }; activeStoreId?: string },
  ) {
    return this.productsService.getSampleDataSummary(request.tenant.id, request.activeStoreId);
  }

  @Delete('sample-data')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async clearSampleDataRoute(
    @Req() request: { tenant: { id: string }; activeStoreId?: string; storeUser?: { role: string }; user?: { id: string } },
  ) {
    return this.productsService.clearSampleData(request.tenant.id, {
      storeId: request.activeStoreId,
      storeRole: request.storeUser?.role,
      actorUserId: request.user?.id,
    });
  }

  @Get()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getProducts(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string; activeStoreId?: string; storeUser?: { role: string } },
    @Query('search') search?: string,
    @Query('categoryId') categoryId?: string,
    @Query('departmentId') departmentId?: string,
    @Query('collectionId') collectionId?: string,
    @Query('subcategoryId') subcategoryId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.productsService.listProducts(request.tenant.id, search, categoryId, Number(page), Number(limit), {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
      storeRole: request.storeUser?.role,
      departmentId,
      collectionId,
      subcategoryId,
    });
  }

  @Post('categories')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async createCategory(@Req() request: { tenant: { id: string } }, @Body() body: CategoryDto) {
    return this.productsService.createCategory(request.tenant.id, body);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async createProduct(
    @Req() request: { tenant: { id: string }; user?: { id: string }; activeCompanyId?: string; activeStoreId?: string },
    @Body() body: ProductDto,
  ) {
    return this.productsService.createProduct(request.tenant.id, body, request.user?.id, {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
    });
  }

  @Get(':id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getProduct(
    @Req() request: { tenant: { id: string }; storeUser?: { role: string } },
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.productsService.getProduct(request.tenant.id, id, request.storeUser?.role);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async updateProduct(
    @Req() request: { tenant: { id: string }; activeCompanyId?: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Partial<ProductDto>,
  ) {
    return this.productsService.updateProduct(request.tenant.id, id, body, request.activeCompanyId);
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async archiveProduct(@Req() request: { tenant: { id: string } }, @Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.archiveProduct(request.tenant.id, id);
  }

  @Post(':id/variants')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async addVariant(
    @Req() request: { tenant: { id: string } },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProductVariantDto,
  ) {
    return this.productsService.addVariant(request.tenant.id, id, body);
  }

  @Delete(':id/variants/:variantId')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async removeVariant(
    @Req() request: { tenant: { id: string } },
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ) {
    return this.productsService.removeVariant(request.tenant.id, id, variantId);
  }

  @Post(':id/serials')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async addSerials(
    @Req() request: { tenant: { id: string }; user?: { id: string } },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AddProductSerialsDto,
  ) {
    return this.productsService.addSerials(request.tenant.id, id, body, request.user?.id);
  }

  @Delete(':id/serials/:serialId')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async removeSerial(
    @Req() request: { tenant: { id: string } },
    @Param('id', ParseUUIDPipe) id: string,
    @Param('serialId', ParseUUIDPipe) serialId: string,
  ) {
    return this.productsService.removeSerial(request.tenant.id, id, serialId);
  }

  @Patch('categories/:id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async updateCategory(
    @Req() request: { tenant: { id: string } },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Partial<CategoryDto>,
  ) {
    return this.productsService.updateCategory(request.tenant.id, id, body);
  }

  @Delete('categories/:id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async archiveCategory(@Req() request: { tenant: { id: string } }, @Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.archiveCategory(request.tenant.id, id);
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [ProductsController],
  providers: [ProductsService],
})
export class ProductsModule {}
