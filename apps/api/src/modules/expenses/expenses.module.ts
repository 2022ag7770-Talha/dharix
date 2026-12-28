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
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsBoolean, IsDateString, IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { RealtimeEventsService } from '../events/realtime-events.module';

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Store Rent',
  'Electricity & Utilities (WAPDA/IESCO)',
  'Internet & Phone',
  'Staff Salaries & Wages',
  'Packaging & Thermal Rolls',
  'Freight & Delivery',
  'Maintenance & Repairs',
  'Marketing & Ads',
  'Miscellaneous',
] as const;

export const EXPENSE_PAYMENT_METHODS = [
  'CASH_DRAWER',
  'CASH_PETTY',
  'BANK_RAAST',
  'CARD',
  'EASYPAISA',
  'JAZZCASH',
] as const;

export class CreateExpenseCategoryDto {
  @IsString() name!: string;
}

export class ExpenseDto {
  @IsOptional() @IsString() categoryId?: string;
  @IsString() category!: string;
  @IsOptional() @IsString() title?: string;
  @IsString() description!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount!: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) taxAmount?: number;
  @IsOptional()
  @IsIn(EXPENSE_PAYMENT_METHODS)
  paymentMethod?: (typeof EXPENSE_PAYMENT_METHODS)[number];
  @IsOptional() @IsString() vendorName?: string;
  @IsOptional() @IsString() referenceNumber?: string;
  @IsDateString() expenseDate!: string;
  @IsOptional() @IsBoolean() isRecurringMonthly?: boolean;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsString() shiftId?: string;
  @IsOptional() @IsString() notes?: string;
}

