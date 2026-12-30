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
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import argon2 from 'argon2';
import { IsArray, IsBoolean, IsIn, IsOptional, IsString, Matches, MinLength, ValidateIf } from 'class-validator';
import { resolveEffectiveCompanySubscription } from '../../common/constants/plan-tiers';
import { Roles } from '../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../common/guards/tenant-membership.guard';
import { AppPrismaService } from '../../common/services/prisma.service';
import { hashManagerPin } from '../../common/utils/pin-hash';
import { DatabaseModule } from '../../database/database.module';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';

export class CreateStaffIdDto {
  @IsString() @MinLength(2) name!: string;
  @IsString() @MinLength(3) email!: string;
  @IsString() @MinLength(6) password!: string;
  @IsIn(['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON']) role!: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
  @IsOptional() @IsString() storeStaffCode?: string;
  @IsOptional() @Matches(/^\d{4}$/, { message: 'PIN must be exactly 4 digits' }) pinCode?: string;
}

export class UpdateStaffIdDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() storeStaffCode?: string;
  @IsOptional() @IsIn(['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON']) role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
  @IsOptional() @IsString() @MinLength(6) newPassword?: string;
  @IsOptional() @Matches(/^\d{4}$/, { message: 'PIN must be exactly 4 digits' }) newPinCode?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CreateStoreDto {
  @IsString() @MinLength(2) name!: string;
  @IsString() @MinLength(2) city!: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() registerNumber?: string;
}

export class UpdateStoreDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() @MinLength(2) city?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() registerNumber?: string;
}

export class UpdateStoreBrandingDto {
  @IsOptional() @IsString() displayName?: string;
  @IsOptional() @IsString() tagline?: string;
  @IsOptional() @IsString() logoUrl?: string | null;
  @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'primaryColor must be a 6-digit hex color (e.g. #11284B)' }) primaryColor?: string;
  @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'accentColor must be a 6-digit hex color (e.g. #059669)' }) accentColor?: string;
  @IsOptional()
  @IsIn(['CLASSIC_NAVY', 'ROYAL_GOLD', 'EMERALD_MART', 'CRIMSON_RETAIL', 'MODERN_SLATE', 'DARK_PRO'])
  themePreset?: string;
  @IsOptional() @IsBoolean() showPoweredByDharix?: boolean;
}

const ALL_RECEIPT_TEMPLATE_IDS = [
  // 15 New Dharix Invoice & Receipt Templates
  'DHARIX_DEFAULT_80MM',
  'MODERN_CARD_80MM',
  'ELECTRONICS_PRO_80MM',
  'SUPERMART_FAST_80MM',
  'FBR_FISCAL_80MM',
  'KHATA_LEDGER_80MM',
  'MONO_INK_SAVER_80MM',
  'MINI_EXPRESS_58MM',
  'MINI_MOBILE_58MM',
  'MINI_ULTRA_58MM',
  'A4_CORPORATE_CLASSIC',
  'A4_MODERN_ACCENT',
  'A4_ELECTRONICS_WARRANTY',
  'A4_WHOLESALE_KHATA',
  'A5_HALF_PAGE_SLIP',
  // Legacy template IDs (backward compatible)
  'THERMAL_COMPACT_80MM',
  'THERMAL_DETAILED_80MM',
  'THERMAL_MINI_58MM',
  'A4_CORPORATE_INVOICE',
  'A4_MODERN_GST_INVOICE',
] as const;

export class UpdateStoreReceiptConfigDto {
  @IsOptional() @IsIn(ALL_RECEIPT_TEMPLATE_IDS) templateId?: string;
  @IsOptional() @IsIn(ALL_RECEIPT_TEMPLATE_IDS) selectedTemplateId?: string;
  @IsOptional() @IsIn(['58mm', '80mm', 'A4', 'A5']) paperWidth?: string;
  @IsOptional() @IsIn(['58mm', '80mm', 'A4', 'A5']) paperSize?: string;
  @IsOptional() @IsString() invoiceTitle?: string;
  @IsOptional() @IsIn(['CENTERED_LOGO', 'LEFT_ALIGNED_PRO', 'BOXED_HEADER']) headerStyle?: string;
  @IsOptional() @IsBoolean() showStoreLogo?: boolean;
  @IsOptional() @IsBoolean() showStoreAddressAndPhone?: boolean;
  @IsOptional() @IsBoolean() showNtnStrn?: boolean;
  @IsOptional() @IsBoolean() showRegisterAndCashier?: boolean;
  @IsOptional() @IsBoolean() showSalesperson?: boolean;
  @IsOptional() @IsBoolean() showCashierAndSalesperson?: boolean;
  @IsOptional() @IsBoolean() showCustomerInfo?: boolean;
  @IsOptional() @IsBoolean() showCustomerAndKhataBalance?: boolean;
  @IsOptional() @IsBoolean() showLoyaltyPoints?: boolean;
  @IsOptional() @IsBoolean() showItemSku?: boolean;
  @IsOptional() @IsBoolean() showImeiSerials?: boolean;
  @IsOptional() @IsBoolean() showTaxBreakdownTable?: boolean;
  @IsOptional() @IsBoolean() showPaymentBreakdown?: boolean;
  @IsOptional() @IsBoolean() enableDigitalInvoiceQr?: boolean;
  @IsOptional() @IsBoolean() showPaymentQrCode?: boolean;
  @IsOptional() @IsBoolean() showInvoiceBarcode?: boolean;
  @IsOptional() @IsBoolean() fbrIntegrationEnabled?: boolean;
  @IsOptional() @IsBoolean() showFbrFiscalBlock?: boolean;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() fbrPosId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() ntnNumber?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() strnNumber?: string | null;
  @IsOptional() @IsIn(['SANDBOX', 'PRODUCTION']) fbrEnvironment?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() fbrApiEndpoint?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() fbrApiToken?: string | null;
  @IsOptional() @IsBoolean() showPoweredByFooter?: boolean;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() customHeaderNote?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() customFooterPolicy?: string | null;
  @IsOptional() @IsArray() @IsString({ each: true }) termsAndConditions?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) termsClausesJson?: string[];
  @IsOptional() @IsIn(['COMPACT', 'NORMAL', 'LARGE']) fontScale?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptBusinessName?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptTagline?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptAddress?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptPhone?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptEmail?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptWebsite?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptNtn?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptStrn?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptFooterNote?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() receiptReturnPolicy?: string | null;
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'receiptAccentColor must be a 6-digit hex color (e.g. #0B1E3B)' })
  receiptAccentColor?: string | null;
  @IsOptional() @IsBoolean() receiptShowLogo?: boolean;
  @IsOptional() @IsBoolean() receiptShowCashier?: boolean;
  @IsOptional() @IsBoolean() receiptShowSalesperson?: boolean;
  @IsOptional() @IsBoolean() receiptShowCustomer?: boolean;
  @IsOptional() @IsBoolean() receiptShowTaxBreakdown?: boolean;
  @IsOptional() @IsBoolean() receiptShowKhataSummary?: boolean;
  @IsOptional() @IsBoolean() receiptShowImeiSerial?: boolean;
}

