import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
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
import { IsEmail, IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { RealtimeEventsService } from '../events/realtime-events.module';

export function normalizePkPhone(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const digits = trimmed.replace(/[^\d+]/g, '');
  if (/^\+92\d{10}$/.test(digits)) return `0${digits.slice(3)}`;
  if (/^92\d{10}$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^03\d{9}$/.test(digits)) return digits;
  return trimmed;
}

export class CustomerDto {
  @IsString() name!: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() whatsappNumber?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsIn(['WALK_IN', 'REGULAR', 'KHATA']) customerType?: 'WALK_IN' | 'REGULAR' | 'KHATA';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) creditLimit?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) openingBalance?: number;
  @IsOptional() @IsString() notes?: string;
}

export class LedgerEntryDto {
  @IsString() customerId!: string;
  @IsIn(['invoice', 'payment', 'credit', 'adjustment']) type!: 'invoice' | 'payment' | 'credit' | 'adjustment';
  @IsOptional() @IsString() referenceId?: string;
  @IsOptional() @IsString() referenceNumber?: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) amount!: number;
  @IsOptional() @IsString() paymentMethod?: string;
  @IsOptional() @IsString() notes?: string;
}

export class CollectKhataPaymentDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount!: number;
  @IsIn(['CASH', 'CARD', 'BANK_RAAST', 'EASYPAISA', 'JAZZCASH'])
  paymentMethod!: 'CASH' | 'CARD' | 'BANK_RAAST' | 'EASYPAISA' | 'JAZZCASH';
  @IsOptional() @IsString() referenceNumber?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() shiftId?: string;
}