type ScopedReq = {
  tenant: { id: string };
  user?: { id: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  storeUser?: { role?: string; storeId?: string | null } | null;
};

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  private assertManagerOrOwner(storeRole?: string) {
    if (storeRole === 'SALESPERSON') {
      throw new ForbiddenException('Access denied: Operating expenses are restricted to Company Owners and Store Managers');
    }
  }

  private resolveEffectiveStoreId(
    requestedStoreId: string | undefined,
    scope?: { storeId?: string; storeRole?: string },
  ): string | undefined {
    // STORE_MANAGER is locked to their assigned storeId
    if (scope?.storeRole === 'STORE_MANAGER') {
      return scope.storeId || undefined;
    }
    if (requestedStoreId === 'ALL') {
      return undefined;
    }
    return requestedStoreId || scope?.storeId || undefined;
  }

  async ensureDefaultCategories(businessId: string, companyId?: string) {
    if (typeof this.prisma.expenseCategory?.findMany !== 'function') return [];
    const existing = await this.prisma.expenseCategory.findMany({
      where: { businessId, isActive: true },
      orderBy: { name: 'asc' },
    });
    if (existing.length > 0) return existing;

    await this.prisma.expenseCategory.createMany({
      data: DEFAULT_EXPENSE_CATEGORIES.map((name) => ({
        businessId,
        ...(companyId ? { companyId } : {}),
        name,
        isSystem: true,
        isActive: true,
      })),
      skipDuplicates: true,
    });

    return this.prisma.expenseCategory.findMany({
      where: { businessId, isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(
    businessId: string,
    name: string,
    scope?: { companyId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    const trimmed = name.trim();
    if (!trimmed) throw new BadRequestException('Category name is required');
    return this.prisma.expenseCategory.upsert({
      where: { businessId_name: { businessId, name: trimmed } },
      update: { isActive: true },
      create: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        name: trimmed,
        isSystem: false,
        isActive: true,
      },
    });
  }

  private buildExpenseWhere(
    businessId: string,
    params: {
      from?: string;
      to?: string;
      categoryId?: string;
      category?: string;
      paymentMethod?: string;
      search?: string;
      storeId?: string;
    },
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ): Prisma.ExpenseWhereInput {
    const effectiveStoreId = this.resolveEffectiveStoreId(params.storeId, scope);
    const trimmedSearch = params.search?.trim();

    let toDate: Date | undefined;
    if (params.to) {
      toDate = new Date(params.to);
      // Include entire end day when YYYY-MM-DD date string is passed
      if (/^\d{4}-\d{2}-\d{2}$/.test(params.to)) {
        toDate.setHours(23, 59, 59, 999);
      }
    }

    return {
      businessId,
      isActive: true,
      ...(effectiveStoreId ? { storeId: effectiveStoreId } : {}),
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params.category ? { category: params.category } : {}),
      ...(params.paymentMethod ? { paymentMethod: params.paymentMethod } : {}),
      ...(trimmedSearch
        ? {
            OR: [
              { title: { contains: trimmedSearch, mode: 'insensitive' } },
              { description: { contains: trimmedSearch, mode: 'insensitive' } },
              { category: { contains: trimmedSearch, mode: 'insensitive' } },
              { vendorName: { contains: trimmedSearch, mode: 'insensitive' } },
              { referenceNumber: { contains: trimmedSearch, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(params.from || toDate
        ? {
            expenseDate: {
              ...(params.from ? { gte: new Date(params.from) } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };
  }

  async list(
    businessId: string,
    from?: string,
    to?: string,
    scope?: {
      companyId?: string;
      storeId?: string;
      storeRole?: string;
      requestedStoreId?: string;
      categoryId?: string;
      paymentMethod?: string;
      search?: string;
    },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    const where = this.buildExpenseWhere(
      businessId,
      {
        from,
        to,
        storeId: scope?.requestedStoreId,
        categoryId: scope?.categoryId,
        paymentMethod: scope?.paymentMethod,
        search: scope?.search,
      },
      scope,
    );

    const rows = await this.prisma.expense.findMany({
      where,
      include: {
        store: { select: { id: true, name: true, city: true } },
        expenseCategory: { select: { id: true, name: true } },
        recordedBy: { select: { id: true, name: true } },
      },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
    });

    return rows.map((row) => ({
      ...row,
      title: row.title || row.description,
      amount: Number(row.amount),
      taxAmount: Number(row.taxAmount ?? 0),
    }));
  }

  async summary(
    businessId: string,
    from?: string,
    to?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string; requestedStoreId?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    const where = this.buildExpenseWhere(
      businessId,
      { from, to, storeId: scope?.requestedStoreId },
      scope,
    );

    const rows = await this.prisma.expense.findMany({
      where,
      select: {
        amount: true,
        taxAmount: true,
        paymentMethod: true,
        category: true,
      },
    });

    let totalExpenses = new Prisma.Decimal(0);
    let paidFromRegisterCash = new Prisma.Decimal(0);
    let paidViaBankDigital = new Prisma.Decimal(0);
    let totalInputGst = new Prisma.Decimal(0);
    const categoryTotals = new Map<string, Prisma.Decimal>();

    for (const row of rows) {
      const amt = new Prisma.Decimal(row.amount ?? 0);
      totalExpenses = totalExpenses.add(amt);
      totalInputGst = totalInputGst.add(new Prisma.Decimal(row.taxAmount ?? 0));

      const pm = (row.paymentMethod || 'CASH_PETTY').toUpperCase();
      if (pm === 'CASH_DRAWER') {
        paidFromRegisterCash = paidFromRegisterCash.add(amt);
      } else if (pm === 'BANK_RAAST' || pm === 'CARD' || pm === 'EASYPAISA' || pm === 'JAZZCASH') {
        paidViaBankDigital = paidViaBankDigital.add(amt);
      }

      const prev = categoryTotals.get(row.category) ?? new Prisma.Decimal(0);
      categoryTotals.set(row.category, prev.add(amt));
    }

    let highestCategory: { name: string; amount: number } | null = null;
    for (const [name, amount] of categoryTotals.entries()) {
      if (!highestCategory || amount.gt(highestCategory.amount)) {
        highestCategory = { name, amount: amount.toNumber() };
      }
    }

    return {
      totalExpenses: totalExpenses.toNumber(),
      paidFromRegisterCash: paidFromRegisterCash.toNumber(),
      paidViaBankDigital: paidViaBankDigital.toNumber(),
      totalInputGst: totalInputGst.toNumber(),
      highestCategory,
      count: rows.length,
    };
  }

  async create(
    businessId: string,
    data: ExpenseDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string; userId?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    const targetStoreId = this.resolveEffectiveStoreId(data.storeId, scope);
    const paymentMethod = data.paymentMethod || 'CASH_PETTY';

    let resolvedCategoryName = data.category?.trim() || 'Miscellaneous';
    let resolvedCategoryId = data.categoryId;

    if (resolvedCategoryId && typeof this.prisma.expenseCategory?.findFirst === 'function') {
      const cat = await this.prisma.expenseCategory.findFirst({
        where: { id: resolvedCategoryId, businessId, isActive: true },
      });
      if (cat) resolvedCategoryName = cat.name;
    } else if (typeof this.prisma.expenseCategory?.findFirst === 'function') {
      const cat = await this.prisma.expenseCategory.findFirst({
        where: { businessId, name: resolvedCategoryName, isActive: true },
      });
      if (cat) resolvedCategoryId = cat.id;
    }

    // Auto-link active OPEN RegisterShift when paid from POS Cash Drawer
    let resolvedShiftId = data.shiftId || null;
    if (
      paymentMethod === 'CASH_DRAWER' &&
      !resolvedShiftId &&
      typeof this.prisma.registerShift?.findFirst === 'function'
    ) {
      const openShift = await this.prisma.registerShift.findFirst({
        where: {
          businessId,
          ...(targetStoreId ? { storeId: targetStoreId } : {}),
          status: 'OPEN',
        },
        orderBy: { openedAt: 'desc' },
        select: { id: true },
      });
      resolvedShiftId = openShift?.id ?? null;
    }

    const cleanTitle = (data.title || data.description || resolvedCategoryName).trim();

    const created = await this.prisma.expense.create({
      data: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        ...(targetStoreId ? { storeId: targetStoreId } : {}),
        ...(resolvedShiftId ? { shiftId: resolvedShiftId } : {}),
        ...(resolvedCategoryId ? { categoryId: resolvedCategoryId } : {}),
        category: resolvedCategoryName,
        title: cleanTitle,
        description: data.description?.trim() || cleanTitle,
        amount: data.amount,
        taxAmount: data.taxAmount ?? 0,
        paymentMethod,
        vendorName: data.vendorName?.trim() || undefined,
        referenceNumber: data.referenceNumber?.trim() || undefined,
        expenseDate: new Date(data.expenseDate),
        isRecurringMonthly: Boolean(data.isRecurringMonthly),
        ...(scope?.userId ? { recordedByUserId: scope.userId } : {}),
        notes: data.notes?.trim() || undefined,
      },
      include: {
        store: { select: { id: true, name: true, city: true } },
        expenseCategory: { select: { id: true, name: true } },
      },
    });

    this.realtimeEvents?.emit({
      type: 'EXPENSE_RECORDED',
      businessId,
      companyId: scope?.companyId,
      storeId: targetStoreId ?? scope?.storeId,
      scopes: ['expenses', 'dashboard', 'reports', 'shift'],
    });

    return created;
  }

  async update(
    businessId: string,
    id: string,
    data: Partial<ExpenseDto>,
    scope?: { storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);
    const expense = await this.prisma.expense.findFirst({ where: { id, businessId, isActive: true } });
    if (!expense) throw new NotFoundException('Expense not found');
    return this.prisma.expense.update({
      where: { id },
      data: {
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.amount !== undefined ? { amount: data.amount } : {}),
        ...(data.taxAmount !== undefined ? { taxAmount: data.taxAmount } : {}),
        ...(data.paymentMethod !== undefined ? { paymentMethod: data.paymentMethod } : {}),
        ...(data.vendorName !== undefined ? { vendorName: data.vendorName } : {}),
        ...(data.referenceNumber !== undefined ? { referenceNumber: data.referenceNumber } : {}),
        ...(data.isRecurringMonthly !== undefined ? { isRecurringMonthly: data.isRecurringMonthly } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.expenseDate ? { expenseDate: new Date(data.expenseDate) } : {}),
      },
    });
  }

  async archive(businessId: string, id: string, scope?: { storeRole?: string }) {
    this.assertManagerOrOwner(scope?.storeRole);
    const expense = await this.prisma.expense.findFirst({ where: { id, businessId } });
    if (!expense) throw new NotFoundException('Expense not found');
    return this.prisma.expense.update({ where: { id }, data: { isActive: false } });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly service: ExpensesService) {}

  @Get('categories')
  categories(@Req() req: ScopedReq) {
    return this.service.ensureDefaultCategories(req.tenant.id, req.activeCompanyId);
  }

  @Post('categories')
  createCategory(@Req() req: ScopedReq, @Body() body: CreateExpenseCategoryDto) {
    return this.service.createCategory(req.tenant.id, body.name, {
      companyId: req.activeCompanyId,
      storeRole: req.storeUser?.role,
    });
  }

  @Get('summary')
  summary(
    @Req() req: ScopedReq,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('storeId') storeId?: string,
  ) {
    return this.service.summary(req.tenant.id, from, to, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      requestedStoreId: storeId,
    });
  }

  @Get()
  list(
    @Req() req: ScopedReq,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('storeId') storeId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('paymentMethod') paymentMethod?: string,
    @Query('search') search?: string,
  ) {
    return this.service.list(req.tenant.id, from, to, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      requestedStoreId: storeId,
      categoryId,
      paymentMethod,
      search,
    });
  }

  @Post()
  create(@Req() req: ScopedReq, @Body() body: ExpenseDto) {
    return this.service.create(req.tenant.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
      userId: req.user?.id,
    });
  }

  @Patch(':id')
  update(
    @Req() req: ScopedReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Partial<ExpenseDto>,
  ) {
    return this.service.update(req.tenant.id, id, body, { storeRole: req.storeUser?.role });
  }

  @Delete(':id')
  archive(@Req() req: ScopedReq, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.archive(req.tenant.id, id, { storeRole: req.storeUser?.role });
  }
}

@Module({ imports: [DatabaseModule], controllers: [ExpensesController], providers: [ExpensesService] })
export class ExpensesModule {}