const DEFAULT_RECEIPT_CONFIG = {
  templateId: 'DHARIX_DEFAULT_80MM',
  selectedTemplateId: 'DHARIX_DEFAULT_80MM',
  paperWidth: '80mm',
  paperSize: '80mm',
  invoiceTitle: 'SALES INVOICE',
  headerStyle: 'CENTERED_LOGO',
  showStoreLogo: true,
  showStoreAddressAndPhone: true,
  showNtnStrn: true,
  showRegisterAndCashier: true,
  showSalesperson: true,
  showCashierAndSalesperson: true,
  showCustomerInfo: true,
  showCustomerAndKhataBalance: true,
  showLoyaltyPoints: true,
  showItemSku: true,
  showImeiSerials: true,
  showTaxBreakdownTable: true,
  showPaymentBreakdown: true,
  enableDigitalInvoiceQr: true,
  showPaymentQrCode: true,
  showInvoiceBarcode: true,
  fbrIntegrationEnabled: false,
  showFbrFiscalBlock: false,
  fbrPosId: null as string | null,
  ntnNumber: null as string | null,
  strnNumber: null as string | null,
  fbrEnvironment: 'SANDBOX',
  fbrApiEndpoint: null as string | null,
  fbrApiToken: null as string | null,
  showPoweredByFooter: true,
  customHeaderNote: null as string | null,
  customFooterPolicy: '7-Day Warranty on Box-Packed Items. No Cash Refund without Original Receipt.',
  termsClausesJson: [
    'Goods sold can be exchanged within 7 days in unused condition with original receipt.',
    'Scan the Digital E-Receipt QR code anytime to verify or save a copy of this invoice.',
  ],
  fontScale: 'NORMAL',
  receiptBusinessName: null as string | null,
  receiptTagline: null as string | null,
  receiptAddress: null as string | null,
  receiptPhone: null as string | null,
  receiptEmail: null as string | null,
  receiptWebsite: null as string | null,
  receiptNtn: null as string | null,
  receiptStrn: null as string | null,
  receiptFooterNote: null as string | null,
  receiptReturnPolicy: null as string | null,
  receiptAccentColor: '#0B1E3B',
  receiptShowLogo: true,
  receiptShowCashier: true,
  receiptShowSalesperson: true,
  receiptShowCustomer: true,
  receiptShowTaxBreakdown: true,
  receiptShowKhataSummary: true,
  receiptShowImeiSerial: true,
};