type ScopedReq = {
  tenant: { id: string };
  user?: { id: string };
  activeCompanyId?: string;
  activeStoreId?: string;
};

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  async getKhataSummary(businessId: string, scope?: { companyId?: string; storeId?: string }) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const customerWhere: Prisma.CustomerWhereInput = {
      businessId,
      isActive: true,
    };

    const [customers, todayCollections] = await Promise.all([
      this.prisma.customer.findMany({
        where: customerWhere,
        select: {
          id: true,
          outstandingBalance: true,
          currentBalance: true,
          creditLimit: true,
          customerType: true,
        },
      }),
      this.prisma.customerLedgerEntry.findMany({
        where: {
          businessId,
          ...(scope?.storeId ? { OR: [{ storeId: scope.storeId }, { storeId: null }] } : {}),
          createdAt: { gte: startOfDay },
          OR: [{ entryType: 'PAYMENT_RECEIVED' }, { type: 'payment' }],
        },
        select: { creditAmount: true, amount: true },
      }),
    ]);

    let totalKhataReceivable = new Prisma.Decimal(0);
    let debtorsCount = 0;
    let overLimitCount = 0;

    for (const c of customers) {
      const bal = new Prisma.Decimal(c.outstandingBalance ?? c.currentBalance ?? 0);
      if (bal.gt(0)) {
        totalKhataReceivable = totalKhataReceivable.add(bal);
        debtorsCount += 1;
      }
      if (c.creditLimit !== null && c.creditLimit !== undefined) {
        const limit = new Prisma.Decimal(c.creditLimit);
        if (limit.gt(0) && bal.gt(limit)) {
          overLimitCount += 1;
        }
      }
    }

    const collectedToday = todayCollections.reduce((sum, entry) => {
      const val = new Prisma.Decimal(
        Number(entry.creditAmount ?? 0) > 0 ? entry.creditAmount : entry.amount,
      );
      return sum.add(val);
    }, new Prisma.Decimal(0));

    return {
      totalKhataReceivable: totalKhataReceivable.toNumber(),
      debtorsCount,
      overLimitCount,
      collectedToday: collectedToday.toNumber(),
      totalCustomers: customers.length,
    };
  }

  async listCustomers(
    businessId: string,
    search?: string,
    page = 1,
    limit = 25,
    scope?: { companyId?: string; storeId?: string; filter?: string },
  ) {
    const currentPage = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 25));
    const trimmed = search?.trim();
    const filter = scope?.filter || 'all';

    const where: Prisma.CustomerWhereInput = {
      businessId,
      isActive: true,
      ...(trimmed
        ? {
            OR: [
              { name: { contains: trimmed, mode: 'insensitive' } },
              { phone: { contains: trimmed, mode: 'insensitive' } },
              { whatsappNumber: { contains: trimmed, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(filter === 'debtors' ? { outstandingBalance: { gt: 0 } } : {}),
    };

    if (filter === 'over_limit') {
      const allActive = await this.prisma.customer.findMany({
        where,
        orderBy: [{ outstandingBalance: 'desc' }, { createdAt: 'desc' }],
      });
      const overLimit = allActive.filter((c) => {
        const bal = Number(c.outstandingBalance ?? c.currentBalance ?? 0);
        const lim = c.creditLimit !== null && c.creditLimit !== undefined ? Number(c.creditLimit) : 0;
        return lim > 0 && bal > lim;
      });
      const sliced = overLimit.slice((currentPage - 1) * pageSize, currentPage * pageSize);
      return {
        items: sliced.map((c) => ({
          ...c,
          currentBalance: Number(c.outstandingBalance ?? c.currentBalance ?? 0),
        })),
        page: currentPage,
        limit: pageSize,
        total: overLimit.length,
        totalPages: Math.max(1, Math.ceil(overLimit.length / pageSize)),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        skip: (currentPage - 1) * pageSize,
        take: pageSize,
        orderBy: [{ outstandingBalance: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      items: items.map((c) => ({
        ...c,
        currentBalance: Number(c.outstandingBalance ?? c.currentBalance ?? 0),
      })),
      page: currentPage,
      limit: pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async createCustomer(
    businessId: string,
    data: CustomerDto,
    scope?: { companyId?: string; storeId?: string; userId?: string },
  ) {
    const cleanPhone = normalizePkPhone(data.phone);
    const cleanWhatsapp = normalizePkPhone(data.whatsappNumber) || cleanPhone;
    if (cleanPhone && typeof this.prisma.customer?.findFirst === 'function') {
      const existingPhone = await this.prisma.customer.findFirst({
        where: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          phone: cleanPhone,
          isActive: true,
        },
      });
      if (existingPhone) {
        throw new ConflictException(`A customer with phone "${cleanPhone}" already exists in your company`);
      }
    }

    const opening = new Prisma.Decimal(data.openingBalance ?? 0);
    const resolvedType =
      data.customerType ||
      (data.creditLimit && Number(data.creditLimit) > 0 ? 'KHATA' : 'REGULAR');

    const created = await this.prisma.customer.create({
      data: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
        name: data.name.trim(),
        phone: cleanPhone || undefined,
        whatsappNumber: cleanWhatsapp || undefined,
        email: data.email?.trim() || undefined,
        address: data.address?.trim() || undefined,
        customerType: resolvedType,
        creditLimit: data.creditLimit !== undefined && data.creditLimit !== null ? Number(data.creditLimit) : null,
        outstandingBalance: opening,
        currentBalance: opening,
        notes: data.notes?.trim() || undefined,
      },
    });

    if (!opening.equals(0) && typeof this.prisma.customerLedgerEntry?.create === 'function') {
      const isDebit = opening.gt(0);
      await this.prisma.customerLedgerEntry.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          customerId: created.id,
          type: isDebit ? 'invoice' : 'payment',
          entryType: 'OPENING_BALANCE',
          referenceNumber: `OPEN-${new Date().getFullYear()}`,
          amount: opening.abs(),
          debitAmount: isDebit ? opening : new Prisma.Decimal(0),
          creditAmount: isDebit ? new Prisma.Decimal(0) : opening.abs(),
          balanceAfter: opening,
          runningBalance: opening,
          ...(scope?.userId ? { recordedByUserId: scope.userId } : {}),
          notes: 'Opening Khata balance',
        },
      });
    }

    return created;
  }

  async getCustomer(businessId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, businessId },
      include: {
        store: { select: { id: true, name: true, city: true } },
        ledgerEntries: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            store: { select: { id: true, name: true, city: true } },
            recordedBy: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return {
      ...customer,
      currentBalance: Number(customer.outstandingBalance ?? customer.currentBalance ?? 0),
    };
  }

  async updateCustomer(businessId: string, customerId: string, data: Partial<CustomerDto>) {
    const customer = await this.prisma.customer.findFirst({ where: { id: customerId, businessId } });
    if (!customer) throw new NotFoundException('Customer not found');
    const cleanPhone = data.phone !== undefined ? normalizePkPhone(data.phone) : undefined;
    const cleanWhatsapp =
      data.whatsappNumber !== undefined ? normalizePkPhone(data.whatsappNumber) : undefined;

    return this.prisma.customer.update({
      where: { id: customerId },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(cleanPhone !== undefined ? { phone: cleanPhone } : {}),
        ...(cleanWhatsapp !== undefined ? { whatsappNumber: cleanWhatsapp } : {}),
        ...(data.email !== undefined ? { email: data.email?.trim() || null } : {}),
        ...(data.address !== undefined ? { address: data.address?.trim() || null } : {}),
        ...(data.customerType !== undefined ? { customerType: data.customerType } : {}),
        ...(data.creditLimit !== undefined ? { creditLimit: data.creditLimit } : {}),
        ...(data.notes !== undefined ? { notes: data.notes?.trim() || null } : {}),
      },
    });
  }

  async archiveCustomer(businessId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({ where: { id: customerId, businessId } });
    if (!customer) throw new NotFoundException('Customer not found');
    return this.prisma.customer.update({ where: { id: customerId }, data: { isActive: false } });
  }

  async listLedgerEntries(
    businessId: string,
    customerId: string,
    page = 1,
    limit = 50,
    range?: 'this_month' | 'last_30_days' | 'all',
  ) {
    const currentPage = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(limit) || 50));

    let fromDate: Date | undefined;
    if (range === 'this_month') {
      const now = new Date();
      fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (range === 'last_30_days') {
      fromDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    }

    const where: Prisma.CustomerLedgerEntryWhereInput = {
      businessId,
      customerId,
      ...(fromDate ? { createdAt: { gte: fromDate } } : {}),
    };

    const [items, total, priorEntry] = await Promise.all([
      this.prisma.customerLedgerEntry.findMany({
        where,
        skip: (currentPage - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          store: { select: { id: true, name: true, city: true } },
          recordedBy: { select: { id: true, name: true } },
        },
      }),
      this.prisma.customerLedgerEntry.count({ where }),
      fromDate
        ? this.prisma.customerLedgerEntry.findFirst({
            where: { businessId, customerId, createdAt: { lt: fromDate } },
            orderBy: { createdAt: 'desc' },
            select: { balanceAfter: true, runningBalance: true },
          })
        : Promise.resolve(null),
    ]);

    const mapped = items.map((entry) => {
      const isCreditLegacy = entry.type === 'payment' || entry.type === 'credit';
      const debit =
        Number(entry.debitAmount ?? 0) > 0
          ? Number(entry.debitAmount)
          : !isCreditLegacy && Number(entry.creditAmount ?? 0) === 0
            ? Number(entry.amount)
            : 0;
      const credit =
        Number(entry.creditAmount ?? 0) > 0
          ? Number(entry.creditAmount)
          : isCreditLegacy && Number(entry.debitAmount ?? 0) === 0
            ? Number(entry.amount)
            : 0;

      return {
        ...entry,
        amount: Number(entry.amount),
        debitAmount: debit,
        creditAmount: credit,
        balanceAfter: Number(entry.balanceAfter),
        runningBalance: Number(entry.balanceAfter ?? entry.runningBalance ?? 0),
      };
    });

    const periodDebits = mapped.reduce((s, e) => s + e.debitAmount, 0);
    const periodCredits = mapped.reduce((s, e) => s + e.creditAmount, 0);
    const openingBalanceForPeriod = priorEntry ? Number(priorEntry.balanceAfter ?? 0) : 0;

    return {
      items: mapped,
      page: currentPage,
      limit: pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      openingBalanceForPeriod,
      periodDebits,
      periodCredits,
    };
  }

  async collectKhataPayment(
    businessId: string,
    customerId: string,
    data: CollectKhataPaymentDto,
    recordedByUserId?: string,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const payAmount = new Prisma.Decimal(data.amount);
    if (payAmount.lte(0)) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }

    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: customerId, businessId, isActive: true },
      });
      if (!customer) {
        throw new NotFoundException('Customer not found');
      }

      const previousBalance = new Prisma.Decimal(customer.outstandingBalance ?? customer.currentBalance ?? 0);
      // Allows overpayment to become negative advance credit cleanly
      const remainingBalance = previousBalance.sub(payAmount).toDecimalPlaces(2);

      // Link active OPEN RegisterShift when payment is CASH so Z-Report expectedCash includes it
      let resolvedShiftId = data.shiftId || null;
      if (data.paymentMethod === 'CASH' && !resolvedShiftId && typeof tx.registerShift?.findFirst === 'function') {
        const openShift = await tx.registerShift.findFirst({
          where: {
            businessId,
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            status: 'OPEN',
          },
          orderBy: { openedAt: 'desc' },
          select: { id: true },
        });
        resolvedShiftId = openShift?.id ?? null;
      }

      const year = new Date().getFullYear();
      const existingPayCount =
        typeof tx.customerLedgerEntry?.count === 'function'
          ? await tx.customerLedgerEntry.count({
              where: { businessId, entryType: 'PAYMENT_RECEIVED' },
            })
          : 0;
      const voucherNumber =
        data.referenceNumber?.trim() ||
        `PAY-${year}-${String(existingPayCount + 1).padStart(4, '0')}-${randomUUID().slice(0, 3).toUpperCase()}`;

      const paidAt = new Date();

      await tx.customer.update({
        where: { id: customer.id },
        data: {
          outstandingBalance: remainingBalance,
          currentBalance: remainingBalance,
          lastPaymentDate: paidAt,
        },
      });

      const entry = await tx.customerLedgerEntry.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          ...(resolvedShiftId ? { shiftId: resolvedShiftId } : {}),
          customerId: customer.id,
          type: 'payment',
          entryType: 'PAYMENT_RECEIVED',
          referenceNumber: voucherNumber,
          amount: payAmount,
          debitAmount: new Prisma.Decimal(0),
          creditAmount: payAmount,
          balanceAfter: remainingBalance,
          runningBalance: remainingBalance,
          paymentMethod: data.paymentMethod,
          ...(recordedByUserId ? { recordedByUserId } : {}),
          notes:
            data.notes?.trim() ||
            `Khata payment received via ${data.paymentMethod.replace('_', ' ')}${data.referenceNumber ? ` (Ref: ${data.referenceNumber})` : ''}`,
        },
      });

      const result = {
        voucherNumber,
        entry,
        customer: {
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          whatsappNumber: customer.whatsappNumber || customer.phone,
          creditLimit: customer.creditLimit !== null ? Number(customer.creditLimit) : null,
        },
        previousBalance: previousBalance.toNumber(),
        amountPaid: payAmount.toNumber(),
        remainingBalance: remainingBalance.toNumber(),
        paymentMethod: data.paymentMethod,
        shiftLinked: Boolean(resolvedShiftId),
        shiftId: resolvedShiftId,
        paidAt: paidAt.toISOString(),
      };

      this.realtimeEvents?.emit({
        type: 'KHATA_PAYMENT_RECORDED',
        businessId,
        companyId: scope?.companyId,
        storeId: scope?.storeId,
        scopes: ['customers', 'dashboard', 'reports', 'shift'],
      });

      return result;
    });
  }

  async createLedgerEntry(businessId: string, data: LedgerEntryDto) {
    return this.prisma.$transaction(async (transaction) => {
      const customerLookup =
        typeof transaction.customer?.findFirst === 'function'
          ? transaction.customer
          : this.prisma.customer;

      const customer = await customerLookup.findFirst({
        where: { id: data.customerId, businessId },
      });

      if (!customer) {
        throw new NotFoundException('Customer not found');
      }

      const priorBalance = new Prisma.Decimal(customer.outstandingBalance);
      const amount = new Prisma.Decimal(data.amount);
      const balanceAfter =
        data.type === 'payment'
          ? Prisma.Decimal.max(priorBalance.sub(amount), new Prisma.Decimal(0))
          : priorBalance.add(amount);

      await transaction.customer.update({
        where: { id: customer.id },
        data: { outstandingBalance: balanceAfter },
      });

      const isPayment = data.type === 'payment';
      return transaction.customerLedgerEntry.create({
        data: {
          businessId,
          customerId: data.customerId,
          type: data.type,
          entryType: isPayment
            ? 'PAYMENT_RECEIVED'
            : data.type === 'invoice'
              ? 'CREDIT_SALE'
              : 'MANUAL_ADJUSTMENT',
          referenceId: data.referenceId,
          ...(data.referenceNumber ? { referenceNumber: data.referenceNumber } : {}),
          amount,
          debitAmount: isPayment ? new Prisma.Decimal(0) : amount,
          creditAmount: isPayment ? amount : new Prisma.Decimal(0),
          balanceAfter,
          runningBalance: balanceAfter,
          ...(data.paymentMethod ? { paymentMethod: data.paymentMethod } : {}),
          notes: data.notes,
        },
      });
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get('summary')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getSummary(@Req() request: ScopedReq) {
    return this.customersService.getKhataSummary(request.tenant.id, {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
    });
  }

  @Get()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getCustomers(
    @Req() request: ScopedReq,
    @Query('search') search?: string,
    @Query('filter') filter?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.customersService.listCustomers(request.tenant.id, search, Number(page), Number(limit), {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
      filter,
    });
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async createCustomer(@Req() request: ScopedReq, @Body() body: CustomerDto) {
    return this.customersService.createCustomer(request.tenant.id, body, {
      companyId: request.activeCompanyId,
      storeId: request.activeStoreId,
      userId: request.user?.id,
    });
  }

  @Post('ledger')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async createLedgerEntry(@Req() request: ScopedReq, @Body() body: LedgerEntryDto) {
    return this.customersService.createLedgerEntry(request.tenant.id, body);
  }

  @Get(':id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getCustomer(@Req() request: ScopedReq, @Param('id', ParseUUIDPipe) customerId: string) {
    return this.customersService.getCustomer(request.tenant.id, customerId);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async updateCustomer(
    @Req() request: ScopedReq,
    @Param('id', ParseUUIDPipe) customerId: string,
    @Body() body: Partial<CustomerDto>,
  ) {
    return this.customersService.updateCustomer(request.tenant.id, customerId, body);
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  async archiveCustomer(@Req() request: ScopedReq, @Param('id', ParseUUIDPipe) customerId: string) {
    return this.customersService.archiveCustomer(request.tenant.id, customerId);
  }

  @Get(':id/ledger')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async getLedger(
    @Param('id', ParseUUIDPipe) customerId: string,
    @Req() request: ScopedReq,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('range') range?: 'this_month' | 'last_30_days' | 'all',
  ) {
    return this.customersService.listLedgerEntries(
      request.tenant.id,
      customerId,
      Number(page),
      Number(limit),
      range,
    );
  }

  @Post(':id/collect-payment')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  async collectPayment(
    @Param('id', ParseUUIDPipe) customerId: string,
    @Req() request: ScopedReq,
    @Body() body: CollectKhataPaymentDto,
  ) {
    return this.customersService.collectKhataPayment(
      request.tenant.id,
      customerId,
      body,
      request.user?.id,
      { companyId: request.activeCompanyId, storeId: request.activeStoreId },
    );
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [CustomersController],
  providers: [CustomersService],
})
export class CustomersModule {}
