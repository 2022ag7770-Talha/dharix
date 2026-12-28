import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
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
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, Matches, Min } from 'class-validator';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { hashManagerPin, verifyManagerPin } from '../../common/utils/pin-hash';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';

export class ClockInDto {
  @IsOptional() @IsString() userId?: string;
  @IsOptional() @IsString() counterName?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ClockOutDto {
  @IsOptional() @IsString() notes?: string;
}

export class OpenDrawerDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) openingFloat!: number;
  @IsOptional() @IsString() counterName?: string;
  @IsOptional() @IsString() notes?: string;
}

export class CloseDrawerDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) actualClosingCash!: number;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateStaffProfileDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) baseMonthlySalary?: number;
  @IsOptional() @IsIn(['NONE', 'PERCENT_OF_NET_SALE', 'FLAT_PER_ITEM', 'CATEGORY_TIERED']) commissionType?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) commissionRate?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) commissionTargetThreshold?: number;
  @IsOptional() @IsString() bankAccountOrWallet?: string;
  @IsOptional() @IsString() joiningDate?: string;
  @IsOptional() @Matches(/^\d{4}$/, { message: 'POS PIN must be exactly 4 numeric digits' }) pinCode?: string;
}

export class PunchAttendanceDto {
  @IsIn(['IN', 'OUT']) action!: 'IN' | 'OUT';
  @IsOptional() @IsString() pin?: string;
  @IsOptional() @IsString() staffUserId?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ManualAttendanceDto {
  @IsString() staffUserId!: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'attendanceDate must be YYYY-MM-DD' }) attendanceDate!: string;
  @IsIn(['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'ON_LEAVE']) status!: string;
  @IsOptional() @IsString() clockInAt?: string;
  @IsOptional() @IsString() clockOutAt?: string;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsString() notes?: string;
}

export class GeneratePayrollRunDto {
  @IsString() @Matches(/^\d{4}-\d{2}$/, { message: 'periodMonth must be YYYY-MM' }) periodMonth!: string;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsBoolean() deductAbsences?: boolean;
  @IsOptional() @IsString() notes?: string;
}

export class UpdatePayrollItemDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) bonuses?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) advanceOrLoanDeduction?: number;
  @IsOptional() @IsIn(['CASH', 'BANK_RAAST', 'EASYPAISA', 'JAZZCASH']) paymentMethod?: string;
  @IsOptional() @IsString() paymentRef?: string;
}

export class MarkPayrollPaidDto {
  @IsOptional() @IsIn(['CASH_PETTY', 'BANK_RAAST', 'EASYPAISA', 'JAZZCASH', 'CASH_DRAWER']) expensePaymentMethod?: string;
  @IsOptional() @IsString() notes?: string;
}