type ScopedReq = {
  activeCompanyId?: string;
  activeStoreId?: string;
  user: { id: string; isSuperAdmin?: boolean; isDharixManager?: boolean };
  storeUser?: { role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON'; storeId?: string | null } | null;
};

@Injectable()
export class StoresService {
  constructor(private readonly prisma: AppPrismaService) {}

  private assertCanCustomizeStore(
    storeId: string,
    scope?: { storeRole?: string; assignedStoreId?: string | null; isSuperAdmin?: boolean; isDharixManager?: boolean },
  ) {
    if (scope?.isSuperAdmin || scope?.isDharixManager) return;
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }
    if (scope?.storeRole === 'STORE_MANAGER' && scope.assignedStoreId && scope.assignedStoreId !== storeId) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Company Owner or Dharix Manager to request permission.',
      });
    }
  }

  private async hasFullStaffIdAuthority(
    companyId: string,
    actorUserId: string,
    scope?: { storeRole?: string; isSuperAdmin?: boolean; isDharixManager?: boolean },
  ): Promise<boolean> {
    if (scope?.isSuperAdmin || scope?.storeRole === 'COMPANY_OWNER') return true;
    if (scope?.isDharixManager) {
      const assignment = await this.prisma.managerCompanyAssignment.findUnique({
        where: { dharixManagerUserId_companyId: { dharixManagerUserId: actorUserId, companyId } },
      });
      return Boolean(assignment);
    }
    return false;
  }

  async listStoreStaffIds(
    companyId: string,
    storeId: string,
    actorUserId: string,
    scope?: { storeRole?: string; assignedStoreId?: string | null; isSuperAdmin?: boolean; isDharixManager?: boolean },
  ) {
    if (scope?.storeRole === 'SALESPERSON' && !scope.isSuperAdmin && !scope.isDharixManager) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }
    const store = await this.prisma.store.findFirst({
      where: { id: storeId, companyId, isActive: true },
    });
    if (!store) throw new NotFoundException('Store branch not found');

    const fullAuthority = await this.hasFullStaffIdAuthority(companyId, actorUserId, scope);
    const staff = await this.prisma.storeUser.findMany({
      where: {
        companyId,
        role: { in: ['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'] },
        user: { isSuperAdmin: false, isDharixManager: false },
        OR: [{ storeId: store.id }, { storeId: null }],
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      include: {
        user: { select: { id: true, name: true, email: true, isActive: true, lastLoginAt: true } },
        store: { select: { id: true, name: true, city: true } },
      },
    });

    return {
      store: { id: store.id, name: store.displayName || store.name, city: store.city },
      canEditAllIds: fullAuthority,
      canEditSalespersonIds: fullAuthority || scope?.storeRole === 'STORE_MANAGER',
      staff: staff.map((su) => ({
        id: su.id,
        userId: su.userId,
        storeId: su.storeId,
        storeName: su.store?.name ?? 'All Branches',
        role: su.role,
        storeStaffCode: su.storeStaffCode,
        hasPin: Boolean(su.pinCode),
        isActive: su.isActive && su.user.isActive,
        name: su.user.name,
        email: su.user.email,
        lastLoginAt: su.user.lastLoginAt,
        canEdit: fullAuthority || (scope?.storeRole === 'STORE_MANAGER' && su.role === 'SALESPERSON'),
      })),
    };
  }

  async createStoreStaffId(
    companyId: string,
    storeId: string,
    actorUserId: string,
    data: CreateStaffIdDto,
    scope?: { storeRole?: string; assignedStoreId?: string | null; isSuperAdmin?: boolean; isDharixManager?: boolean },
  ) {
    if (scope?.storeRole === 'SALESPERSON' && !scope.isSuperAdmin && !scope.isDharixManager) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }
    const fullAuthority = await this.hasFullStaffIdAuthority(companyId, actorUserId, scope);
    if (!fullAuthority) {
      if (scope?.storeRole !== 'STORE_MANAGER' || data.role !== 'SALESPERSON') {
        throw new ForbiddenException({
          code: 'ACCESS_NOT_GRANTED',
          message: 'Access not granted for this user. Only Company Owner, Dharix Manager, or Super Admin can create Owner or Manager IDs.',
        });
      }
      if (scope.assignedStoreId && scope.assignedStoreId !== storeId) {
        throw new ForbiddenException({
          code: 'ACCESS_NOT_GRANTED',
          message: 'Access not granted for this user. Store Managers can only manage staff for their assigned branch.',
        });
      }
    }

    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company || !company.businessId) throw new NotFoundException('Company not found');

    const store = await this.prisma.store.findFirst({ where: { id: storeId, companyId, isActive: true } });
    if (!store) throw new NotFoundException('Store branch not found');

    const cleanEmail = data.email.trim().toLowerCase();
    const existingEmail = await this.prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existingEmail) {
      throw new ConflictException(`An account with email "${cleanEmail}" already exists`);
    }

    const prefix = data.role === 'COMPANY_OWNER' ? 'OWN' : data.role === 'STORE_MANAGER' ? 'MGR' : 'SLS';
    const existingCount = await this.prisma.storeUser.count({ where: { companyId, role: data.role } });
    const staffCode = (data.storeStaffCode?.trim().toUpperCase() || `${prefix}-${String(existingCount + 1).padStart(3, '0')}`);

    const duplicateCode = await this.prisma.storeUser.findFirst({
      where: { companyId, storeStaffCode: { equals: staffCode, mode: 'insensitive' } },
    });
    if (duplicateCode) {
      throw new ConflictException(`Staff ID "${staffCode}" is already assigned in this company`);
    }

    const legacyRoleName =
      data.role === 'COMPANY_OWNER' ? 'OWNER' : data.role === 'STORE_MANAGER' ? 'STORE_MANAGER' : 'CASHIER';
    let roleRecord = await this.prisma.role.findFirst({
      where: { businessId: company.businessId, name: { equals: legacyRoleName, mode: 'insensitive' } },
    });
    if (!roleRecord) {
      roleRecord = await this.prisma.role.create({
        data: { businessId: company.businessId, name: legacyRoleName, isSystem: true, permissions: {} },
      });
    }

    const passwordHash = await argon2.hash(data.password, { secret: Buffer.from(process.env.ARGON2_SECRET || '') });

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: cleanEmail, name: data.name.trim(), passwordHash, isActive: true },
      });
      await tx.businessMembership.create({
        data: { userId: user.id, businessId: company.businessId!, roleId: roleRecord!.id, isActive: true },
      });
      const storeUser = await tx.storeUser.create({
        data: {
          userId: user.id,
          companyId,
          storeId: data.role === 'COMPANY_OWNER' ? null : store.id,
          role: data.role,
          storeStaffCode: staffCode,
          pinCode: data.pinCode ? hashManagerPin(data.pinCode) : null,
          isActive: true,
        },
      });
      return {
        id: storeUser.id,
        userId: user.id,
        name: user.name,
        email: user.email,
        role: storeUser.role,
        storeStaffCode: storeUser.storeStaffCode,
        storeId: storeUser.storeId,
      };
    });
  }

  async updateStoreStaffId(
    companyId: string,
    storeId: string,
    storeUserId: string,
    actorUserId: string,
    data: UpdateStaffIdDto,
    scope?: { storeRole?: string; assignedStoreId?: string | null; isSuperAdmin?: boolean; isDharixManager?: boolean },
  ) {
    if (scope?.storeRole === 'SALESPERSON' && !scope.isSuperAdmin && !scope.isDharixManager) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }

    const target = await this.prisma.storeUser.findFirst({
      where: { id: storeUserId, companyId },
      include: { user: true },
    });
    if (!target) throw new NotFoundException('Staff ID record not found');

    const fullAuthority = await this.hasFullStaffIdAuthority(companyId, actorUserId, scope);
    if (!fullAuthority) {
      // STORE_MANAGER cannot modify Owner ID, Manager ID, own privileges, or promote anyone above SALESPERSON
      if (
        scope?.storeRole !== 'STORE_MANAGER' ||
        target.role !== 'SALESPERSON' ||
        target.userId === actorUserId ||
        (data.role && data.role !== 'SALESPERSON')
      ) {
        throw new ForbiddenException({
          code: 'ACCESS_NOT_GRANTED',
          message:
            'Access not granted for this user. Only Company Owner, assigned Dharix Manager, or Super Admin can modify Owner/Manager IDs or role privileges.',
        });
      }
      if (scope.assignedStoreId && target.storeId && target.storeId !== scope.assignedStoreId) {
        throw new ForbiddenException({
          code: 'ACCESS_NOT_GRANTED',
          message: 'Access not granted for this user. Contact the Company Owner or Dharix Manager to request permission.',
        });
      }
    }

    const nextCode = data.storeStaffCode?.trim().toUpperCase();
    if (nextCode && nextCode !== target.storeStaffCode?.toUpperCase()) {
      const clash = await this.prisma.storeUser.findFirst({
        where: { companyId, storeStaffCode: { equals: nextCode, mode: 'insensitive' }, NOT: { id: target.id } },
      });
      if (clash) throw new ConflictException(`Staff ID "${nextCode}" is already in use`);
    }

    const passwordHash = data.newPassword
      ? await argon2.hash(data.newPassword, { secret: Buffer.from(process.env.ARGON2_SECRET || '') })
      : undefined;

    await this.prisma.$transaction(async (tx) => {
      if (data.name || passwordHash || data.isActive !== undefined) {
        await tx.user.update({
          where: { id: target.userId },
          data: {
            ...(data.name?.trim() ? { name: data.name.trim() } : {}),
            ...(passwordHash ? { passwordHash } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          },
        });
      }
      await tx.storeUser.update({
        where: { id: target.id },
        data: {
          ...(nextCode ? { storeStaffCode: nextCode } : {}),
          ...(data.role ? { role: data.role } : {}),
          ...(data.newPinCode ? { pinCode: hashManagerPin(data.newPinCode) } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });
    });

    return { success: true, storeUserId: target.id, storeStaffCode: nextCode || target.storeStaffCode };
  }

  async listStores(companyId: string, userId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        stores: {
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
          include: {
            receiptConfig: true,
            _count: {
              select: { storeUsers: true, products: true, sales: true },
            },
          },
        },
      },
    });

    if (!company) {
      throw new NotFoundException('Company not found');
    }

    const storeUser = await this.prisma.storeUser.findUnique({
      where: { userId_companyId: { userId, companyId } },
    });

    const accessibleStores =
      storeUser && storeUser.role !== 'COMPANY_OWNER' && storeUser.storeId
        ? company.stores.filter((s) => s.id === storeUser.storeId)
        : company.stores;

    const effective = resolveEffectiveCompanySubscription(company);
    const multiBranchAllowed =
      effective.isCustom
        ? Boolean(effective.featureFlags.multiBranch || effective.maxStores === null || effective.maxStores > 1)
        : company.planTier !== 'TRIAL';

    return {
      company: {
        id: company.id,
        name: company.name,
        planTier: company.planTier,
        planName: effective.planName,
        isCustom: effective.isCustom,
        customPlanName: effective.customPlanName,
        subscriptionStatus: company.subscriptionStatus,
        trialEndsAt: company.trialEndsAt,
        maxStores: effective.maxStores,
        maxUsersPerStore: effective.maxUsersPerStore,
        featureFlags: effective.featureFlags,
      },
      stores: accessibleStores,
      canAddStore:
        (!storeUser || storeUser.role === 'COMPANY_OWNER') &&
        multiBranchAllowed &&
        (effective.maxStores === null || company.stores.length < effective.maxStores),
    };
  }

  async createStore(companyId: string, userId: string, data: CreateStoreDto) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        stores: { where: { isActive: true } },
      },
    });

    if (!company) {
      throw new NotFoundException('Company not found');
    }

    const storeUser = await this.prisma.storeUser.findUnique({
      where: { userId_companyId: { userId, companyId } },
    });

    if (storeUser && storeUser.role !== 'COMPANY_OWNER') {
      throw new ForbiddenException('Only the Company Owner can create new stores/branches');
    }

    const effective = resolveEffectiveCompanySubscription(company);
    const multiBranchAllowed = effective.isCustom
      ? Boolean(effective.featureFlags.multiBranch || effective.maxStores === null || effective.maxStores > 1)
      : company.planTier !== 'TRIAL';

    if (!multiBranchAllowed) {
      throw new ForbiddenException(
        effective.isCustom
          ? `Multi-branch creation is disabled on your custom plan (${effective.planName}). Contact Dharix support to enable multi-branch.`
          : 'Multi-branch creation is locked during the 3-day free trial. Upgrade to Pro or Enterprise to add branches.',
      );
    }

    const effectiveMaxStores = effective.maxStores;

    if (effectiveMaxStores !== null && company.stores.length >= effectiveMaxStores) {
      throw new ForbiddenException(
        `Branch limit reached (${company.stores.length}/${effectiveMaxStores} stores on ${effective.planName}). Upgrade your plan to add more locations.`,
      );
    }

    const nextRegister = data.registerNumber?.trim() || `Register #${company.stores.length + 1}`;

    return this.prisma.store.create({
      data: {
        companyId: company.id,
        name: data.name.trim(),
        displayName: data.name.trim(),
        city: data.city.trim(),
        address: data.address?.trim() || undefined,
        phone: data.phone?.trim() || undefined,
        registerNumber: nextRegister,
        isActive: true,
        receiptConfig: {
          create: { ...DEFAULT_RECEIPT_CONFIG },
        },
      },
      include: { receiptConfig: true },
    });
  }

  async updateStore(companyId: string, storeId: string, data: UpdateStoreDto) {
    const store = await this.prisma.store.findFirst({
      where: { id: storeId, companyId, isActive: true },
    });

    if (!store) {
      throw new NotFoundException('Store branch not found');
    }

    return this.prisma.store.update({
      where: { id: store.id },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.city ? { city: data.city.trim() } : {}),
        ...(data.address !== undefined ? { address: data.address.trim() || null } : {}),
        ...(data.phone !== undefined ? { phone: data.phone.trim() || null } : {}),
        ...(data.registerNumber ? { registerNumber: data.registerNumber.trim() } : {}),
      },
    });
  }

  async updateBranding(
    companyId: string,
    storeId: string,
    data: UpdateStoreBrandingDto,
    scope?: { storeRole?: string; assignedStoreId?: string | null; isSuperAdmin?: boolean },
  ) {
    this.assertCanCustomizeStore(storeId, scope);

    const store = await this.prisma.store.findFirst({
      where: { id: storeId, companyId, isActive: true },
    });
    if (!store) throw new NotFoundException('Store branch not found');

    if (data.logoUrl && data.logoUrl.length > 3_200_000) {
      throw new BadRequestException('Store logo exceeds the 2MB image upload limit');
    }

    return this.prisma.store.update({
      where: { id: store.id },
      data: {
        ...(data.displayName !== undefined ? { displayName: data.displayName.trim() || store.name } : {}),
        ...(data.tagline !== undefined ? { tagline: data.tagline.trim() || null } : {}),
        ...(data.logoUrl !== undefined ? { logoUrl: data.logoUrl || null } : {}),
        ...(data.primaryColor ? { primaryColor: data.primaryColor } : {}),
        ...(data.accentColor ? { accentColor: data.accentColor } : {}),
        ...(data.themePreset ? { themePreset: data.themePreset } : {}),
        ...(data.showPoweredByDharix !== undefined ? { showPoweredByDharix: data.showPoweredByDharix } : {}),
      },
      include: { receiptConfig: true },
    });
  }

  async getReceiptConfig(companyId: string, storeId: string) {
    const store = await this.prisma.store.findFirst({
      where: { id: storeId, companyId, isActive: true },
      include: { receiptConfig: true },
    });
    if (!store) throw new NotFoundException('Store branch not found');

    if (store.receiptConfig) {
      return store.receiptConfig;
    }

    return this.prisma.storeReceiptConfig.create({
      data: {
        storeId: store.id,
        ...DEFAULT_RECEIPT_CONFIG,
      },
    });
  }

  async updateReceiptConfig(
    companyId: string,
    storeId: string,
    data: UpdateStoreReceiptConfigDto,
    scope?: { storeRole?: string; assignedStoreId?: string | null; isSuperAdmin?: boolean },
  ) {
    this.assertCanCustomizeStore(storeId, scope);

    const store = await this.prisma.store.findFirst({
      where: { id: storeId, companyId, isActive: true },
    });
    if (!store) throw new NotFoundException('Store branch not found');

    const resolvedTemplateId = data.selectedTemplateId ?? data.templateId;
    const resolvedPaperSize = data.paperSize ?? data.paperWidth;
    const resolvedDigitalQr = data.enableDigitalInvoiceQr ?? data.showPaymentQrCode;
    const rawClauses = data.termsAndConditions ?? data.termsClausesJson;
    const cleanedClauses =
      rawClauses !== undefined ? rawClauses.map((c) => c.trim()).filter(Boolean) : undefined;
    const { termsAndConditions: _omitTerms, customFooterPolicy: _omitFooterPolicy, ...prismaData } = data;

    const cleanNullable = (val: string | null | undefined): string | null | undefined => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    };

    const resolvedShowLogo = data.receiptShowLogo ?? data.showStoreLogo;
    const resolvedShowCashier = data.receiptShowCashier ?? data.showRegisterAndCashier;
    const resolvedShowSalesperson = data.receiptShowSalesperson ?? data.showSalesperson;
    const resolvedShowCustomer = data.receiptShowCustomer ?? data.showCustomerInfo;
    const resolvedShowTaxBreakdown = data.receiptShowTaxBreakdown ?? data.showTaxBreakdownTable;
    const resolvedShowKhataSummary = data.receiptShowKhataSummary ?? data.showCustomerAndKhataBalance;
    const resolvedShowImeiSerial = data.receiptShowImeiSerial ?? data.showImeiSerials;

    const resolvedReceiptNtn = cleanNullable(data.receiptNtn);
    const resolvedReceiptStrn = cleanNullable(data.receiptStrn);
    const resolvedNtnNumber = data.ntnNumber !== undefined ? cleanNullable(data.ntnNumber) : resolvedReceiptNtn;
    const resolvedStrnNumber = data.strnNumber !== undefined ? cleanNullable(data.strnNumber) : resolvedReceiptStrn;
    const resolvedAccentColor =
      data.receiptAccentColor !== undefined
        ? cleanNullable(data.receiptAccentColor) || '#0B1E3B'
        : undefined;

    const saved = await this.prisma.storeReceiptConfig.upsert({
      where: { storeId: store.id },
      create: {
        storeId: store.id,
        ...DEFAULT_RECEIPT_CONFIG,
        ...prismaData,
        ...(resolvedTemplateId ? { templateId: resolvedTemplateId, selectedTemplateId: resolvedTemplateId } : {}),
        ...(resolvedPaperSize ? { paperWidth: resolvedPaperSize, paperSize: resolvedPaperSize } : {}),
        ...(resolvedDigitalQr !== undefined
          ? { enableDigitalInvoiceQr: resolvedDigitalQr, showPaymentQrCode: resolvedDigitalQr }
          : {}),
        ...(data.invoiceTitle !== undefined ? { invoiceTitle: data.invoiceTitle.trim() || 'SALES INVOICE' } : {}),
        ...(data.fbrPosId !== undefined ? { fbrPosId: cleanNullable(data.fbrPosId) ?? null } : {}),
        ...(resolvedNtnNumber !== undefined ? { ntnNumber: resolvedNtnNumber } : {}),
        ...(resolvedStrnNumber !== undefined ? { strnNumber: resolvedStrnNumber } : {}),
        ...(data.fbrApiEndpoint !== undefined ? { fbrApiEndpoint: cleanNullable(data.fbrApiEndpoint) ?? null } : {}),
        ...(data.fbrApiToken !== undefined ? { fbrApiToken: cleanNullable(data.fbrApiToken) ?? null } : {}),
        ...(cleanedClauses !== undefined ? { termsClausesJson: cleanedClauses } : {}),
        ...(data.customHeaderNote !== undefined ? { customHeaderNote: cleanNullable(data.customHeaderNote) ?? null } : {}),
        ...(data.customFooterPolicy !== undefined
          ? { customFooterPolicy: cleanNullable(data.customFooterPolicy) || DEFAULT_RECEIPT_CONFIG.customFooterPolicy }
          : {}),
        ...(data.receiptBusinessName !== undefined ? { receiptBusinessName: cleanNullable(data.receiptBusinessName) ?? null } : {}),
        ...(data.receiptTagline !== undefined ? { receiptTagline: cleanNullable(data.receiptTagline) ?? null } : {}),
        ...(data.receiptAddress !== undefined ? { receiptAddress: cleanNullable(data.receiptAddress) ?? null } : {}),
        ...(data.receiptPhone !== undefined ? { receiptPhone: cleanNullable(data.receiptPhone) ?? null } : {}),
        ...(data.receiptEmail !== undefined ? { receiptEmail: cleanNullable(data.receiptEmail) ?? null } : {}),
        ...(data.receiptWebsite !== undefined ? { receiptWebsite: cleanNullable(data.receiptWebsite) ?? null } : {}),
        ...(resolvedReceiptNtn !== undefined ? { receiptNtn: resolvedReceiptNtn } : {}),
        ...(resolvedReceiptStrn !== undefined ? { receiptStrn: resolvedReceiptStrn } : {}),
        ...(data.receiptFooterNote !== undefined ? { receiptFooterNote: cleanNullable(data.receiptFooterNote) ?? null } : {}),
        ...(data.receiptReturnPolicy !== undefined ? { receiptReturnPolicy: cleanNullable(data.receiptReturnPolicy) ?? null } : {}),
        ...(resolvedAccentColor !== undefined ? { receiptAccentColor: resolvedAccentColor } : {}),
        ...(resolvedShowLogo !== undefined ? { showStoreLogo: resolvedShowLogo, receiptShowLogo: resolvedShowLogo } : {}),
        ...(resolvedShowCashier !== undefined ? { showRegisterAndCashier: resolvedShowCashier, receiptShowCashier: resolvedShowCashier } : {}),
        ...(resolvedShowSalesperson !== undefined ? { showSalesperson: resolvedShowSalesperson, receiptShowSalesperson: resolvedShowSalesperson } : {}),
        ...(resolvedShowCustomer !== undefined ? { showCustomerInfo: resolvedShowCustomer, receiptShowCustomer: resolvedShowCustomer } : {}),
        ...(resolvedShowTaxBreakdown !== undefined ? { showTaxBreakdownTable: resolvedShowTaxBreakdown, receiptShowTaxBreakdown: resolvedShowTaxBreakdown } : {}),
        ...(resolvedShowKhataSummary !== undefined ? { showCustomerAndKhataBalance: resolvedShowKhataSummary, receiptShowKhataSummary: resolvedShowKhataSummary } : {}),
        ...(resolvedShowImeiSerial !== undefined ? { showImeiSerials: resolvedShowImeiSerial, receiptShowImeiSerial: resolvedShowImeiSerial } : {}),
      },
      update: {
        ...(resolvedTemplateId ? { templateId: resolvedTemplateId, selectedTemplateId: resolvedTemplateId } : {}),
        ...(resolvedPaperSize ? { paperWidth: resolvedPaperSize, paperSize: resolvedPaperSize } : {}),
        ...(data.invoiceTitle !== undefined ? { invoiceTitle: data.invoiceTitle.trim() || 'SALES INVOICE' } : {}),
        ...(data.headerStyle !== undefined ? { headerStyle: data.headerStyle } : {}),
        ...(resolvedShowLogo !== undefined ? { showStoreLogo: resolvedShowLogo, receiptShowLogo: resolvedShowLogo } : {}),
        ...(data.showStoreAddressAndPhone !== undefined ? { showStoreAddressAndPhone: data.showStoreAddressAndPhone } : {}),
        ...(data.showNtnStrn !== undefined ? { showNtnStrn: data.showNtnStrn } : {}),
        ...(resolvedShowCashier !== undefined ? { showRegisterAndCashier: resolvedShowCashier, receiptShowCashier: resolvedShowCashier } : {}),
        ...(resolvedShowSalesperson !== undefined ? { showSalesperson: resolvedShowSalesperson, receiptShowSalesperson: resolvedShowSalesperson } : {}),
        ...(data.showCashierAndSalesperson !== undefined ? { showCashierAndSalesperson: data.showCashierAndSalesperson } : {}),
        ...(resolvedShowCustomer !== undefined ? { showCustomerInfo: resolvedShowCustomer, receiptShowCustomer: resolvedShowCustomer } : {}),
        ...(resolvedShowKhataSummary !== undefined ? { showCustomerAndKhataBalance: resolvedShowKhataSummary, receiptShowKhataSummary: resolvedShowKhataSummary } : {}),
        ...(data.showLoyaltyPoints !== undefined ? { showLoyaltyPoints: data.showLoyaltyPoints } : {}),
        ...(data.showItemSku !== undefined ? { showItemSku: data.showItemSku } : {}),
        ...(resolvedShowImeiSerial !== undefined ? { showImeiSerials: resolvedShowImeiSerial, receiptShowImeiSerial: resolvedShowImeiSerial } : {}),
        ...(resolvedShowTaxBreakdown !== undefined ? { showTaxBreakdownTable: resolvedShowTaxBreakdown, receiptShowTaxBreakdown: resolvedShowTaxBreakdown } : {}),
        ...(data.showPaymentBreakdown !== undefined ? { showPaymentBreakdown: data.showPaymentBreakdown } : {}),
        ...(resolvedDigitalQr !== undefined
          ? { enableDigitalInvoiceQr: resolvedDigitalQr, showPaymentQrCode: resolvedDigitalQr }
          : {}),
        ...(data.showInvoiceBarcode !== undefined ? { showInvoiceBarcode: data.showInvoiceBarcode } : {}),
        ...(data.fbrIntegrationEnabled !== undefined ? { fbrIntegrationEnabled: data.fbrIntegrationEnabled } : {}),
        ...(data.showFbrFiscalBlock !== undefined ? { showFbrFiscalBlock: data.showFbrFiscalBlock } : {}),
        ...(data.fbrPosId !== undefined ? { fbrPosId: cleanNullable(data.fbrPosId) ?? null } : {}),
        ...(resolvedNtnNumber !== undefined ? { ntnNumber: resolvedNtnNumber } : {}),
        ...(resolvedStrnNumber !== undefined ? { strnNumber: resolvedStrnNumber } : {}),
        ...(data.fbrEnvironment !== undefined ? { fbrEnvironment: data.fbrEnvironment } : {}),
        ...(data.fbrApiEndpoint !== undefined ? { fbrApiEndpoint: cleanNullable(data.fbrApiEndpoint) ?? null } : {}),
        ...(data.fbrApiToken !== undefined ? { fbrApiToken: cleanNullable(data.fbrApiToken) ?? null } : {}),
        ...(data.showPoweredByFooter !== undefined ? { showPoweredByFooter: data.showPoweredByFooter } : {}),
        ...(cleanedClauses !== undefined ? { termsClausesJson: cleanedClauses } : {}),
        ...(data.customHeaderNote !== undefined ? { customHeaderNote: cleanNullable(data.customHeaderNote) ?? null } : {}),
        ...(data.customFooterPolicy !== undefined ? { customFooterPolicy: cleanNullable(data.customFooterPolicy) || '' } : {}),
        ...(data.fontScale !== undefined ? { fontScale: data.fontScale } : {}),
        ...(data.receiptBusinessName !== undefined ? { receiptBusinessName: cleanNullable(data.receiptBusinessName) ?? null } : {}),
        ...(data.receiptTagline !== undefined ? { receiptTagline: cleanNullable(data.receiptTagline) ?? null } : {}),
        ...(data.receiptAddress !== undefined ? { receiptAddress: cleanNullable(data.receiptAddress) ?? null } : {}),
        ...(data.receiptPhone !== undefined ? { receiptPhone: cleanNullable(data.receiptPhone) ?? null } : {}),
        ...(data.receiptEmail !== undefined ? { receiptEmail: cleanNullable(data.receiptEmail) ?? null } : {}),
        ...(data.receiptWebsite !== undefined ? { receiptWebsite: cleanNullable(data.receiptWebsite) ?? null } : {}),
        ...(resolvedReceiptNtn !== undefined ? { receiptNtn: resolvedReceiptNtn } : {}),
        ...(resolvedReceiptStrn !== undefined ? { receiptStrn: resolvedReceiptStrn } : {}),
        ...(data.receiptFooterNote !== undefined ? { receiptFooterNote: cleanNullable(data.receiptFooterNote) ?? null } : {}),
        ...(data.receiptReturnPolicy !== undefined ? { receiptReturnPolicy: cleanNullable(data.receiptReturnPolicy) ?? null } : {}),
        ...(resolvedAccentColor !== undefined ? { receiptAccentColor: resolvedAccentColor } : {}),
      },
    });
    return {
      ...saved,
      selectedTemplateId: saved.selectedTemplateId || saved.templateId || 'DHARIX_DEFAULT_80MM',
      paperSize: saved.paperSize || saved.paperWidth || '80mm',
      termsAndConditions: Array.isArray(saved.termsClausesJson) ? saved.termsClausesJson : [],
    };
  }

  async deactivateStore(companyId: string, storeId: string) {
    const stores = await this.prisma.store.findMany({
      where: { companyId, isActive: true },
    });

    if (stores.length <= 1) {
      throw new BadRequestException('Cannot deactivate the only active store in the company');
    }

    const target = stores.find((s) => s.id === storeId);
    if (!target) {
      throw new NotFoundException('Store branch not found');
    }

    return this.prisma.store.update({
      where: { id: target.id },
      data: { isActive: false },
    });
  }
}

