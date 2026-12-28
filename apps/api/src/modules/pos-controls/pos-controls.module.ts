import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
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
import { IsBoolean, IsNumber, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { hashManagerPin, verifyManagerPin } from '../../common/utils/pin-hash';
import { calculateShiftExpectedCash } from '../../common/utils/shift-cash';
import { DatabaseModule } from '../../database/database.module';
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';

export class UpdatePosSecuritySettingsDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  maxSalespersonDiscountPercent?: number;

  @IsOptional()
  @IsBoolean()
  requireManagerPinForReturns?: boolean;

  @IsOptional()
  @IsBoolean()
  blindShiftClose?: boolean;
}

export class SetManagerPinDto {
  @IsString()
  @Matches(/^\d{4}$/, { message: 'Manager override PIN must be exactly 4 numeric digits' })
  pin!: string;
}

export class VerifyManagerPinDto {
  @IsString()
  @Matches(/^\d{4}$/, { message: 'PIN must be exactly 4 numeric digits' })
  pin!: string;

  @IsString()
  action!: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  metadata?: Record<string, unknown>;
}

export class OpenRegisterShiftDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  openingFloat!: number;

  @IsOptional()
  @IsString()
  registerNumber?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CloseRegisterShiftDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  countedCash!: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

type ScopedRequest = {
  tenant: { id: string };
  user: { id: string; name?: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  storeUser?: { id?: string; role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON' } | null;
};

@Injectable()
export class PosControlsService {
  constructor(private readonly prisma: AppPrismaService) {}

  private assertManagerOrOwner(storeRole?: string) {
    if (storeRole === 'SALESPERSON') {
      throw new ForbiddenException('Only Company Owners and Store Managers can configure security settings or manager PINs');
    }
  }

  async getSecuritySettings(
    businessId: string,
    userId: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: {
        id: true,
        maxSalespersonDiscountPercent: true,
        requireManagerPinForReturns: true,
        blindShiftClose: true,
      },
    });

    const storeUser = scope?.companyId
      ? await this.prisma.storeUser.findFirst({
          where: { userId, companyId: scope.companyId, isActive: true },
          select: { id: true, role: true, pinCode: true },
        })
      : null;

    const managersWithPinCount = scope?.companyId
      ? await this.prisma.storeUser.count({
          where: {
            companyId: scope.companyId,
            isActive: true,
            role: { in: ['COMPANY_OWNER', 'STORE_MANAGER'] },
            pinCode: { not: null },
          },
        })
      : 0;

    return {
      maxSalespersonDiscountPercent: Number(business?.maxSalespersonDiscountPercent ?? 5),
      requireManagerPinForReturns: business?.requireManagerPinForReturns ?? true,
      blindShiftClose: business?.blindShiftClose ?? false,
      hasPersonalPin: Boolean(storeUser?.pinCode),
      managersWithPinCount,
    };
  }

  async updateSecuritySettings(
    businessId: string,
    data: UpdatePosSecuritySettingsDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);

    const updated = await this.prisma.business.update({
      where: { id: businessId },
      data: {
        ...(data.maxSalespersonDiscountPercent !== undefined
          ? { maxSalespersonDiscountPercent: new Prisma.Decimal(data.maxSalespersonDiscountPercent) }
          : {}),
        ...(data.requireManagerPinForReturns !== undefined
          ? { requireManagerPinForReturns: data.requireManagerPinForReturns }
          : {}),
        ...(data.blindShiftClose !== undefined ? { blindShiftClose: data.blindShiftClose } : {}),
      },
      select: {
        id: true,
        maxSalespersonDiscountPercent: true,
        requireManagerPinForReturns: true,
        blindShiftClose: true,
      },
    });

    return {
      maxSalespersonDiscountPercent: Number(updated.maxSalespersonDiscountPercent),
      requireManagerPinForReturns: updated.requireManagerPinForReturns,
      blindShiftClose: updated.blindShiftClose,
    };
  }

  async setPersonalManagerPin(
    businessId: string,
    userId: string,
    pin: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole);

    if (!/^\d{4}$/.test(pin.trim())) {
      throw new BadRequestException('Manager override PIN must be exactly 4 numeric digits');
    }

    let companyId = scope?.companyId;
    if (!companyId) {
      const company = await this.prisma.company.findUnique({ where: { businessId }, select: { id: true } });
      companyId = company?.id;
    }

    if (!companyId) {
      throw new NotFoundException('Company profile not found for this store');
    }

    const storeUser = await this.prisma.storeUser.findFirst({
      where: { userId, companyId, isActive: true },
    });

    if (!storeUser) {
      throw new NotFoundException('Store user profile not found');
    }

    if (storeUser.role === 'SALESPERSON') {
      throw new ForbiddenException('Salesperson accounts cannot hold a manager override PIN');
    }

    await this.prisma.storeUser.update({
      where: { id: storeUser.id },
      data: { pinCode: hashManagerPin(pin.trim()) },
    });

    return { success: true, hasPersonalPin: true };
  }

  private readonly pinAttemptTracker = new Map<string, { failures: number; lockedUntil: number }>();

  async verifyPinForCompanyStore(
    businessId: string,
    pin: string,
    actorUserId: string,
    action: string,
    reason?: string,
    metadata?: Record<string, unknown>,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const pinLockKey = `${businessId}:${actorUserId}`;
    const existingPinState = this.pinAttemptTracker.get(pinLockKey);
    if (existingPinState && existingPinState.lockedUntil > Date.now()) {
      const minsLeft = Math.max(1, Math.ceil((existingPinState.lockedUntil - Date.now()) / 60_000));
      throw new HttpException(
        {
          code: 'PIN_LOCKED',
          message: `Manager PIN verification temporarily locked after 5 failed attempts. Try again in ${minsLeft} minute(s).`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    let companyId = scope?.companyId;
    if (!companyId && typeof this.prisma.company?.findUnique === 'function') {
      const company = await this.prisma.company.findUnique({ where: { businessId }, select: { id: true } });
      companyId = company?.id;
    }

    if (!companyId) {
      throw new ForbiddenException('No active company found to validate manager PIN');
    }

    const candidates = await this.prisma.storeUser.findMany({
      where: {
        companyId,
        isActive: true,
        role: { in: ['COMPANY_OWNER', 'STORE_MANAGER'] },
        pinCode: { not: null },
        ...(scope?.storeId
          ? {
              OR: [
                { role: 'COMPANY_OWNER' },
                { storeId: scope.storeId },
                { storeId: null },
              ],
            }
          : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true, isActive: true } },
      },
    });

    const matched = candidates.find(
      (candidate) => candidate.user?.isActive !== false && verifyManagerPin(pin, candidate.pinCode),
    );

    if (!matched) {
      const nextFails = (existingPinState?.failures ?? 0) + 1;
      const lockedUntil = nextFails >= 5 ? Date.now() + 5 * 60 * 1000 : 0;
      this.pinAttemptTracker.set(pinLockKey, { failures: nextFails, lockedUntil });
      if (lockedUntil > 0) {
        throw new HttpException(
          {
            code: 'PIN_LOCKED',
            message: 'Too many invalid Manager PIN attempts (5/5). Locked for 5 minutes.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new ForbiddenException(`Invalid 4-digit Manager PIN (${5 - nextFails} attempt(s) left)`);
    }

    this.pinAttemptTracker.delete(pinLockKey);

    if (typeof this.prisma.auditLog?.create === 'function') {
      await this.prisma.auditLog.create({
        data: {
          businessId,
          companyId,
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          actorUserId,
          approvedByUserId: matched.userId,
          action: action || 'POS_MANAGER_PIN_OVERRIDE',
          entityType: 'pos_override',
          reason: reason?.trim() || 'Manager PIN verified at POS',
          ...(metadata ? { metadata: metadata as Prisma.InputJsonValue } : {}),
        },
      });
    }

    return {
      approved: true,
      approvedByUserId: matched.userId,
      approvedByName: matched.user?.name ?? 'Store Manager',
      approvedByRole: matched.role,
      approvedAt: new Date().toISOString(),
    };
  }

  async listAuditLogs(
    businessId: string,
    scope?: { storeId?: string | null; storeRole?: string },
    filters?: { action?: string; search?: string; limit?: number },
  ) {
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted. Audit logs are restricted to Company Owners and Store Managers.',
      });
    }
    const take = Math.min(200, Math.max(10, Number(filters?.limit || 80)));
    const q = filters?.search?.trim();
    const where: Prisma.AuditLogWhereInput = {
      businessId,
      ...(scope?.storeRole === 'STORE_MANAGER' && scope.storeId ? { storeId: scope.storeId } : {}),
      ...(filters?.action && filters.action !== 'ALL' ? { action: filters.action } : {}),
      ...(q
        ? {
            OR: [
              { action: { contains: q, mode: 'insensitive' } },
              { reason: { contains: q, mode: 'insensitive' } },
              { entityType: { contains: q, mode: 'insensitive' } },
              { ipAddress: { contains: q, mode: 'insensitive' } },
              { actor: { name: { contains: q, mode: 'insensitive' } } },
              { actor: { email: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const logs = await this.prisma.auditLog.findMany({
      where,
      include: {
        actor: {
          select: {
            id: true,
            name: true,
            email: true,
            storeUsers: { select: { storeStaffCode: true }, take: 1 },
          },
        },
        approvedBy: { select: { id: true, name: true } },
        store: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    return logs.map((l) => ({
      id: l.id,
      action: l.action,
      actorUserId: l.actorUserId,
      actorName: l.actor?.name ?? 'System',
      actorEmail: l.actor?.email ?? null,
      actorStaffCode: l.actor?.storeUsers?.[0]?.storeStaffCode ?? null,
      actorRole: l.actorRole ?? null,
      approvedByName: l.approvedBy?.name ?? null,
      storeName: l.store?.name ?? 'All Branches',
      entityType: l.entityType,
      entityId: l.entityId,
      reason: l.reason,
      ipAddress: l.ipAddress ?? null,
      userAgent: l.userAgent ?? null,
      metadata: l.metadata,
      createdAt: l.createdAt,
    }));
  }
}

@Injectable()
export class RegisterShiftsService {
  constructor(
    private readonly prisma: AppPrismaService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  private async computeShiftFinancials(
    businessId: string,
    openedAt: Date,
    closedAt?: Date | null,
    scope?: { companyId?: string; storeId?: string },
    shiftId?: string,
  ) {
    const metrics = await calculateShiftExpectedCash(this.prisma, {
      businessId,
      companyId: scope?.companyId,
      storeId: scope?.storeId,
      shiftId,
      openingFloat: 0,
      from: openedAt,
      to: closedAt,
    });

    return {
      cashSalesTotal: new Prisma.Decimal(metrics.totalCashInflows),
      cashRefundsTotal: new Prisma.Decimal(metrics.totalCashOutflows),
      cashKhataCollectionsTotal: metrics.cashKhataCollections,
      cashGiftCardSalesTotal: metrics.cashGiftCardSales,
      cashDrawerExpensesTotal: metrics.cashDrawerExpenses,
      grossSales: metrics.grossSales,
      netSales: metrics.netSales,
      totalDiscounts: metrics.totalDiscounts,
      totalGst: metrics.totalGst,
      completedCount: metrics.completedCount,
      refundCount: metrics.refundCount,
      paymentBreakdown: metrics.paymentBreakdown,
    };
  }

  async getCurrentShift(
    businessId: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    const [openShift, lastClosedShift, business] = await Promise.all([
      this.prisma.registerShift.findFirst({
        where: {
          businessId,
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          status: 'OPEN',
        },
        include: {
          openedBy: { select: { id: true, name: true, email: true } },
          store: { select: { id: true, name: true, city: true, registerNumber: true } },
        },
        orderBy: { openedAt: 'desc' },
      }),
      this.prisma.registerShift.findFirst({
        where: {
          businessId,
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          status: 'CLOSED',
        },
        orderBy: { closedAt: 'desc' },
        select: { countedCash: true, openingFloat: true, closedAt: true },
      }),
      this.prisma.business.findUnique({
        where: { id: businessId },
        select: { blindShiftClose: true },
      }),
    ]);

    const blindCloseForUser = Boolean(business?.blindShiftClose && scope?.storeRole === 'SALESPERSON');
    const suggestedOpeningFloat = Number(lastClosedShift?.countedCash ?? lastClosedShift?.openingFloat ?? 0);

    if (!openShift) {
      return {
        shift: null,
        suggestedOpeningFloat,
        blindShiftClose: blindCloseForUser,
      };
    }

    const financials = await this.computeShiftFinancials(businessId, openShift.openedAt, null, scope, openShift.id);
    const openingFloat = new Prisma.Decimal(openShift.openingFloat);
    const expectedCash = openingFloat.add(financials.cashSalesTotal).sub(financials.cashRefundsTotal);

    return {
      shift: {
        id: openShift.id,
        registerNumber: openShift.registerNumber,
        status: openShift.status,
        openedAt: openShift.openedAt,
        openedBy: openShift.openedBy,
        store: openShift.store,
        openingFloat: openingFloat.toNumber(),
        cashSalesTotal: blindCloseForUser ? null : financials.cashSalesTotal.toNumber(),
        cashRefundsTotal: blindCloseForUser ? null : financials.cashRefundsTotal.toNumber(),
        expectedCash: blindCloseForUser ? null : expectedCash.toNumber(),
        grossSales: financials.grossSales,
        netSales: financials.netSales,
        totalDiscounts: financials.totalDiscounts,
        totalGst: financials.totalGst,
        invoiceCount: financials.completedCount,
        refundCount: financials.refundCount,
        paymentBreakdown: financials.paymentBreakdown,
        notes: openShift.notes,
      },
      suggestedOpeningFloat,
      blindShiftClose: blindCloseForUser,
    };
  }

  async listShifts(businessId: string, scope?: { companyId?: string; storeId?: string }) {
    const shifts = await this.prisma.registerShift.findMany({
      where: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
      },
      include: {
        openedBy: { select: { id: true, name: true, email: true } },
        closedBy: { select: { id: true, name: true, email: true } },
        store: { select: { id: true, name: true, city: true, registerNumber: true } },
      },
      orderBy: { openedAt: 'desc' },
      take: 40,
    });

    return shifts.map((s) => ({
      id: s.id,
      registerNumber: s.registerNumber,
      status: s.status,
      openedAt: s.openedAt,
      closedAt: s.closedAt,
      openedBy: s.openedBy,
      closedBy: s.closedBy,
      store: s.store,
      openingFloat: Number(s.openingFloat),
      cashSalesTotal: Number(s.cashSalesTotal),
      cashRefundsTotal: Number(s.cashRefundsTotal),
      expectedCash: Number(s.expectedCash),
      countedCash: s.countedCash !== null ? Number(s.countedCash) : null,
      cashVariance: s.cashVariance !== null ? Number(s.cashVariance) : null,
      notes: s.notes,
    }));
  }

  async openShift(
    businessId: string,
    userId: string,
    data: OpenRegisterShiftDto,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const existingOpen = await this.prisma.registerShift.findFirst({
      where: {
        businessId,
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
        status: 'OPEN',
      },
    });

    if (existingOpen) {
      throw new ConflictException(
        `Register shift (${existingOpen.registerNumber}) is already open. Close it before opening a new shift.`,
      );
    }

    let registerNumber = data.registerNumber?.trim();
    if (!registerNumber && scope?.storeId && typeof this.prisma.store?.findUnique === 'function') {
      const store = await this.prisma.store.findUnique({
        where: { id: scope.storeId },
        select: { registerNumber: true },
      });
      registerNumber = store?.registerNumber || 'Register #1';
    }

    const openingFloat = new Prisma.Decimal(data.openingFloat ?? 0);
    const created = await this.prisma.registerShift.create({
      data: {
        businessId,
        ...(scope?.companyId ? { companyId: scope.companyId } : {}),
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
        registerNumber: registerNumber || 'Register #1',
        openedByUserId: userId,
        openingFloat,
        expectedCash: openingFloat,
        status: 'OPEN',
        notes: data.notes?.trim() || undefined,
      },
      include: {
        openedBy: { select: { id: true, name: true, email: true } },
        store: { select: { id: true, name: true, city: true, registerNumber: true } },
      },
    });

    if (typeof this.prisma.auditLog?.create === 'function') {
      await this.prisma.auditLog.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          actorUserId: userId,
          action: 'REGISTER_SHIFT_OPEN',
          entityType: 'register_shift',
          entityId: created.id,
          reason: data.notes?.trim() || `Opened ${created.registerNumber} with Rs. ${openingFloat.toNumber()} float`,
        },
      });
    }

    // Auto-create PRESENT attendance log if the staff member hasn't clocked in yet today
    if (typeof this.prisma.staffAttendance?.findUnique === 'function' && typeof this.prisma.staffAttendance?.create === 'function') {
      const now = new Date();
      const pktDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Karachi',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now);
      const existingAtt = await this.prisma.staffAttendance.findUnique({
        where: {
          businessId_staffUserId_attendanceDate: {
            businessId,
            staffUserId: userId,
            attendanceDate: pktDate,
          },
        },
      });
      if (!existingAtt) {
        await this.prisma.staffAttendance.create({
          data: {
            businessId,
            ...(scope?.companyId ? { companyId: scope.companyId } : {}),
            ...(scope?.storeId ? { storeId: scope.storeId } : {}),
            staffUserId: userId,
            shiftId: created.id,
            attendanceDate: pktDate,
            clockInAt: now,
            status: 'PRESENT',
            clockInMethod: 'POS_PIN',
            notes: `Auto clocked-in on opening ${created.registerNumber}`,
          },
        });
      }
    }

    return {
      ...created,
      openingFloat: Number(created.openingFloat),
      expectedCash: Number(created.expectedCash),
      cashSalesTotal: 0,
      cashRefundsTotal: 0,
    };
  }

  async closeShift(
    businessId: string,
    shiftId: string,
    userId: string,
    data: CloseRegisterShiftDto,
    scope?: { companyId?: string; storeId?: string },
  ) {
    const shift = await this.prisma.registerShift.findFirst({
      where: {
        id: shiftId,
        businessId,
        ...(scope?.storeId ? { storeId: scope.storeId } : {}),
      },
      include: {
        openedBy: { select: { id: true, name: true, email: true } },
        store: { select: { id: true, name: true, city: true, registerNumber: true } },
      },
    });

    if (!shift) {
      throw new NotFoundException('Register shift not found');
    }

    if (shift.status !== 'OPEN') {
      throw new BadRequestException('Register shift is already closed');
    }

    const closedAt = new Date();
    const financials = await this.computeShiftFinancials(businessId, shift.openedAt, closedAt, scope, shift.id);
    const openingFloat = new Prisma.Decimal(shift.openingFloat);
    const expectedCash = openingFloat.add(financials.cashSalesTotal).sub(financials.cashRefundsTotal);
    const countedCash = new Prisma.Decimal(data.countedCash);
    const cashVariance = countedCash.sub(expectedCash);

    const closed = await this.prisma.registerShift.update({
      where: { id: shift.id },
      data: {
        closedByUserId: userId,
        closedAt,
        cashSalesTotal: financials.cashSalesTotal,
        cashRefundsTotal: financials.cashRefundsTotal,
        expectedCash,
        countedCash,
        cashVariance,
        status: 'CLOSED',
        ...(data.notes !== undefined ? { notes: data.notes.trim() || shift.notes } : {}),
      },
      include: {
        openedBy: { select: { id: true, name: true, email: true } },
        closedBy: { select: { id: true, name: true, email: true } },
        store: { select: { id: true, name: true, city: true, registerNumber: true } },
      },
    });

    if (typeof this.prisma.auditLog?.create === 'function') {
      await this.prisma.auditLog.create({
        data: {
          businessId,
          ...(scope?.companyId ? { companyId: scope.companyId } : {}),
          ...(scope?.storeId ? { storeId: scope.storeId } : {}),
          actorUserId: userId,
          action: 'REGISTER_SHIFT_CLOSE',
          entityType: 'register_shift',
          entityId: closed.id,
          reason: data.notes?.trim() || `Closed ${closed.registerNumber} (Variance: Rs. ${cashVariance.toNumber()})`,
          metadata: {
            openingFloat: openingFloat.toNumber(),
            cashSalesTotal: financials.cashSalesTotal.toNumber(),
            cashRefundsTotal: financials.cashRefundsTotal.toNumber(),
            expectedCash: expectedCash.toNumber(),
            countedCash: countedCash.toNumber(),
            cashVariance: cashVariance.toNumber(),
          },
        },
      });
    }

    // Event-driven Daily Closing Owner Summary upon Z-Report close
    let dailyClosingWhatsAppText: string | null = null;
    if (this.notificationsService) {
      try {
        const closingAlert = await this.notificationsService.generateDailyClosingSummary({
          businessId,
          companyId: scope?.companyId || shift.companyId || undefined,
          storeId: scope?.storeId || shift.storeId || undefined,
          shiftId: closed.id,
          closedByName: closed.closedBy?.name || 'Counter Staff',
          expectedCash: expectedCash.toNumber(),
          countedCash: countedCash.toNumber(),
          cashVariance: cashVariance.toNumber(),
          enforceAutoTriggerPreference: true,
        });
        dailyClosingWhatsAppText = closingAlert?.formattedWhatsAppText ?? null;
      } catch {
        // Never block shift closing if notification dispatch fails
      }
    }

    return {
      id: closed.id,
      dailyClosingWhatsAppText,
      registerNumber: closed.registerNumber,
      status: closed.status,
      openedAt: closed.openedAt,
      closedAt: closed.closedAt,
      openedBy: closed.openedBy,
      closedBy: closed.closedBy,
      store: closed.store,
      openingFloat: openingFloat.toNumber(),
      cashSalesTotal: financials.cashSalesTotal.toNumber(),
      cashRefundsTotal: financials.cashRefundsTotal.toNumber(),
      expectedCash: expectedCash.toNumber(),
      countedCash: countedCash.toNumber(),
      cashVariance: cashVariance.toNumber(),
      grossSales: financials.grossSales,
      netSales: financials.netSales,
      totalDiscounts: financials.totalDiscounts,
      totalGst: financials.totalGst,
      invoiceCount: financials.completedCount,
      refundCount: financials.refundCount,
      paymentBreakdown: financials.paymentBreakdown,
      notes: closed.notes,
    };
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('pos-controls')
export class PosControlsController {
  constructor(private readonly service: PosControlsService) {}

  @Get('security-settings')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  getSecuritySettings(@Req() req: ScopedRequest) {
    return this.service.getSecuritySettings(req.tenant.id, req.user.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Patch('security-settings')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  updateSecuritySettings(@Req() req: ScopedRequest, @Body() body: UpdatePosSecuritySettingsDto) {
    return this.service.updateSecuritySettings(req.tenant.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('manager-pin')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  setManagerPin(@Req() req: ScopedRequest, @Body() body: SetManagerPinDto) {
    return this.service.setPersonalManagerPin(req.tenant.id, req.user.id, body.pin, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('verify-pin')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  verifyPin(@Req() req: ScopedRequest, @Body() body: VerifyManagerPinDto) {
    return this.service.verifyPinForCompanyStore(
      req.tenant.id,
      body.pin,
      req.user.id,
      body.action,
      body.reason,
      body.metadata,
      {
        companyId: req.activeCompanyId,
        storeId: req.activeStoreId,
      },
    );
  }

  @Get('audit-logs')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER')
  listAuditLogs(
    @Req() req: ScopedRequest,
    @Query('action') action?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listAuditLogs(
      req.tenant.id,
      { storeId: req.activeStoreId, storeRole: req.storeUser?.role },
      { action, search, limit: limit ? Number(limit) : undefined },
    );
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('register-shifts')
export class RegisterShiftsController {
  constructor(private readonly service: RegisterShiftsService) {}

  @Get('current')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  current(@Req() req: ScopedRequest) {
    return this.service.getCurrentShift(req.tenant.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Get()
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  list(@Req() req: ScopedRequest) {
    return this.service.listShifts(req.tenant.id, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
    });
  }

  @Post('open')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  open(@Req() req: ScopedRequest, @Body() body: OpenRegisterShiftDto) {
    return this.service.openShift(req.tenant.id, req.user.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
    });
  }

  @Post(':id/close')
  @Roles('OWNER', 'ADMIN', 'COMPANY_OWNER', 'STORE_MANAGER', 'MANAGER', 'CASHIER', 'SALESPERSON')
  close(
    @Req() req: ScopedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CloseRegisterShiftDto,
  ) {
    return this.service.closeShift(req.tenant.id, id, req.user.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
    });
  }
}

@Module({
  imports: [DatabaseModule, NotificationsModule],
  controllers: [PosControlsController, RegisterShiftsController],
  providers: [PosControlsService, RegisterShiftsService],
  exports: [PosControlsService, RegisterShiftsService],
})
export class PosControlsModule {}