type ScopedRequest = {
  tenant: { id: string };
  user: { id: string; name?: string; email?: string };
  activeCompanyId?: string;
  activeStoreId?: string;
  storeUser?: { id?: string; role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON'; storeId?: string | null } | null;
};

function getPktDateString(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function getPktMonthString(date = new Date()): string {
  return getPktDateString(date).slice(0, 7);
}

function getMonthDateBounds(periodMonth: string): { start: Date; end: Date; startDateStr: string; endDateStr: string } {
  const [yStr, mStr] = periodMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month || month < 1 || month > 12) {
    throw new BadRequestException('Invalid periodMonth format; expected YYYY-MM');
  }
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startDateStr = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDateStr = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { start, end, startDateStr, endDateStr };
}

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: AppPrismaService) {}

  private computeElapsedMinutes(clockInAt: Date, clockOutAt?: Date | null): number {
    const endMs = clockOutAt ? new Date(clockOutAt).getTime() : Date.now();
    const startMs = new Date(clockInAt).getTime();
    return Math.max(1, Math.round((endMs - startMs) / 60000));
  }

  private assertManagerOrOwner(storeRole?: string, message?: string) {
    if (storeRole === 'SALESPERSON') {
      throw new ForbiddenException(
        message || 'Only Company Owners and Store Managers can access team salaries, payroll, or attendance edits',
      );
    }
  }

  private async resolveCompany(businessId: string, companyId?: string) {
    if (companyId && typeof this.prisma.company?.findUnique === 'function') {
      const comp = await this.prisma.company.findUnique({ where: { id: companyId } });
      if (comp) return comp;
    }
    if (typeof this.prisma.company?.findUnique === 'function') {
      return this.prisma.company.findUnique({ where: { businessId } });
    }
    return null;
  }

  private async getCashSalesSince(businessId: string, since: Date): Promise<Prisma.Decimal> {
    if (typeof this.prisma.payment?.findMany !== 'function') {
      return new Prisma.Decimal(0);
    }
    const payments = await this.prisma.payment.findMany({
      where: {
        method: 'cash',
        createdAt: { gte: since },
        sale: {
          businessId,
          status: { not: 'VOID' },
        },
      },
      select: { amount: true },
    });
    return payments.reduce((sum, p) => sum.add(new Prisma.Decimal(p.amount)), new Prisma.Decimal(0));
  }

  // ── Existing Floor Shift & Drawer Methods (preserved for backward compatibility) ──

  async overview(businessId: string) {
    const [memberships, shifts, drawers] = await Promise.all([
      this.prisma.businessMembership.findMany({
        where: { businessId, isActive: true, user: { isSuperAdmin: false, isDharixManager: false } },
        include: {
          user: { select: { id: true, name: true, email: true, lastLoginAt: true } },
          role: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.employeeShift.findMany({
        where: { businessId },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { clockInAt: 'desc' },
        take: 40,
      }),
      this.prisma.cashDrawerSession.findMany({
        where: { businessId },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { openedAt: 'desc' },
        take: 25,
      }),
    ]);

    const enrichedShifts = shifts.map((s) => ({
      ...s,
      floorTimeMinutes: s.floorTimeMinutes ?? this.computeElapsedMinutes(s.clockInAt, s.clockOutAt),
    }));

    const activeShifts = enrichedShifts.filter((s) => s.status === 'OPEN');
    const openDrawer = drawers.find((d) => d.status === 'OPEN') ?? null;

    let activeDrawerWithLiveCash = null;
    if (openDrawer) {
      const liveCashSales = await this.getCashSalesSince(businessId, openDrawer.openedAt);
      const openingFloatDec = new Prisma.Decimal(openDrawer.openingFloat);
      activeDrawerWithLiveCash = {
        ...openDrawer,
        cashSalesTotal: liveCashSales.toNumber(),
        expectedCash: openingFloatDec.add(liveCashSales).toNumber(),
      };
    }

    const totalFloorMinutes = enrichedShifts.reduce((acc, s) => acc + (s.floorTimeMinutes ?? 0), 0);

    return {
      staff: memberships,
      activeShifts,
      shifts: enrichedShifts,
      activeDrawer: activeDrawerWithLiveCash,
      drawers,
      stats: {
        totalStaffCount: memberships.length,
        activeOnFloorCount: activeShifts.length,
        totalFloorMinutesLogged: totalFloorMinutes,
        openDrawerStatus: openDrawer ? 'OPEN' : 'CLOSED',
      },
    };
  }

  async listShifts(businessId: string) {
    const shifts = await this.prisma.employeeShift.findMany({
      where: { businessId },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { clockInAt: 'desc' },
      take: 50,
    });
    return shifts.map((s) => ({
      ...s,
      floorTimeMinutes: s.floorTimeMinutes ?? this.computeElapsedMinutes(s.clockInAt, s.clockOutAt),
    }));
  }

  async clockIn(businessId: string, requesterId: string, data: ClockInDto) {
    const targetUserId = data.userId || requesterId;

    const membership = await this.prisma.businessMembership.findFirst({
      where: { businessId, userId: targetUserId, isActive: true },
      include: { role: true },
    });

    if (!membership) {
      throw new NotFoundException('Staff member not found in this business');
    }

    const existingOpen = await this.prisma.employeeShift.findFirst({
      where: { businessId, userId: targetUserId, status: 'OPEN' },
    });

    if (existingOpen) {
      throw new ConflictException('Staff member is already clocked in on an active shift');
    }

    return this.prisma.employeeShift.create({
      data: {
        businessId,
        userId: targetUserId,
        roleSnapshot: membership.role.name,
        counterName: data.counterName || 'Floor / Counter #1',
        notes: data.notes,
        status: 'OPEN',
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
  }

  async clockOut(businessId: string, shiftId: string, data: ClockOutDto = {}) {
    const shift = await this.prisma.employeeShift.findFirst({
      where: { id: shiftId, businessId },
    });

    if (!shift) {
      throw new NotFoundException('Shift record not found');
    }

    if (shift.status !== 'OPEN') {
      throw new BadRequestException('Shift is already closed');
    }

    const clockOutAt = new Date();
    const floorTimeMinutes = this.computeElapsedMinutes(shift.clockInAt, clockOutAt);

    return this.prisma.employeeShift.update({
      where: { id: shift.id },
      data: {
        clockOutAt,
        floorTimeMinutes,
        status: 'CLOSED',
        ...(data.notes ? { notes: data.notes } : {}),
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
  }

  async listDrawers(businessId: string) {
    return this.prisma.cashDrawerSession.findMany({
      where: { businessId },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { openedAt: 'desc' },
      take: 30,
    });
  }

  async openDrawer(businessId: string, userId: string, data: OpenDrawerDto) {
    const counterName = data.counterName || 'Register #1';
    const existingOpen = await this.prisma.cashDrawerSession.findFirst({
      where: { businessId, status: 'OPEN' },
    });

    if (existingOpen) {
      throw new ConflictException(
        `Register drawer (${existingOpen.counterName}) is already open. Close it before opening a new session.`,
      );
    }

    const openingFloat = new Prisma.Decimal(data.openingFloat);

    return this.prisma.cashDrawerSession.create({
      data: {
        businessId,
        userId,
        counterName,
        openingFloat,
        expectedCash: openingFloat,
        cashSalesTotal: 0,
        notes: data.notes,
        status: 'OPEN',
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
  }

  async closeDrawer(businessId: string, drawerId: string, data: CloseDrawerDto) {
    const drawer = await this.prisma.cashDrawerSession.findFirst({
      where: { id: drawerId, businessId },
    });

    if (!drawer) {
      throw new NotFoundException('Cash drawer session not found');
    }

    if (drawer.status !== 'OPEN') {
      throw new BadRequestException('Cash drawer session is already closed');
    }

    const cashSalesTotal = await this.getCashSalesSince(businessId, drawer.openedAt);
    const openingFloat = new Prisma.Decimal(drawer.openingFloat);
    const expectedCash = openingFloat.add(cashSalesTotal);
    const actualClosingCash = new Prisma.Decimal(data.actualClosingCash);
    const variance = actualClosingCash.sub(expectedCash);

    return this.prisma.cashDrawerSession.update({
      where: { id: drawer.id },
      data: {
        cashSalesTotal,
        expectedCash,
        actualClosingCash,
        variance,
        closedAt: new Date(),
        status: 'CLOSED',
        ...(data.notes ? { notes: data.notes } : {}),
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
  }

  // ── Staff Compensation Profiles & POS Salesperson Picker ──

  async listStaffProfiles(
    businessId: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
    filterStoreId?: string,
  ) {
    const company = await this.resolveCompany(businessId, scope?.companyId);
    if (!company) return [];

    const effectiveStoreId =
      scope?.storeRole === 'COMPANY_OWNER'
        ? filterStoreId && filterStoreId !== 'ALL'
          ? filterStoreId
          : undefined
        : scope?.storeId;

    const storeUsers = await this.prisma.storeUser.findMany({
      where: {
        companyId: company.id,
        isActive: true,
        role: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'] },
        user: { isSuperAdmin: false, isDharixManager: false },
        ...(effectiveStoreId ? { OR: [{ storeId: effectiveStoreId }, { storeId: null }] } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true, lastLoginAt: true } },
        store: { select: { id: true, name: true, city: true } },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });

    // Strict RBAC: SALESPERSON only receives public identity info for POS "Sold By" selector (zero salaries/commission rates)
    if (scope?.storeRole === 'SALESPERSON') {
      return storeUsers.map((su) => ({
        id: su.id,
        userId: su.userId,
        name: su.user.name,
        email: su.user.email,
        role: su.role,
        storeId: su.storeId,
        storeName: su.store?.name ?? 'All Branches',
        hasPin: Boolean(su.pinCode),
      }));
    }

    return storeUsers.map((su) => ({
      id: su.id,
      userId: su.userId,
      name: su.user.name,
      email: su.user.email,
      lastLoginAt: su.user.lastLoginAt,
      role: su.role,
      storeId: su.storeId,
      storeName: su.store?.name ?? 'All Branches',
      storeCity: su.store?.city ?? null,
      baseMonthlySalary: Number(su.baseMonthlySalary ?? 0),
      commissionType: su.commissionType || 'NONE',
      commissionRate: Number(su.commissionRate ?? 0),
      commissionTargetThreshold: Number(su.commissionTargetThreshold ?? 0),
      bankAccountOrWallet: su.bankAccountOrWallet ?? null,
      joiningDate: su.joiningDate,
      hasPin: Boolean(su.pinCode),
    }));
  }

  async updateStaffProfile(
    businessId: string,
    storeUserId: string,
    data: UpdateStaffProfileDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole, 'Only Company Owners and Store Managers can edit staff compensation');
    const company = await this.resolveCompany(businessId, scope?.companyId);
    if (!company) throw new NotFoundException('Company not found');

    const existing = await this.prisma.storeUser.findFirst({
      where: { id: storeUserId, companyId: company.id, isActive: true },
    });
    if (!existing) throw new NotFoundException('Staff profile not found');

    if (scope?.storeRole === 'STORE_MANAGER' && scope.storeId && existing.storeId && existing.storeId !== scope.storeId) {
      throw new ForbiddenException('Store Managers can only edit staff assigned to their branch');
    }

    const updated = await this.prisma.storeUser.update({
      where: { id: existing.id },
      data: {
        ...(data.baseMonthlySalary !== undefined ? { baseMonthlySalary: new Prisma.Decimal(data.baseMonthlySalary) } : {}),
        ...(data.commissionType !== undefined ? { commissionType: data.commissionType } : {}),
        ...(data.commissionRate !== undefined ? { commissionRate: new Prisma.Decimal(data.commissionRate) } : {}),
        ...(data.commissionTargetThreshold !== undefined
          ? { commissionTargetThreshold: new Prisma.Decimal(data.commissionTargetThreshold) }
          : {}),
        ...(data.bankAccountOrWallet !== undefined ? { bankAccountOrWallet: data.bankAccountOrWallet.trim() || null } : {}),
        ...(data.joiningDate !== undefined ? { joiningDate: data.joiningDate ? new Date(data.joiningDate) : null } : {}),
        ...(data.pinCode ? { pinCode: hashManagerPin(data.pinCode.trim()) } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        store: { select: { id: true, name: true, city: true } },
      },
    });

    return {
      id: updated.id,
      userId: updated.userId,
      name: updated.user.name,
      email: updated.user.email,
      role: updated.role,
      storeId: updated.storeId,
      storeName: updated.store?.name ?? 'All Branches',
      baseMonthlySalary: Number(updated.baseMonthlySalary ?? 0),
      commissionType: updated.commissionType,
      commissionRate: Number(updated.commissionRate ?? 0),
      commissionTargetThreshold: Number(updated.commissionTargetThreshold ?? 0),
      bankAccountOrWallet: updated.bankAccountOrWallet,
      joiningDate: updated.joiningDate,
      hasPin: Boolean(updated.pinCode),
    };
  }

  // ── Personal Self-Service Summary (Safe for SALESPERSON) ──

  async getMySummary(
    businessId: string,
    userId: string,
    periodMonth?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    const month = periodMonth || getPktMonthString();
    const { start, end, startDateStr, endDateStr } = getMonthDateBounds(month);
    const todayStr = getPktDateString();
    const company = await this.resolveCompany(businessId, scope?.companyId);

    const [storeUser, sales, commissions, attendances] = await Promise.all([
      company
        ? this.prisma.storeUser.findFirst({
            where: { userId, companyId: company.id, isActive: true },
            include: {
              user: { select: { id: true, name: true, email: true } },
              store: { select: { id: true, name: true, city: true } },
            },
          })
        : null,
      this.prisma.sale.findMany({
        where: {
          businessId,
          status: { not: 'VOID' },
          createdAt: { gte: start, lte: end },
          OR: [{ soldByUserId: userId }, { AND: [{ soldByUserId: null }, { createdById: userId }] }],
        },
        select: { id: true, saleNumber: true, subtotal: true, discount: true, total: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.commissionLedger.findMany({
        where: {
          businessId,
          staffUserId: userId,
          createdAt: { gte: start, lte: end },
        },
        include: {
          sale: { select: { saleNumber: true } },
          saleReturn: { select: { returnReceiptNumber: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.staffAttendance.findMany({
        where: {
          businessId,
          staffUserId: userId,
          attendanceDate: { gte: startDateStr, lte: endDateStr },
        },
        orderBy: { attendanceDate: 'desc' },
      }),
    ]);

    const netSalesVolume = sales.reduce(
      (acc, s) => acc.add(Prisma.Decimal.max(new Prisma.Decimal(s.subtotal).sub(s.discount), new Prisma.Decimal(0))),
      new Prisma.Decimal(0),
    );
    const earnedTotal = commissions
      .filter((c) => Number(c.commissionAmount) > 0)
      .reduce((acc, c) => acc.add(c.commissionAmount), new Prisma.Decimal(0));
    const clawbackTotal = commissions
      .filter((c) => Number(c.commissionAmount) < 0)
      .reduce((acc, c) => acc.add(new Prisma.Decimal(c.commissionAmount).abs()), new Prisma.Decimal(0));
    const netCommission = earnedTotal.sub(clawbackTotal);
    const unsettledCommission = commissions
      .filter((c) => !c.payrollRunItemId)
      .reduce((acc, c) => acc.add(c.commissionAmount), new Prisma.Decimal(0));

    const todayAttendance = attendances.find((a) => a.attendanceDate === todayStr) ?? null;

    return {
      periodMonth: month,
      profile: storeUser
        ? {
            name: storeUser.user.name,
            email: storeUser.user.email,
            role: storeUser.role,
            storeName: storeUser.store?.name ?? 'All Branches',
            commissionType: storeUser.commissionType,
            commissionRate: Number(storeUser.commissionRate ?? 0),
            commissionTargetThreshold: Number(storeUser.commissionTargetThreshold ?? 0),
          }
        : null,
      todayAttendance: todayAttendance
        ? {
            id: todayAttendance.id,
            attendanceDate: todayAttendance.attendanceDate,
            clockInAt: todayAttendance.clockInAt,
            clockOutAt: todayAttendance.clockOutAt,
            totalWorkedMinutes: todayAttendance.totalWorkedMinutes,
            status: todayAttendance.status,
            isClockedIn: Boolean(todayAttendance.clockInAt && !todayAttendance.clockOutAt),
          }
        : null,
      stats: {
        salesCount: sales.length,
        netSalesVolume: netSalesVolume.toNumber(),
        earnedCommission: earnedTotal.toNumber(),
        clawbackCommission: clawbackTotal.toNumber(),
        netCommission: netCommission.toNumber(),
        unsettledCommission: unsettledCommission.toNumber(),
        daysPresent: attendances.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length,
        daysLate: attendances.filter((a) => a.status === 'LATE').length,
        daysHalf: attendances.filter((a) => a.status === 'HALF_DAY').length,
        daysAbsent: attendances.filter((a) => a.status === 'ABSENT').length,
        totalWorkedMinutes: attendances.reduce((acc, a) => acc + (a.totalWorkedMinutes ?? 0), 0),
      },
      commissions: commissions.map((c) => ({
        id: c.id,
        entryType: c.entryType,
        netSaleBasis: Number(c.netSaleBasis),
        commissionAmount: Number(c.commissionAmount),
        saleNumber: c.sale?.saleNumber ?? null,
        returnReceiptNumber: c.saleReturn?.returnReceiptNumber ?? null,
        settled: Boolean(c.payrollRunItemId),
        notes: c.notes,
        createdAt: c.createdAt,
      })),
      attendances: attendances.map((a) => ({
        id: a.id,
        attendanceDate: a.attendanceDate,
        clockInAt: a.clockInAt,
        clockOutAt: a.clockOutAt,
        totalWorkedMinutes: a.totalWorkedMinutes,
        status: a.status,
        clockInMethod: a.clockInMethod,
        notes: a.notes,
      })),
    };
  }

  // ── Shift Attendance Logs & POS PIN Clock-In / Clock-Out ──

  async listAttendance(
    businessId: string,
    requesterId: string,
    periodMonth?: string,
    filterStoreId?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    const month = periodMonth || getPktMonthString();
    const { startDateStr, endDateStr } = getMonthDateBounds(month);
    const isSalesperson = scope?.storeRole === 'SALESPERSON';

    const effectiveStoreId =
      scope?.storeRole === 'COMPANY_OWNER'
        ? filterStoreId && filterStoreId !== 'ALL'
          ? filterStoreId
          : undefined
        : scope?.storeId;

    const logs = await this.prisma.staffAttendance.findMany({
      where: {
        businessId,
        attendanceDate: { gte: startDateStr, lte: endDateStr },
        ...(isSalesperson ? { staffUserId: requesterId } : {}),
        ...(!isSalesperson && effectiveStoreId ? { OR: [{ storeId: effectiveStoreId }, { storeId: null }] } : {}),
      },
      include: {
        staffUser: { select: { id: true, name: true, email: true } },
        store: { select: { id: true, name: true, city: true } },
      },
      orderBy: [{ attendanceDate: 'desc' }, { clockInAt: 'desc' }],
    });

    const todayStr = getPktDateString();
    const todayPunch = logs.find((l) => l.staffUserId === requesterId && l.attendanceDate === todayStr) ?? null;

    // Group per-staff monthly matrix summary
    const byStaff = new Map<
      string,
      {
        staffUserId: string;
        staffName: string;
        staffEmail: string;
        daysPresent: number;
        daysLate: number;
        daysHalf: number;
        daysAbsent: number;
        daysLeave: number;
        totalWorkedMinutes: number;
      }
    >();

    for (const log of logs) {
      const existing = byStaff.get(log.staffUserId) ?? {
        staffUserId: log.staffUserId,
        staffName: log.staffUser.name,
        staffEmail: log.staffUser.email,
        daysPresent: 0,
        daysLate: 0,
        daysHalf: 0,
        daysAbsent: 0,
        daysLeave: 0,
        totalWorkedMinutes: 0,
      };
      if (log.status === 'PRESENT') existing.daysPresent += 1;
      else if (log.status === 'LATE') {
        existing.daysPresent += 1;
        existing.daysLate += 1;
      } else if (log.status === 'HALF_DAY') existing.daysHalf += 1;
      else if (log.status === 'ABSENT') existing.daysAbsent += 1;
      else if (log.status === 'ON_LEAVE') existing.daysLeave += 1;
      existing.totalWorkedMinutes += log.totalWorkedMinutes ?? 0;
      byStaff.set(log.staffUserId, existing);
    }

    return {
      periodMonth: month,
      todayDate: todayStr,
      myTodayAttendance: todayPunch
        ? {
            id: todayPunch.id,
            attendanceDate: todayPunch.attendanceDate,
            clockInAt: todayPunch.clockInAt,
            clockOutAt: todayPunch.clockOutAt,
            totalWorkedMinutes: todayPunch.totalWorkedMinutes,
            status: todayPunch.status,
            isClockedIn: Boolean(todayPunch.clockInAt && !todayPunch.clockOutAt),
          }
        : null,
      summaryByStaff: Array.from(byStaff.values()),
      logs: logs.map((l) => ({
        id: l.id,
        staffUserId: l.staffUserId,
        staffName: l.staffUser.name,
        staffEmail: l.staffUser.email,
        storeId: l.storeId,
        storeName: l.store?.name ?? 'Main Branch',
        shiftId: l.shiftId,
        attendanceDate: l.attendanceDate,
        clockInAt: l.clockInAt,
        clockOutAt: l.clockOutAt,
        totalWorkedMinutes: l.totalWorkedMinutes,
        status: l.status,
        clockInMethod: l.clockInMethod,
        notes: l.notes,
      })),
    };
  }

  async punchAttendance(
    businessId: string,
    requesterId: string,
    data: PunchAttendanceDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    const company = await this.resolveCompany(businessId, scope?.companyId);
    let targetUserId = requesterId;
    let targetName = 'Staff';
    let targetStoreId = scope?.storeId;
    let clockInMethod = 'POS_PIN';

    // Shared-terminal 4-digit PIN identification
    if (data.pin && data.pin.trim()) {
      if (!/^\d{4}$/.test(data.pin.trim())) {
        throw new BadRequestException('POS PIN must be 4 numeric digits');
      }
      if (!company) {
        throw new BadRequestException('Company profile not configured for PIN clock-in');
      }
      const staffCandidates = await this.prisma.storeUser.findMany({
        where: {
          companyId: company.id,
          isActive: true,
          pinCode: { not: null },
        },
        include: { user: { select: { id: true, name: true, email: true } } },
      });
      const matched = staffCandidates.find((s) => verifyManagerPin(data.pin!.trim(), s.pinCode));
      if (!matched) {
        throw new ForbiddenException('Invalid 4-digit staff PIN. Please try again or ask your manager to assign a PIN.');
      }
      targetUserId = matched.userId;
      targetName = matched.user.name;
      targetStoreId = matched.storeId ?? scope?.storeId;
      clockInMethod = 'POS_PIN';
    } else if (data.staffUserId && data.staffUserId !== requesterId) {
      this.assertManagerOrOwner(scope?.storeRole, 'Salespersons can only clock in/out for themselves or via 4-digit PIN');
      targetUserId = data.staffUserId;
      clockInMethod = 'MANUAL_MANAGER';
      const u = await this.prisma.user.findUnique({ where: { id: targetUserId }, select: { name: true } });
      targetName = u?.name || 'Staff';
    } else {
      const u = await this.prisma.user.findUnique({ where: { id: targetUserId }, select: { name: true } });
      targetName = u?.name || 'Staff';
    }

    const now = new Date();
    const attendanceDate = getPktDateString(now);

    const existing = await this.prisma.staffAttendance.findUnique({
      where: {
        businessId_staffUserId_attendanceDate: {
          businessId,
          staffUserId: targetUserId,
          attendanceDate,
        },
      },
    });

    if (data.action === 'IN') {
      if (existing && existing.clockInAt && !existing.clockOutAt) {
        throw new ConflictException(`${targetName} is already clocked in for ${attendanceDate}`);
      }
      // Compute PKT hour to detect late arrival (after 10:30 AM PKT)
      const pktHourMin = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Karachi',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now);
      const [hStr, mStr] = pktHourMin.split(':');
      const pktMinutes = Number(hStr) * 60 + Number(mStr);
      const status = pktMinutes > 10 * 60 + 30 ? 'LATE' : 'PRESENT';

      const record = existing
        ? await this.prisma.staffAttendance.update({
            where: { id: existing.id },
            data: {
              clockInAt: existing.clockInAt ?? now,
              clockOutAt: null,
              status: existing.status === 'ABSENT' ? status : existing.status,
              clockInMethod,
              ...(data.notes ? { notes: data.notes } : {}),
            },
            include: { staffUser: { select: { id: true, name: true, email: true } } },
          })
        : await this.prisma.staffAttendance.create({
            data: {
              businessId,
              ...(company ? { companyId: company.id } : {}),
              ...(targetStoreId ? { storeId: targetStoreId } : {}),
              staffUserId: targetUserId,
              attendanceDate,
              clockInAt: now,
              status,
              clockInMethod,
              notes: data.notes?.trim() || undefined,
            },
            include: { staffUser: { select: { id: true, name: true, email: true } } },
          });

      return {
        action: 'IN',
        staffName: record.staffUser.name,
        attendance: record,
      };
    }

    // Action === 'OUT'
    if (!existing || !existing.clockInAt) {
      throw new BadRequestException(`${targetName} has not clocked in yet today (${attendanceDate})`);
    }
    if (existing.clockOutAt) {
      throw new ConflictException(`${targetName} already clocked out today at ${existing.clockOutAt.toISOString()}`);
    }

    const totalWorkedMinutes = this.computeElapsedMinutes(existing.clockInAt, now);
    const updated = await this.prisma.staffAttendance.update({
      where: { id: existing.id },
      data: {
        clockOutAt: now,
        totalWorkedMinutes,
        ...(data.notes ? { notes: data.notes.trim() } : {}),
      },
      include: { staffUser: { select: { id: true, name: true, email: true } } },
    });

    return {
      action: 'OUT',
      staffName: updated.staffUser.name,
      attendance: updated,
    };
  }

  async manualAttendance(
    businessId: string,
    actorUserId: string,
    data: ManualAttendanceDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole, 'Only Company Owners and Store Managers can adjust attendance logs');
    const company = await this.resolveCompany(businessId, scope?.companyId);

    const clockInAt = data.clockInAt ? new Date(data.clockInAt) : null;
    const clockOutAt = data.clockOutAt ? new Date(data.clockOutAt) : null;
    const totalWorkedMinutes =
      clockInAt && clockOutAt
        ? Math.max(0, Math.round((clockOutAt.getTime() - clockInAt.getTime()) / 60000))
        : data.status === 'HALF_DAY'
          ? 240
          : data.status === 'PRESENT' || data.status === 'LATE'
            ? 480
            : 0;

    const resolvedStoreId = data.storeId || scope?.storeId;

    const record = await this.prisma.staffAttendance.upsert({
      where: {
        businessId_staffUserId_attendanceDate: {
          businessId,
          staffUserId: data.staffUserId,
          attendanceDate: data.attendanceDate,
        },
      },
      create: {
        businessId,
        ...(company ? { companyId: company.id } : {}),
        ...(resolvedStoreId ? { storeId: resolvedStoreId } : {}),
        staffUserId: data.staffUserId,
        attendanceDate: data.attendanceDate,
        clockInAt,
        clockOutAt,
        totalWorkedMinutes,
        status: data.status,
        clockInMethod: 'MANUAL_MANAGER',
        notes: data.notes?.trim() || 'Adjusted by manager',
      },
      update: {
        ...(clockInAt !== null ? { clockInAt } : {}),
        ...(clockOutAt !== null ? { clockOutAt } : {}),
        totalWorkedMinutes,
        status: data.status,
        clockInMethod: 'MANUAL_MANAGER',
        notes: data.notes?.trim() || 'Adjusted by manager',
      },
      include: { staffUser: { select: { id: true, name: true, email: true } } },
    });

    if (typeof this.prisma.auditLog?.create === 'function') {
      await this.prisma.auditLog.create({
        data: {
          businessId,
          ...(company ? { companyId: company.id } : {}),
          ...(resolvedStoreId ? { storeId: resolvedStoreId } : {}),
          actorUserId,
          action: 'MANUAL_ATTENDANCE_ADJUSTMENT',
          entityType: 'staff_attendance',
          entityId: record.id,
          reason: data.notes?.trim() || `Marked ${record.staffUser.name} as ${data.status} on ${data.attendanceDate}`,
        },
      });
    }

    return record;
  }

  // ── Team Commission Leaderboard & Ledger (Owner / Manager Only) ──

  async getCommissionsOverview(
    businessId: string,
    periodMonth?: string,
    filterStoreId?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole, 'Salespersons can only view their own commission summary');
    const month = periodMonth || getPktMonthString();
    const { start, end } = getMonthDateBounds(month);

    const effectiveStoreId =
      scope?.storeRole === 'COMPANY_OWNER'
        ? filterStoreId && filterStoreId !== 'ALL'
          ? filterStoreId
          : undefined
        : scope?.storeId;

    const entries = await this.prisma.commissionLedger.findMany({
      where: {
        businessId,
        createdAt: { gte: start, lte: end },
        ...(effectiveStoreId ? { OR: [{ storeId: effectiveStoreId }, { storeId: null }] } : {}),
      },
      include: {
        staffUser: { select: { id: true, name: true, email: true } },
        sale: { select: { saleNumber: true } },
        saleReturn: { select: { returnReceiptNumber: true } },
        store: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const boardMap = new Map<
      string,
      {
        staffUserId: string;
        staffName: string;
        staffEmail: string;
        salesCount: number;
        returnsCount: number;
        netSalesBasis: Prisma.Decimal;
        earnedCommission: Prisma.Decimal;
        clawbackCommission: Prisma.Decimal;
        netCommission: Prisma.Decimal;
        unsettledCommission: Prisma.Decimal;
      }
    >();

    for (const e of entries) {
      const row = boardMap.get(e.staffUserId) ?? {
        staffUserId: e.staffUserId,
        staffName: e.staffUser.name,
        staffEmail: e.staffUser.email,
        salesCount: 0,
        returnsCount: 0,
        netSalesBasis: new Prisma.Decimal(0),
        earnedCommission: new Prisma.Decimal(0),
        clawbackCommission: new Prisma.Decimal(0),
        netCommission: new Prisma.Decimal(0),
        unsettledCommission: new Prisma.Decimal(0),
      };

      const amt = new Prisma.Decimal(e.commissionAmount);
      row.netSalesBasis = row.netSalesBasis.add(e.netSaleBasis);
      row.netCommission = row.netCommission.add(amt);
      if (!e.payrollRunItemId) {
        row.unsettledCommission = row.unsettledCommission.add(amt);
      }
      if (e.entryType === 'CLAWBACK_ON_RETURN' || amt.lt(0)) {
        row.returnsCount += 1;
        row.clawbackCommission = row.clawbackCommission.add(amt.abs());
      } else {
        row.salesCount += 1;
        row.earnedCommission = row.earnedCommission.add(amt);
      }
      boardMap.set(e.staffUserId, row);
    }

    const leaderboard = Array.from(boardMap.values())
      .map((r) => ({
        staffUserId: r.staffUserId,
        staffName: r.staffName,
        staffEmail: r.staffEmail,
        salesCount: r.salesCount,
        returnsCount: r.returnsCount,
        netSalesBasis: r.netSalesBasis.toNumber(),
        earnedCommission: r.earnedCommission.toNumber(),
        clawbackCommission: r.clawbackCommission.toNumber(),
        netCommission: r.netCommission.toNumber(),
        unsettledCommission: r.unsettledCommission.toNumber(),
      }))
      .sort((a, b) => b.netCommission - a.netCommission);

    const totalNetCommission = leaderboard.reduce((s, r) => s + r.netCommission, 0);
    const totalUnsettled = leaderboard.reduce((s, r) => s + r.unsettledCommission, 0);
    const totalClawbacks = leaderboard.reduce((s, r) => s + r.clawbackCommission, 0);

    return {
      periodMonth: month,
      totals: {
        totalNetCommission,
        totalUnsettled,
        totalClawbacks,
        entriesCount: entries.length,
      },
      leaderboard,
      entries: entries.map((e) => ({
        id: e.id,
        staffUserId: e.staffUserId,
        staffName: e.staffUser.name,
        storeName: e.store?.name ?? 'Main Branch',
        entryType: e.entryType,
        netSaleBasis: Number(e.netSaleBasis),
        commissionAmount: Number(e.commissionAmount),
        saleNumber: e.sale?.saleNumber ?? null,
        returnReceiptNumber: e.saleReturn?.returnReceiptNumber ?? null,
        settled: Boolean(e.payrollRunItemId),
        notes: e.notes,
        createdAt: e.createdAt,
      })),
    };
  }

  // ── Monthly Payroll Run Wizard, Settlement & Auto-Expense Posting ──

  async listPayrollRuns(
    businessId: string,
    filterStoreId?: string,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole, 'Only Company Owners and Store Managers can access staff payroll');
    const company = await this.resolveCompany(businessId, scope?.companyId);

    const effectiveStoreId =
      scope?.storeRole === 'COMPANY_OWNER'
        ? filterStoreId && filterStoreId !== 'ALL'
          ? filterStoreId
          : undefined
        : scope?.storeId;

    const runs = await this.prisma.payrollRun.findMany({
      where: {
        businessId,
        ...(effectiveStoreId ? { OR: [{ storeId: effectiveStoreId }, { storeId: null }] } : {}),
      },
      include: {
        store: { select: { id: true, name: true, city: true } },
        processedBy: { select: { id: true, name: true } },
        items: {
          include: {
            staffUser: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: [{ periodMonth: 'desc' }, { createdAt: 'desc' }],
      take: 24,
    });

    return {
      planTier: company?.planTier ?? 'PRO',
      payrollGatedOnTrial: company?.planTier === 'TRIAL',
      runs: runs.map((run) => ({
        id: run.id,
        periodMonth: run.periodMonth,
        storeId: run.storeId,
        storeName: run.store?.name ?? 'All Branches (Consolidated)',
        status: run.status,
        deductAbsences: run.deductAbsences,
        totalGrossPayroll: Number(run.totalGrossPayroll),
        totalNetPayable: Number(run.totalNetPayable),
        expenseId: run.expenseId,
        processedByName: run.processedBy?.name ?? null,
        paidAt: run.paidAt,
        notes: run.notes,
        createdAt: run.createdAt,
        items: run.items.map((item) => ({
          id: item.id,
          staffUserId: item.staffUserId,
          staffName: item.staffUser.name,
          staffEmail: item.staffUser.email,
          daysPresent: item.daysPresent,
          daysAbsent: item.daysAbsent,
          daysHalf: item.daysHalf,
          baseSalary: Number(item.baseSalary),
          absenceDeduction: Number(item.absenceDeduction),
          earnedCommission: Number(item.earnedCommission),
          bonuses: Number(item.bonuses),
          advanceOrLoanDeduction: Number(item.advanceOrLoanDeduction),
          netPayable: Number(item.netPayable),
          paymentMethod: item.paymentMethod,
          paymentRef: item.paymentRef,
        })),
      })),
    };
  }

  async generatePayrollRun(
    businessId: string,
    processedByUserId: string,
    data: GeneratePayrollRunDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole, 'Only Company Owners and Store Managers can generate payroll');
    const company = await this.resolveCompany(businessId, scope?.companyId);

    // 3-Day Free Trial Gate: multi-staff payroll generation requires paid plan (BASIC+)
    if (company?.planTier === 'TRIAL') {
      throw new ForbiddenException(
        'Monthly Payroll generation and batch payslip printing require a paid plan (Basic, Pro, or Enterprise). Upgrade your subscription to unlock Payroll.',
      );
    }

    const { start, end, startDateStr, endDateStr } = getMonthDateBounds(data.periodMonth);
    const deductAbsences = data.deductAbsences !== undefined ? data.deductAbsences : true;

    const targetStoreId =
      scope?.storeRole === 'COMPANY_OWNER'
        ? data.storeId && data.storeId !== 'ALL'
          ? data.storeId
          : null
        : scope?.storeId ?? null;

    return this.prisma.$transaction(async (tx) => {
      const staffMembers = company
        ? await tx.storeUser.findMany({
            where: {
              companyId: company.id,
              isActive: true,
              role: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'] },
              user: { isSuperAdmin: false, isDharixManager: false },
              ...(targetStoreId ? { storeId: targetStoreId } : {}),
            },
            include: { user: { select: { id: true, name: true, email: true } } },
            orderBy: { createdAt: 'asc' },
          })
        : [];

      if (staffMembers.length === 0) {
        throw new BadRequestException('No active staff members found for this branch to include in payroll');
      }

      const staffIds = staffMembers.map((s) => s.userId);

      const [attendances, unsettledCommissions] = await Promise.all([
        tx.staffAttendance.findMany({
          where: {
            businessId,
            staffUserId: { in: staffIds },
            attendanceDate: { gte: startDateStr, lte: endDateStr },
          },
        }),
        tx.commissionLedger.findMany({
          where: {
            businessId,
            staffUserId: { in: staffIds },
            payrollRunItemId: null,
            createdAt: { gte: start, lte: end },
          },
        }),
      ]);

      let totalGrossPayroll = new Prisma.Decimal(0);
      let totalNetPayable = new Prisma.Decimal(0);

      const preparedItems = staffMembers.map((staff) => {
        const staffAtt = attendances.filter((a) => a.staffUserId === staff.userId);
        const daysPresent = staffAtt.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
        const daysAbsent = staffAtt.filter((a) => a.status === 'ABSENT').length;
        const daysHalf = staffAtt.filter((a) => a.status === 'HALF_DAY').length;

        const baseSalary = new Prisma.Decimal(staff.baseMonthlySalary ?? 0);
        const absenceDeduction =
          deductAbsences && baseSalary.gt(0)
            ? baseSalary
                .div(30)
                .mul(new Prisma.Decimal(daysAbsent).add(new Prisma.Decimal(daysHalf).mul(0.5)))
                .toDecimalPlaces(2)
            : new Prisma.Decimal(0);

        const earnedCommission = unsettledCommissions
          .filter((c) => c.staffUserId === staff.userId)
          .reduce((sum, c) => sum.add(c.commissionAmount), new Prisma.Decimal(0))
          .toDecimalPlaces(2);

        const grossLine = baseSalary.add(earnedCommission);
        const netLine = Prisma.Decimal.max(grossLine.sub(absenceDeduction), new Prisma.Decimal(0)).toDecimalPlaces(2);

        totalGrossPayroll = totalGrossPayroll.add(grossLine);
        totalNetPayable = totalNetPayable.add(netLine);

        const wallet = (staff.bankAccountOrWallet ?? '').toLowerCase();
        const defaultMethod = wallet.includes('easypaisa')
          ? 'EASYPAISA'
          : wallet.includes('jazzcash')
            ? 'JAZZCASH'
            : wallet.includes('iban') || wallet.includes('raast') || wallet.includes('bank')
              ? 'BANK_RAAST'
              : 'CASH';

        return {
          staffUserId: staff.userId,
          daysPresent,
          daysAbsent,
          daysHalf,
          baseSalary,
          absenceDeduction,
          earnedCommission,
          bonuses: new Prisma.Decimal(0),
          advanceOrLoanDeduction: new Prisma.Decimal(0),
          netPayable: netLine,
          paymentMethod: defaultMethod,
        };
      });

      const run = await tx.payrollRun.create({
        data: {
          businessId,
          ...(company ? { companyId: company.id } : {}),
          ...(targetStoreId ? { storeId: targetStoreId } : {}),
          periodMonth: data.periodMonth,
          status: 'DRAFT',
          deductAbsences,
          totalGrossPayroll: totalGrossPayroll.toDecimalPlaces(2),
          totalNetPayable: totalNetPayable.toDecimalPlaces(2),
          processedByUserId,
          notes: data.notes?.trim() || undefined,
          items: {
            create: preparedItems,
          },
        },
        include: {
          store: { select: { id: true, name: true, city: true } },
          processedBy: { select: { id: true, name: true } },
          items: {
            include: { staffUser: { select: { id: true, name: true, email: true } } },
          },
        },
      });

      return {
        id: run.id,
        periodMonth: run.periodMonth,
        storeId: run.storeId,
        storeName: run.store?.name ?? 'All Branches (Consolidated)',
        status: run.status,
        deductAbsences: run.deductAbsences,
        totalGrossPayroll: Number(run.totalGrossPayroll),
        totalNetPayable: Number(run.totalNetPayable),
        expenseId: run.expenseId,
        processedByName: run.processedBy?.name ?? null,
        paidAt: run.paidAt,
        notes: run.notes,
        createdAt: run.createdAt,
        items: run.items.map((item) => ({
          id: item.id,
          staffUserId: item.staffUserId,
          staffName: item.staffUser.name,
          staffEmail: item.staffUser.email,
          daysPresent: item.daysPresent,
          daysAbsent: item.daysAbsent,
          daysHalf: item.daysHalf,
          baseSalary: Number(item.baseSalary),
          absenceDeduction: Number(item.absenceDeduction),
          earnedCommission: Number(item.earnedCommission),
          bonuses: Number(item.bonuses),
          advanceOrLoanDeduction: Number(item.advanceOrLoanDeduction),
          netPayable: Number(item.netPayable),
          paymentMethod: item.paymentMethod,
          paymentRef: item.paymentRef,
        })),
      };
    });
  }

  async updatePayrollItem(
    businessId: string,
    runId: string,
    itemId: string,
    data: UpdatePayrollItemDto,
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole, 'Only Company Owners and Store Managers can edit payroll items');

    return this.prisma.$transaction(async (tx) => {
      const run = await tx.payrollRun.findFirst({
        where: { id: runId, businessId },
        include: { items: true },
      });
      if (!run) throw new NotFoundException('Payroll run not found');
      if (run.status === 'PAID') {
        throw new BadRequestException('Cannot modify a finalized & paid payroll run');
      }

      const item = run.items.find((i) => i.id === itemId);
      if (!item) throw new NotFoundException('Payroll item not found');

      const bonuses = data.bonuses !== undefined ? new Prisma.Decimal(data.bonuses) : new Prisma.Decimal(item.bonuses);
      const advanceOrLoanDeduction =
        data.advanceOrLoanDeduction !== undefined
          ? new Prisma.Decimal(data.advanceOrLoanDeduction)
          : new Prisma.Decimal(item.advanceOrLoanDeduction);

      const grossLine = new Prisma.Decimal(item.baseSalary).add(item.earnedCommission).add(bonuses);
      const netPayable = Prisma.Decimal.max(
        grossLine.sub(item.absenceDeduction).sub(advanceOrLoanDeduction),
        new Prisma.Decimal(0),
      ).toDecimalPlaces(2);

      const updatedItem = await tx.payrollRunItem.update({
        where: { id: item.id },
        data: {
          bonuses,
          advanceOrLoanDeduction,
          netPayable,
          ...(data.paymentMethod ? { paymentMethod: data.paymentMethod } : {}),
          ...(data.paymentRef !== undefined ? { paymentRef: data.paymentRef.trim() || null } : {}),
        },
        include: { staffUser: { select: { id: true, name: true, email: true } } },
      });

      const refreshedItems = await tx.payrollRunItem.findMany({ where: { payrollRunId: run.id } });
      const totalGrossPayroll = refreshedItems.reduce(
        (acc, i) => acc.add(i.baseSalary).add(i.earnedCommission).add(i.bonuses),
        new Prisma.Decimal(0),
      );
      const totalNetPayable = refreshedItems.reduce((acc, i) => acc.add(i.netPayable), new Prisma.Decimal(0));

      await tx.payrollRun.update({
        where: { id: run.id },
        data: {
          totalGrossPayroll: totalGrossPayroll.toDecimalPlaces(2),
          totalNetPayable: totalNetPayable.toDecimalPlaces(2),
        },
      });

      return {
        item: {
          ...updatedItem,
          staffName: updatedItem.staffUser.name,
          baseSalary: Number(updatedItem.baseSalary),
          absenceDeduction: Number(updatedItem.absenceDeduction),
          earnedCommission: Number(updatedItem.earnedCommission),
          bonuses: Number(updatedItem.bonuses),
          advanceOrLoanDeduction: Number(updatedItem.advanceOrLoanDeduction),
          netPayable: Number(updatedItem.netPayable),
        },
        totalGrossPayroll: totalGrossPayroll.toNumber(),
        totalNetPayable: totalNetPayable.toNumber(),
      };
    });
  }

  async markPayrollPaid(
    businessId: string,
    runId: string,
    actorUserId: string,
    data: MarkPayrollPaidDto = {},
    scope?: { companyId?: string; storeId?: string; storeRole?: string },
  ) {
    this.assertManagerOrOwner(scope?.storeRole, 'Only Company Owners and Store Managers can finalize payroll');
    const company = await this.resolveCompany(businessId, scope?.companyId);

    if (company?.planTier === 'TRIAL') {
      throw new ForbiddenException('Upgrade from the 3-Day Free Trial to finalize and post monthly payroll');
    }

    return this.prisma.$transaction(async (tx) => {
      const run = await tx.payrollRun.findFirst({
        where: { id: runId, businessId },
        include: {
          items: { include: { staffUser: { select: { id: true, name: true, email: true } } } },
          store: { select: { id: true, name: true } },
        },
      });

      if (!run) throw new NotFoundException('Payroll run not found');
      if (run.status === 'PAID') {
        throw new ConflictException('This payroll run has already been marked as PAID');
      }

      const { start, end } = getMonthDateBounds(run.periodMonth);

      // 1. Lock all unsettled CommissionLedger rows for each staff item in this period so they cannot be double-paid
      for (const item of run.items) {
        await tx.commissionLedger.updateMany({
          where: {
            businessId,
            staffUserId: item.staffUserId,
            payrollRunItemId: null,
            createdAt: { gte: start, lte: end },
          },
          data: {
            payrollRunItemId: item.id,
          },
        });
      }

      // 2. Automatically record a single "Staff Salaries & Wages" Expense entry in /expenses (updates P&L)
      let salaryCategory =
        typeof tx.expenseCategory?.findFirst === 'function'
          ? await tx.expenseCategory.findFirst({
              where: { businessId, name: 'Staff Salaries & Wages' },
            })
          : null;
      if (!salaryCategory && typeof tx.expenseCategory?.create === 'function') {
        salaryCategory = await tx.expenseCategory.create({
          data: {
            businessId,
            ...(company ? { companyId: company.id } : {}),
            name: 'Staff Salaries & Wages',
            isSystem: true,
          },
        });
      }

      const paidAt = new Date();
      const totalNetPayable = new Prisma.Decimal(run.totalNetPayable);
      const expenseTitle = `Staff Payroll (${run.periodMonth}) — ${run.store?.name ?? 'All Branches'} (${run.items.length} staff)`;
      const expense = await tx.expense.create({
        data: {
          businessId,
          ...(company ? { companyId: company.id } : {}),
          ...(run.storeId ? { storeId: run.storeId } : scope?.storeId ? { storeId: scope.storeId } : {}),
          ...(salaryCategory ? { categoryId: salaryCategory.id } : {}),
          category: 'Staff Salaries & Wages',
          title: expenseTitle,
          description: expenseTitle,
          amount: totalNetPayable,
          taxAmount: new Prisma.Decimal(0),
          paymentMethod: data.expensePaymentMethod || 'BANK_RAAST',
          vendorName: 'Staff Payroll',
          referenceNumber: `PAYROLL-${run.periodMonth}`,
          expenseDate: paidAt,
          recordedByUserId: actorUserId,
          notes: data.notes?.trim() || `Auto-posted from Payroll Run ${run.periodMonth}`,
        },
      });

      const finalized = await tx.payrollRun.update({
        where: { id: run.id },
        data: {
          status: 'PAID',
          paidAt,
          expenseId: expense.id,
          processedByUserId: actorUserId,
          ...(data.notes ? { notes: data.notes.trim() } : {}),
        },
        include: {
          store: { select: { id: true, name: true, city: true } },
          processedBy: { select: { id: true, name: true } },
          items: { include: { staffUser: { select: { id: true, name: true, email: true } } } },
        },
      });

      return {
        id: finalized.id,
        periodMonth: finalized.periodMonth,
        status: finalized.status,
        totalGrossPayroll: Number(finalized.totalGrossPayroll),
        totalNetPayable: Number(finalized.totalNetPayable),
        expenseId: finalized.expenseId,
        paidAt: finalized.paidAt,
        expense: {
          id: expense.id,
          title: expense.title,
          amount: Number(expense.amount),
          category: expense.category,
        },
        items: finalized.items.map((item) => ({
          id: item.id,
          staffUserId: item.staffUserId,
          staffName: item.staffUser.name,
          staffEmail: item.staffUser.email,
          daysPresent: item.daysPresent,
          daysAbsent: item.daysAbsent,
          daysHalf: item.daysHalf,
          baseSalary: Number(item.baseSalary),
          absenceDeduction: Number(item.absenceDeduction),
          earnedCommission: Number(item.earnedCommission),
          bonuses: Number(item.bonuses),
          advanceOrLoanDeduction: Number(item.advanceOrLoanDeduction),
          netPayable: Number(item.netPayable),
          paymentMethod: item.paymentMethod,
          paymentRef: item.paymentRef,
        })),
      };
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('employees')
export class EmployeesController {
  constructor(private readonly service: EmployeesService) {}

  @Get('overview')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  overview(@Req() req: ScopedRequest) {
    return this.service.overview(req.tenant.id);
  }

  @Get('shifts')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listShifts(@Req() req: ScopedRequest) {
    return this.service.listShifts(req.tenant.id);
  }

  @Post('shifts/clock-in')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  clockIn(@Req() req: ScopedRequest, @Body() body: ClockInDto) {
    return this.service.clockIn(req.tenant.id, req.user.id, body);
  }

  @Post('shifts/:id/clock-out')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  clockOut(@Req() req: ScopedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: ClockOutDto) {
    return this.service.clockOut(req.tenant.id, id, body);
  }

  @Get('drawers')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listDrawers(@Req() req: ScopedRequest) {
    return this.service.listDrawers(req.tenant.id);
  }

  @Post('drawers/open')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  openDrawer(@Req() req: ScopedRequest, @Body() body: OpenDrawerDto) {
    return this.service.openDrawer(req.tenant.id, req.user.id, body);
  }

  @Post('drawers/:id/close')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  closeDrawer(@Req() req: ScopedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: CloseDrawerDto) {
    return this.service.closeDrawer(req.tenant.id, id, body);
  }

  // ── Staff Compensation, Attendance, Commissions & Payroll Endpoints ──

  @Get('staff-profiles')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listStaffProfiles(@Req() req: ScopedRequest, @Query('storeId') storeId?: string) {
    return this.service.listStaffProfiles(
      req.tenant.id,
      { companyId: req.activeCompanyId, storeId: req.activeStoreId, storeRole: req.storeUser?.role },
      storeId,
    );
  }

  @Patch('staff-profiles/:storeUserId')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  updateStaffProfile(
    @Req() req: ScopedRequest,
    @Param('storeUserId', ParseUUIDPipe) storeUserId: string,
    @Body() body: UpdateStaffProfileDto,
  ) {
    return this.service.updateStaffProfile(req.tenant.id, storeUserId, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Get('my-summary')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  getMySummary(@Req() req: ScopedRequest, @Query('month') month?: string) {
    return this.service.getMySummary(req.tenant.id, req.user.id, month, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Get('attendance')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listAttendance(
    @Req() req: ScopedRequest,
    @Query('month') month?: string,
    @Query('storeId') storeId?: string,
  ) {
    return this.service.listAttendance(req.tenant.id, req.user.id, month, storeId, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('attendance/punch')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  punchAttendance(@Req() req: ScopedRequest, @Body() body: PunchAttendanceDto) {
    return this.service.punchAttendance(req.tenant.id, req.user.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Patch('attendance/manual')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  manualAttendance(@Req() req: ScopedRequest, @Body() body: ManualAttendanceDto) {
    return this.service.manualAttendance(req.tenant.id, req.user.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Get('commissions')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  getCommissions(
    @Req() req: ScopedRequest,
    @Query('month') month?: string,
    @Query('storeId') storeId?: string,
  ) {
    return this.service.getCommissionsOverview(req.tenant.id, month, storeId, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Get('payroll-runs')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listPayrollRuns(@Req() req: ScopedRequest, @Query('storeId') storeId?: string) {
    return this.service.listPayrollRuns(req.tenant.id, storeId, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('payroll-runs/generate')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  generatePayrollRun(@Req() req: ScopedRequest, @Body() body: GeneratePayrollRunDto) {
    return this.service.generatePayrollRun(req.tenant.id, req.user.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Patch('payroll-runs/:runId/items/:itemId')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  updatePayrollItem(
    @Req() req: ScopedRequest,
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: UpdatePayrollItemDto,
  ) {
    return this.service.updatePayrollItem(req.tenant.id, runId, itemId, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }

  @Post('payroll-runs/:runId/mark-paid')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  markPayrollPaid(
    @Req() req: ScopedRequest,
    @Param('runId', ParseUUIDPipe) runId: string,
    @Body() body: MarkPayrollPaidDto,
  ) {
    return this.service.markPayrollPaid(req.tenant.id, runId, req.user.id, body, {
      companyId: req.activeCompanyId,
      storeId: req.activeStoreId,
      storeRole: req.storeUser?.role,
    });
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [EmployeesController],
  providers: [EmployeesService],
  exports: [EmployeesService],
})
export class EmployeesModule {}