@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  list(@Req() req: ScopedReq) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.listStores(req.activeCompanyId, req.user.id);
  }

  @Post()
  @Roles('OWNER', 'ADMIN')
  create(@Req() req: ScopedReq, @Body() body: CreateStoreDto) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.createStore(req.activeCompanyId, req.user.id, body);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN')
  update(@Req() req: ScopedReq, @Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateStoreDto) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.updateStore(req.activeCompanyId, id, body);
  }

  @Patch(':id/branding')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  updateBranding(
    @Req() req: ScopedReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateStoreBrandingDto,
  ) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.updateBranding(req.activeCompanyId, id, body, {
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
    });
  }

  @Get(':id/receipt-config')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  getReceiptConfig(@Req() req: ScopedReq, @Param('id', ParseUUIDPipe) id: string) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.getReceiptConfig(req.activeCompanyId, id);
  }

  @Patch(':id/receipt-config')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  updateReceiptConfig(
    @Req() req: ScopedReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateStoreReceiptConfigDto,
  ) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.updateReceiptConfig(req.activeCompanyId, id, body, {
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
    });
  }

  @Put(':id/receipt-config')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  replaceReceiptConfig(
    @Req() req: ScopedReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateStoreReceiptConfigDto,
  ) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.updateReceiptConfig(req.activeCompanyId, id, body, {
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
    });
  }

  @Get(':id/staff-ids')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  listStaffIds(@Req() req: ScopedReq, @Param('id', ParseUUIDPipe) id: string) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.listStoreStaffIds(req.activeCompanyId, id, req.user.id, {
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    });
  }

  @Post(':id/staff-ids')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  createStaffId(
    @Req() req: ScopedReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CreateStaffIdDto,
  ) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.createStoreStaffId(req.activeCompanyId, id, req.user.id, body, {
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    });
  }

  @Patch(':id/staff-ids/:storeUserId')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER', 'CASHIER')
  updateStaffId(
    @Req() req: ScopedReq,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('storeUserId', ParseUUIDPipe) storeUserId: string,
    @Body() body: UpdateStaffIdDto,
  ) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.updateStoreStaffId(req.activeCompanyId, id, storeUserId, req.user.id, body, {
      storeRole: req.storeUser?.role,
      assignedStoreId: req.storeUser?.storeId,
      isSuperAdmin: req.user.isSuperAdmin,
      isDharixManager: req.user.isDharixManager,
    });
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  remove(@Req() req: ScopedReq, @Param('id', ParseUUIDPipe) id: string) {
    if (!req.activeCompanyId) throw new NotFoundException('Company context unavailable');
    return this.storesService.deactivateStore(req.activeCompanyId, id);
  }
}

@Module({
  imports: [DatabaseModule],
  controllers: [StoresController],
  providers: [StoresService],
  exports: [StoresService],
})
export class StoresModule {}
