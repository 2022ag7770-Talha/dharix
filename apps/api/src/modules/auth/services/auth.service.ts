import { randomInt, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { generateSecret, verifySync } from 'otplib';
import * as QRCode from 'qrcode';
import { DEFAULT_SYSTEM_ROLES } from '../../../common/constants/app.constants';
import {
  isCompanyTrialExpired,
  resolveEffectiveCompanySubscription,
  type CustomFeatureFlags,
} from '../../../common/constants/plan-tiers';
import {
  buildTotpUri,
  decryptSecret,
  encryptSecret,
  generateBase32Secret,
  generateRecoveryCodes,
  isMasterSuperAdminEmail,
  maskEmail,
  sendSecurityNotification,
  verifyOtpOrRecoveryCode,
  verifyTotpCode,
} from '../../../common/security/security.utils';
import {
  hashOtpWithSecret,
  maskPhone,
  normalizePhoneE164,
  NotificationOtpService,
  validateStrongPassword,
  verifyOtpWithSecret,
} from '../../../notifications/notification-otp.service';
import { AppPrismaService } from '../../../common/services/prisma.service';
import { isSameClientIp, normalizeClientIp } from '../../../common/utils/client-ip.util';
import { verifyManagerPin } from '../../../common/utils/pin-hash';
import { RealtimeEventsService } from '../../events/realtime-events.module';
import { NotificationsService } from '../../notifications/notifications.module';
import { HashService } from '../services/hash.service';

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export type TwoFactorVerifyMethod = 'AUTHENTICATOR_APP' | 'EMAIL_OTP' | 'RECOVERY_CODE';

export interface TwoFactorChallengeResult {
  requiresTwoFactor: true;
  requires2FA: true;
  challengeToken: string;
  challengeId: string;
  defaultMethod: 'AUTHENTICATOR_APP' | 'EMAIL_OTP';
  availableMethods: TwoFactorVerifyMethod[];
  channel: 'EMAIL' | 'SMS_WHATSAPP' | 'TOTP';
  method: string;
  maskedEmail: string;
  maskedDestination: string;
  hasTotp: boolean;
  totpEnabled?: boolean;
  emailSent: boolean;
  expiresInSeconds: number;
  deliveryMode?: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  name?: string;
  ownerName?: string;
  businessName?: string;
  companyName?: string;
  city?: string;
  branchCity?: string;
  address?: string;
  branchAddress?: string;
  phone?: string;
  businessType?: 'SUPERMARKET' | 'PHARMACY' | 'APPAREL' | 'ELECTRONICS' | 'BAKERY_GENERAL' | 'SIMPLE_SHOP';
  selectedPlanTier?: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  ntnNumber?: string;
  referredByManagerId?: string;
  storeName?: string;
}

export interface StoreReceiptConfigSummary {
  templateId: string;
  selectedTemplateId?: string;
  paperWidth: string;
  paperSize?: string;
  invoiceTitle?: string;
  headerStyle: string;
  showStoreLogo: boolean;
  showStoreAddressAndPhone: boolean;
  showNtnStrn: boolean;
  showRegisterAndCashier?: boolean;
  showSalesperson?: boolean;
  showCashierAndSalesperson: boolean;
  showCustomerInfo?: boolean;
  showCustomerAndKhataBalance: boolean;
  showItemSku: boolean;
  showImeiSerials: boolean;
  showTaxBreakdownTable: boolean;
  showPaymentBreakdown?: boolean;
  enableDigitalInvoiceQr?: boolean;
  showPaymentQrCode: boolean;
  showInvoiceBarcode: boolean;
  fbrIntegrationEnabled?: boolean;
  showFbrFiscalBlock?: boolean;
  fbrPosId?: string | null;
  ntnNumber?: string | null;
  strnNumber?: string | null;
  fbrEnvironment?: string;
  fbrApiEndpoint?: string | null;
  showPoweredByFooter?: boolean;
  customHeaderNote?: string | null;
  customFooterPolicy: string;
  termsClausesJson?: unknown;
  fontScale: string;
  receiptBusinessName?: string | null;
  receiptTagline?: string | null;
  receiptAddress?: string | null;
  receiptPhone?: string | null;
  receiptEmail?: string | null;
  receiptWebsite?: string | null;
  receiptNtn?: string | null;
  receiptStrn?: string | null;
  receiptFooterNote?: string | null;
  receiptReturnPolicy?: string | null;
  receiptAccentColor?: string | null;
  receiptShowLogo?: boolean;
  receiptShowCashier?: boolean;
  receiptShowSalesperson?: boolean;
  receiptShowCustomer?: boolean;
  receiptShowTaxBreakdown?: boolean;
  receiptShowKhataSummary?: boolean;
  receiptShowImeiSerial?: boolean;
}

export interface StoreSummary {
  id: string;
  name: string;
  displayName?: string | null;
  tagline?: string | null;
  logoUrl?: string | null;
  primaryColor?: string;
  accentColor?: string;
  themePreset?: string;
  showPoweredByDharix?: boolean;
  city: string;
  address?: string | null;
  phone?: string | null;
  registerNumber: string;
  receiptConfig?: StoreReceiptConfigSummary | null;
}

export interface CompanySummary {
  id: string;
  name: string;
  planTier: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  planName?: string;
  isCustom?: boolean;
  customPlanName?: string | null;
  customPricePkr?: number | null;
  customExpiresAt?: string | null;
  featureFlags?: CustomFeatureFlags;
  subscriptionStatus: 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED';
  trialEndsAt: string;
  maxStores: number | null;
  maxUsersPerStore: number | null;
  isTrialExpired: boolean;
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    phoneNumber?: string | null;
    emailVerified?: boolean;
    phoneVerified?: boolean;
    mustChangePassword?: boolean;
    twoFactorEnabled?: boolean;
    twoFactorChannel?: string;
    sessionId?: string | null;
    name: string;
    isSuperAdmin: boolean;
    isDharixManager: boolean;
    platformRole: 'SUPER_ADMIN' | 'DHARIX_MANAGER' | null;
    storeStaffCode: string | null;
    activeBusinessId: string;
    activeBusinessName: string;
    activeStoreId: string | null;
    activeStore: StoreSummary | null;
    company: CompanySummary | null;
    storeRole: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
    stores: StoreSummary[];
    role: { name: string; permissions: Record<string, boolean> };
    memberships: Array<{
      businessId: string;
      businessName: string;
      role: { name: string; permissions: Record<string, boolean> };
    }>;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: AppPrismaService,
    private readonly hashService: HashService,
    private readonly jwtService: JwtService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly otpService?: NotificationOtpService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  async validateUser(emailOrStaffId: string, password: string, businessName?: string, meta?: RequestMeta) {
    const rawIdentifier = emailOrStaffId.trim();
    const cleanEmail = rawIdentifier.toLowerCase();
    const cleanBusinessName = (businessName || '').trim();
    const normalizedPhone = normalizePhoneE164(rawIdentifier);
    const INVALID_COMBO_MSG = 'Invalid Store / Business Name, credentials, or account combination.';
    const STORE_REQUIRED_MSG = 'Store / Business Name is required to sign in to a store account.';

    // Resolve companies/stores matching the supplied Store / Business Name (trimmed, case-insensitive)
    let matchedCompanyIds: string[] = [];
    let matchedBusinessIds: string[] = [];
    let matchedStoreByName: { id: string; companyId: string } | null = null;
    if (cleanBusinessName) {
      const [matchingCompanies, matchingStores, matchingBusinesses] = await Promise.all([
        this.prisma.company.findMany({
          where: { name: { equals: cleanBusinessName, mode: 'insensitive' } },
          select: { id: true, businessId: true },
        }),
        this.prisma.store.findMany({
          where: {
            isActive: true,
            OR: [
              { name: { equals: cleanBusinessName, mode: 'insensitive' } },
              { displayName: { equals: cleanBusinessName, mode: 'insensitive' } },
            ],
          },
          select: { id: true, companyId: true, company: { select: { businessId: true } } },
        }),
        this.prisma.business.findMany({
          where: { name: { equals: cleanBusinessName, mode: 'insensitive' } },
          select: { id: true, company: { select: { id: true } } },
        }),
      ]);

      const compSet = new Set<string>();
      const bizSet = new Set<string>();
      for (const c of matchingCompanies) {
        compSet.add(c.id);
        if (c.businessId) bizSet.add(c.businessId);
      }
      for (const s of matchingStores) {
        compSet.add(s.companyId);
        if (s.company?.businessId) bizSet.add(s.company.businessId);
        if (!matchedStoreByName) matchedStoreByName = { id: s.id, companyId: s.companyId };
      }
      for (const b of matchingBusinesses) {
        bizSet.add(b.id);
        if (b.company?.id) compSet.add(b.company.id);
      }
      matchedCompanyIds = [...compSet];
      matchedBusinessIds = [...bizSet];
    }

    const candidateEmails = [cleanEmail];
    if (!cleanEmail.includes('@')) {
      candidateEmails.push(`${cleanEmail}@dharix.pk`);
    } else if (cleanEmail.endsWith('@dharix.pk')) {
      candidateEmails.push(cleanEmail.replace('@dharix.pk', ''));
    }

    let user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: { in: candidateEmails } },
          ...(normalizedPhone ? [{ phoneNumber: normalizedPhone }] : []),
        ],
      },
      include: {
        memberships: {
          where: { isActive: true },
          include: { business: true, role: true },
        },
        storeUsers: {
          include: {
            company: {
              select: {
                id: true,
                name: true,
                businessId: true,
                subscriptionStatus: true,
                suspendedReason: true,
                stores: {
                  where: { isActive: true },
                  select: { id: true, name: true, displayName: true },
                },
              },
            },
          },
        },
      },
    });

    let matchedStoreUser: {
      pinCode: string | null;
      storeId: string | null;
      isActive: boolean;
      company?: {
        id: string;
        name?: string;
        businessId: string | null;
        subscriptionStatus: string;
        suspendedReason: string | null;
        stores?: Array<{ id: string; name: string; displayName: string | null }>;
      } | null;
    } | null = null;

    // Fallback: Lookup by Store Staff Login ID (e.g. OWN-001, MGR-001, SLS-001) — STRICTLY scoped to matched Company/Store
    if (!user && !rawIdentifier.includes('@')) {
      if (!cleanBusinessName) {
        throw new BadRequestException(STORE_REQUIRED_MSG);
      }
      if (matchedCompanyIds.length === 0) {
        throw new UnauthorizedException(INVALID_COMBO_MSG);
      }
      const storeUserMatch = await this.prisma.storeUser.findFirst({
        where: {
          storeStaffCode: { equals: rawIdentifier.toUpperCase(), mode: 'insensitive' },
          companyId: { in: matchedCompanyIds },
        },
        include: {
          company: {
            select: {
              id: true,
              name: true,
              businessId: true,
              subscriptionStatus: true,
              suspendedReason: true,
              stores: {
                where: { isActive: true },
                select: { id: true, name: true, displayName: true },
              },
            },
          },
          user: {
            include: {
              memberships: {
                where: { isActive: true },
                include: { business: true, role: true },
              },
              storeUsers: {
                include: {
                  company: {
                    select: {
                      id: true,
                      name: true,
                      businessId: true,
                      subscriptionStatus: true,
                      suspendedReason: true,
                      stores: {
                        where: { isActive: true },
                        select: { id: true, name: true, displayName: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (storeUserMatch?.user) {
        if (
          storeUserMatch.storeId &&
          matchedStoreByName &&
          matchedStoreByName.companyId === storeUserMatch.companyId &&
          matchedStoreByName.id !== storeUserMatch.storeId
        ) {
          const companyNameMatches =
            (storeUserMatch.company?.name || '').trim().toLowerCase() === cleanBusinessName.toLowerCase();
          if (!companyNameMatches) {
            throw new UnauthorizedException(INVALID_COMBO_MSG);
          }
        }
        user = storeUserMatch.user;
        matchedStoreUser = storeUserMatch;
      }
    }

    if (!user) {
      throw new UnauthorizedException(INVALID_COMBO_MSG);
    }

    const isPlatformAccount =
      (user.isSuperAdmin && isMasterSuperAdminEmail(user.email)) || Boolean(user.isDharixManager);

    // Strictly enforce Store / Business Name for all store-level accounts (COMPANY_OWNER, STORE_MANAGER, SALESPERSON)
    if (!isPlatformAccount) {
      if (!cleanBusinessName) {
        throw new BadRequestException(STORE_REQUIRED_MSG);
      }

      const businessNameLower = cleanBusinessName.toLowerCase();
      const matchedSu =
        matchedStoreUser ??
        user.storeUsers.find((su) => {
          const c = su.company;
          if (!c) return false;
          if (c.name.trim().toLowerCase() === businessNameLower) return true;
          if (matchedCompanyIds.includes(c.id)) {
            if (su.storeId && matchedStoreByName && matchedStoreByName.companyId === c.id) {
              return su.storeId === matchedStoreByName.id;
            }
            return true;
          }
          return (c.stores || []).some(
            (st) =>
              (!su.storeId || su.storeId === st.id) &&
              (st.name.trim().toLowerCase() === businessNameLower ||
                (st.displayName || '').trim().toLowerCase() === businessNameLower),
          );
        }) ??
        null;

      const matchedMem = user.memberships.find(
        (m) =>
          m.business?.name?.trim().toLowerCase() === businessNameLower ||
          matchedBusinessIds.includes(m.businessId),
      );

      if (!matchedSu && !matchedMem) {
        throw new UnauthorizedException(INVALID_COMBO_MSG);
      }
      if (matchedSu) {
        matchedStoreUser = matchedSu;
      }
    }

    const DEACTIVATED_MSG =
      'Your account has been deactivated. Please contact Dharix Support or your Store Owner.';

    if (!user.isActive) {
      throw new ForbiddenException({
        code: 'ACCOUNT_DEACTIVATED',
        message: DEACTIVATED_MSG,
      });
    }

    // Check temporary brute-force account lockout (15 mins after 5 consecutive failures)
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minsLeft = Math.max(1, Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000));
      throw new HttpException(
        {
          code: 'ACCOUNT_LOCKED',
          message: `Account temporarily locked due to repeated failed login attempts. Try again in ${minsLeft} minute(s).`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    let passwordValid = await this.hashService.compare(password, user.passwordHash);
    // Allow 4-digit PIN login when signing in directly with Store Staff ID
    if (!passwordValid && matchedStoreUser?.pinCode && /^\d{4}$/.test(password.trim())) {
      passwordValid = verifyManagerPin(password.trim(), matchedStoreUser.pinCode);
    }

    if (!passwordValid) {
      const nextFailures = (user.failedLoginAttempts ?? 0) + 1;
      const shouldLock = nextFailures >= 5;
      const lockedUntil = shouldLock ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: nextFailures,
          ...(lockedUntil ? { lockedUntil } : {}),
        },
      });

      const failBizId = matchedStoreUser?.company?.businessId ?? user.memberships?.[0]?.businessId ?? null;
      await this.writeAuthAuditLog({
        businessId: failBizId,
        companyId: matchedStoreUser?.company?.id ?? null,
        storeId: matchedStoreUser?.storeId ?? null,
        actorUserId: user.id,
        actorRole: user.isSuperAdmin
          ? 'SUPER_ADMIN'
          : user.isDharixManager
            ? 'DHARIX_MANAGER'
            : 'STAFF',
        action: 'LOGIN_FAILED',
        reason: `Failed login attempt #${nextFailures} for "${rawIdentifier}"${shouldLock ? ' (account locked 15m)' : ''}`,
        meta,
      });

      if (shouldLock || isMasterSuperAdminEmail(user.email)) {
        sendSecurityNotification({
          event: 'LOGIN_FAILED_BURST',
          subject: shouldLock
            ? `Account Locked After ${nextFailures} Failed Logins (${user.email})`
            : `Failed Master Super Admin Login Attempt (${user.email})`,
          body: `Identifier "${rawIdentifier}" failed authentication (${nextFailures} attempts).`,
        });
      }

      if (shouldLock) {
        throw new HttpException(
          {
            code: 'ACCOUNT_LOCKED',
            message: 'Too many failed login attempts (5/5). This account is locked for 15 minutes.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      throw new UnauthorizedException(INVALID_COMBO_MSG);
    }

    // Reset failure counter on valid credentials
    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }

    if (matchedStoreUser && !matchedStoreUser.isActive) {
      throw new ForbiddenException({
        code: 'ACCOUNT_DEACTIVATED',
        message: DEACTIVATED_MSG,
      });
    }

    // Enforce company suspension / deactivation check for all non-SuperAdmin tenant users
    if (!user.isSuperAdmin && !user.isDharixManager) {
      const primaryStoreUser = matchedStoreUser ?? user.storeUsers?.[0] ?? null;
      if (primaryStoreUser && !primaryStoreUser.isActive) {
        throw new ForbiddenException({
          code: 'ACCOUNT_DEACTIVATED',
          message: DEACTIVATED_MSG,
        });
      }

      const activeMembership =
        (matchedStoreUser?.company?.businessId
          ? user.memberships.find((m) => m.businessId === matchedStoreUser?.company?.businessId)
          : null) ?? user.memberships[0];

      if (!activeMembership || !activeMembership.business?.isActive) {
        throw new ForbiddenException({
          code: 'ACCOUNT_DEACTIVATED',
          message: DEACTIVATED_MSG,
        });
      }

      const companyRecord =
        primaryStoreUser?.company ??
        (await this.prisma.company.findUnique({
          where: { businessId: activeMembership.businessId },
          select: { id: true, subscriptionStatus: true, suspendedReason: true },
        }));

      if (companyRecord?.subscriptionStatus === 'SUSPENDED') {
        throw new ForbiddenException({
          code: 'COMPANY_SUSPENDED',
          message: DEACTIVATED_MSG,
        });
      }
    }

    const activeMembership =
      (matchedStoreUser?.company?.businessId
        ? user.memberships.find((m) => m.businessId === matchedStoreUser?.company?.businessId)
        : null) ?? user.memberships[0];

    if (!activeMembership && !user.isSuperAdmin && !user.isDharixManager) {
      throw new ForbiddenException({
        code: 'ACCOUNT_DEACTIVATED',
        message: DEACTIVATED_MSG,
      });
    }

    return {
      id: user.id,
      email: user.email,
      phoneNumber: user.phoneNumber ?? null,
      emailVerified: Boolean(user.emailVerified),
      phoneVerified: Boolean(user.phoneVerified),
      mustChangePassword: Boolean(user.mustChangePassword),
      twoFactorEnabled: Boolean(
        user.twoFactorEnabled ||
          (user.isSuperAdmin && isMasterSuperAdminEmail(user.email)) ||
          user.isDharixManager,
      ),
      twoFactorChannel:
        user.twoFactorChannel && user.twoFactorChannel !== 'NONE'
          ? user.twoFactorChannel
          : (user.isSuperAdmin && isMasterSuperAdminEmail(user.email)) || user.isDharixManager
            ? 'EMAIL'
            : 'NONE',
      sessionId: user.activeSessionId ?? null,
      name: user.name,
      user,
      activeBusinessId: activeMembership?.businessId || '',
      activeRole: activeMembership?.role || {
        name: user.isSuperAdmin ? 'SUPER_ADMIN' : 'DHARIX_MANAGER',
        permissions: {},
      },
    };
  }

  private async ensureCompanyHierarchy(
    businessId: string,
    businessName: string,
    userId: string,
    legacyRoleName?: string,
  ) {
    let company = await this.prisma.company.findUnique({
      where: { businessId },
      include: {
        stores: {
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
          include: { receiptConfig: true },
        },
      },
    });

    if (!company) {
      company = await this.prisma.company.create({
        data: {
          businessId,
          name: businessName,
          ownerUserId: userId,
          planTier: 'BASIC',
          subscriptionStatus: 'ACTIVE',
          trialEndsAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
          maxStores: 1,
          maxUsersPerStore: 2,
        },
        include: {
          stores: {
            where: { isActive: true },
            orderBy: { createdAt: 'asc' },
            include: { receiptConfig: true },
          },
        },
      });
    }

    let stores = company.stores;
    if (stores.length === 0) {
      const primaryStore = await this.prisma.store.create({
        data: {
          companyId: company.id,
          name: businessName,
          city: 'Lahore',
          registerNumber: 'Register #1',
          isActive: true,
        },
        include: { receiptConfig: true },
      });
      stores = [primaryStore];
    }

    let storeUser = await this.prisma.storeUser.findUnique({
      where: { userId_companyId: { userId, companyId: company.id } },
    });

    if (!storeUser) {
      const roleLower = (legacyRoleName || '').toLowerCase();
      const mappedRole =
        roleLower === 'owner' || roleLower === 'admin'
          ? 'COMPANY_OWNER'
          : roleLower.includes('manager')
            ? 'STORE_MANAGER'
            : 'SALESPERSON';
      storeUser = await this.prisma.storeUser.create({
        data: {
          userId,
          companyId: company.id,
          storeId: mappedRole === 'COMPANY_OWNER' ? null : (stores[0]?.id ?? null),
          role: mappedRole,
          isActive: true,
        },
      });
    }

    // Automatically mark trial/custom expired if expiry timestamp has elapsed
    const basePlanConfig =
      typeof this.prisma.platformPlanConfig?.findUnique === 'function'
        ? await this.prisma.platformPlanConfig.findUnique({ where: { tier: company.planTier } })
        : null;
    const effective = resolveEffectiveCompanySubscription(company, basePlanConfig);
    const expired = effective.isExpired;
    if (expired && company.subscriptionStatus !== 'EXPIRED' && company.subscriptionStatus !== 'SUSPENDED') {
      await this.prisma.company.update({
        where: { id: company.id },
        data: { subscriptionStatus: 'EXPIRED' },
      });
      company.subscriptionStatus = 'EXPIRED';
    }

    const accessibleStores =
      storeUser.role !== 'COMPANY_OWNER' && storeUser.storeId
        ? stores.filter((s) => s.id === storeUser.storeId)
        : stores;

    const finalStores = accessibleStores.length > 0 ? accessibleStores : stores.slice(0, 1);

    return {
      company: {
        id: company.id,
        name: company.name,
        planTier: company.planTier as CompanySummary['planTier'],
        planName: effective.planName,
        isCustom: effective.isCustom,
        customPlanName: effective.customPlanName,
        customPricePkr: effective.isCustom ? effective.monthlyPricePkr : null,
        customExpiresAt: company.customExpiresAt ? company.customExpiresAt.toISOString() : null,
        featureFlags: effective.featureFlags,
        subscriptionStatus: company.subscriptionStatus as CompanySummary['subscriptionStatus'],
        trialEndsAt: company.trialEndsAt.toISOString(),
        maxStores: effective.maxStores,
        maxUsersPerStore: effective.maxUsersPerStore,
        isTrialExpired: expired,
      },
      storeRole: storeUser.role as 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON',
      storeStaffCode: storeUser.storeStaffCode ?? null,
      stores: finalStores.map((s) => ({
        id: s.id,
        name: s.name,
        displayName: s.displayName ?? s.name,
        tagline: s.tagline ?? null,
        logoUrl: s.logoUrl ?? null,
        primaryColor: s.primaryColor || '#11284B',
        accentColor: s.accentColor || '#059669',
        themePreset: s.themePreset || 'CLASSIC_NAVY',
        showPoweredByDharix: s.showPoweredByDharix ?? true,
        city: s.city,
        address: s.address,
        phone: s.phone,
        registerNumber: s.registerNumber,
        receiptConfig: (s as { receiptConfig?: StoreReceiptConfigSummary | null }).receiptConfig ?? null,
      })),
    };
  }

  private async buildSessionResponse(
    userId: string,
    activeBusinessId: string,
    requestedStoreId?: string,
    meta?: RequestMeta & { familyId?: string; rotateActiveSession?: boolean; existingSessionId?: string },
  ): Promise<LoginResult> {
    const fullUser = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true },
      include: {
        memberships: {
          where: { isActive: true },
          include: { business: true, role: true },
        },
      },
    });

    if (!fullUser) {
      throw new UnauthorizedException('User not found');
    }

    const effectiveSuperAdmin = Boolean(fullUser.isSuperAdmin && isMasterSuperAdminEmail(fullUser.email));
    const activeMembership =
      fullUser.memberships.find((m) => m.businessId === activeBusinessId) ?? fullUser.memberships[0];

    const platformRole: 'SUPER_ADMIN' | 'DHARIX_MANAGER' | null = effectiveSuperAdmin
      ? 'SUPER_ADMIN'
      : fullUser.isDharixManager
        ? 'DHARIX_MANAGER'
        : null;

    const sessionFamilyId = meta?.familyId || randomUUID();
    const resolvedIp = normalizeClientIp(meta?.ipAddress || fullUser.lastLoginIp);
    const prevSessionId = fullUser.activeSessionId ?? null;
    let activeSessionId = meta?.existingSessionId || fullUser.activeSessionId || randomUUID();
    let currentTokenVersion = fullUser.tokenVersion;

    // Strict Single-Browser Active Session Enforcement on every fresh login
    if (meta?.rotateActiveSession) {
      activeSessionId = randomUUID();
      const now = new Date();
      const [updatedUser] = await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: fullUser.id },
          data: {
            tokenVersion: { increment: 1 },
            activeSessionId,
            lastLoginAt: now,
            lastLoginDevice: meta.userAgent?.slice(0, 250) || null,
            lastLoginIp: resolvedIp,
          },
          select: { tokenVersion: true },
        }),
        this.prisma.refreshToken.updateMany({
          where: { userId: fullUser.id, revokedAt: null },
          data: { revokedAt: now },
        }),
      ]);
      currentTokenVersion = updatedUser.tokenVersion;

      // Immediately push SSE revocation event to any already-open tab in the previous browser
      this.realtimeEvents?.emit({
        type: 'session:revoked',
        userId: fullUser.id,
        revokedSessionId: prevSessionId,
        activeSessionId,
        businessId: activeMembership?.businessId || null,
        scopes: ['session'],
      });

      if (prevSessionId) {
        const companyForAudit =
          activeMembership?.businessId && typeof this.prisma.company?.findUnique === 'function'
            ? await this.prisma.company.findUnique({
                where: { businessId: activeMembership.businessId },
                select: { id: true, stores: { where: { isActive: true }, take: 1, select: { id: true } } },
              })
            : null;
        await this.writeAuthAuditLog({
          businessId: activeMembership?.businessId || null,
          companyId: companyForAudit?.id ?? null,
          storeId: requestedStoreId ?? companyForAudit?.stores?.[0]?.id ?? null,
          actorUserId: fullUser.id,
          actorRole: platformRole ?? activeMembership?.role?.name ?? 'STAFF',
          action: 'SESSION_REPLACED',
          reason: `Previous active session was signed out automatically because ${fullUser.email} signed in from ${resolvedIp}`,
          meta: { ipAddress: resolvedIp, userAgent: meta?.userAgent },
        });
      }
    } else if (!fullUser.activeSessionId || meta?.ipAddress) {
      await this.prisma.user.update({
        where: { id: fullUser.id },
        data: {
          ...(!fullUser.activeSessionId ? { activeSessionId } : {}),
          ...(meta?.ipAddress ? { lastLoginIp: resolvedIp } : {}),
        },
      });
    }

    if (!activeMembership) {
      if (!effectiveSuperAdmin && !fullUser.isDharixManager) {
        throw new UnauthorizedException('No active business membership');
      }
      const roleObj = { name: platformRole || 'DHARIX_MANAGER', permissions: {} as Record<string, boolean> };
      const payload = {
        email: fullUser.email,
        sub: fullUser.id,
        tv: currentTokenVersion,
        tokenVersion: currentTokenVersion,
        sid: activeSessionId,
        sessionId: activeSessionId,
        ipAddress: resolvedIp,
        isSuperAdmin: effectiveSuperAdmin,
        isDharixManager: Boolean(fullUser.isDharixManager),
        businessId: '',
        role: roleObj,
      };
      const accessToken = this.jwtService.sign(payload, {
        secret: process.env.JWT_SECRET || 'change-me',
        expiresIn: process.env.JWT_ACCESS_TTL || process.env.JWT_EXPIRY || '15m',
      });
      const refreshToken = this.jwtService.sign(
        { ...payload, jti: randomUUID(), fam: sessionFamilyId },
        {
          secret: process.env.JWT_REFRESH_SECRET || 'change-me',
          expiresIn: process.env.JWT_REFRESH_TTL || process.env.JWT_REFRESH_EXPIRY || '7d',
        },
      );
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);
      await this.prisma.refreshToken.create({
        data: {
          userId: fullUser.id,
          token: refreshToken,
          familyId: sessionFamilyId,
          ipAddress: resolvedIp,
          userAgent: meta?.userAgent?.slice(0, 300) || null,
          lastUsedAt: new Date(),
          expiresAt,
        },
      });
      return {
        accessToken,
        refreshToken,
        user: {
          id: fullUser.id,
          email: fullUser.email,
          phoneNumber: fullUser.phoneNumber ?? null,
          emailVerified: Boolean(fullUser.emailVerified),
          phoneVerified: Boolean(fullUser.phoneVerified),
          mustChangePassword: Boolean(fullUser.mustChangePassword),
          twoFactorEnabled: Boolean(fullUser.twoFactorEnabled || effectiveSuperAdmin || fullUser.isDharixManager),
          twoFactorChannel:
            fullUser.twoFactorChannel && fullUser.twoFactorChannel !== 'NONE'
              ? fullUser.twoFactorChannel
              : effectiveSuperAdmin || fullUser.isDharixManager
                ? 'EMAIL'
                : 'NONE',
          sessionId: activeSessionId,
          name: fullUser.name,
          isSuperAdmin: effectiveSuperAdmin,
          isDharixManager: Boolean(fullUser.isDharixManager),
          platformRole,
          storeStaffCode: null,
          activeBusinessId: '',
          activeBusinessName: 'Dharix Platform',
          activeStoreId: null,
          activeStore: null,
          company: null,
          storeRole: 'COMPANY_OWNER',
          stores: [],
          role: roleObj,
          memberships: [],
        },
      };
    }

    const hierarchy = await this.ensureCompanyHierarchy(
      activeMembership.businessId,
      activeMembership.business.name,
      fullUser.id,
      activeMembership.role.name,
    );

    const activeStore =
      (requestedStoreId ? hierarchy.stores.find((s) => s.id === requestedStoreId) : null) ??
      hierarchy.stores[0] ??
      null;

    const roleObj = {
      name: activeMembership.role.name,
      permissions: activeMembership.role.permissions as Record<string, boolean>,
    };

    const payload = {
      email: fullUser.email,
      sub: fullUser.id,
      tv: currentTokenVersion,
      tokenVersion: currentTokenVersion,
      sid: activeSessionId,
      sessionId: activeSessionId,
      ipAddress: resolvedIp,
      isSuperAdmin: effectiveSuperAdmin,
      isDharixManager: Boolean(fullUser.isDharixManager),
      businessId: activeMembership.businessId,
      storeId: activeStore?.id,
      role: roleObj,
    };

    const accessToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_SECRET || 'change-me',
      expiresIn: process.env.JWT_ACCESS_TTL || process.env.JWT_EXPIRY || '15m',
    });

    const refreshToken = this.jwtService.sign(
      { ...payload, jti: randomUUID(), fam: sessionFamilyId },
      {
        secret: process.env.JWT_REFRESH_SECRET || 'change-me',
        expiresIn: process.env.JWT_REFRESH_TTL || process.env.JWT_REFRESH_EXPIRY || '7d',
      },
    );

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await this.prisma.refreshToken.create({
      data: {
        userId: fullUser.id,
        token: refreshToken,
        familyId: sessionFamilyId,
        ipAddress: resolvedIp,
        userAgent: meta?.userAgent?.slice(0, 300) || null,
        lastUsedAt: new Date(),
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: fullUser.id,
        email: fullUser.email,
        phoneNumber: fullUser.phoneNumber ?? null,
        emailVerified: Boolean(fullUser.emailVerified),
        phoneVerified: Boolean(fullUser.phoneVerified),
        mustChangePassword: Boolean(fullUser.mustChangePassword),
        twoFactorEnabled: Boolean(fullUser.twoFactorEnabled || effectiveSuperAdmin),
        twoFactorChannel: fullUser.twoFactorChannel || (effectiveSuperAdmin ? 'EMAIL' : 'NONE'),
        sessionId: activeSessionId,
        name: fullUser.name,
        isSuperAdmin: effectiveSuperAdmin,
        isDharixManager: Boolean(fullUser.isDharixManager),
        platformRole,
        storeStaffCode: hierarchy.storeStaffCode,
        activeBusinessId: activeMembership.businessId,
        activeBusinessName: activeMembership.business.name,
        activeStoreId: activeStore?.id ?? null,
        activeStore,
        company: hierarchy.company,
        storeRole: hierarchy.storeRole,
        stores: hierarchy.stores,
        role: roleObj,
        memberships: fullUser.memberships.map((m) => ({
          businessId: m.businessId,
          businessName: m.business.name,
          role: { name: m.role.name, permissions: m.role.permissions as Record<string, boolean> },
        })),
      },
    };
  }

  private async writeAuthAuditLog(params: {
    businessId?: string | null;
    companyId?: string | null;
    storeId?: string | null;
    actorUserId: string;
    actorRole: string;
    action: string;
    reason: string;
    meta?: RequestMeta;
  }) {
    if (typeof this.prisma.auditLog?.create !== 'function') return;
    let targetBusinessId = params.businessId || null;
    if (!targetBusinessId) {
      const firstBiz = await this.prisma.business.findFirst({ select: { id: true } });
      targetBusinessId = firstBiz?.id ?? null;
    }
    if (!targetBusinessId) return;
    void this.prisma.auditLog
      .create({
        data: {
          businessId: targetBusinessId,
          companyId: params.companyId ?? null,
          storeId: params.storeId ?? null,
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: params.action,
          entityType: 'User',
          entityId: params.actorUserId,
          reason: params.reason,
          ipAddress: params.meta?.ipAddress ? normalizeClientIp(params.meta.ipAddress) : null,
          userAgent: params.meta?.userAgent?.slice(0, 300) || null,
        },
      })
      .then(() => {
        this.realtimeEvents?.emit({
          type: 'audit:created',
          businessId: targetBusinessId,
          companyId: params.companyId ?? null,
          storeId: params.storeId ?? null,
          scopes: ['audit', 'super-admin'],
        });
      })
      .catch(() => {});
  }

  async login(
    user: {
      id: string;
      email: string;
      name: string;
      activeBusinessId: string;
      activeRole: { name: string; permissions: Record<string, boolean> };
    },
    meta?: RequestMeta,
  ): Promise<LoginResult | TwoFactorChallengeResult> {
    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        phoneNumber: true,
        emailVerified: true,
        phoneVerified: true,
        isSuperAdmin: true,
        isDharixManager: true,
        twoFactorEnabled: true,
        twoFactorMethod: true,
        twoFactorChannel: true,
        preferredTwoFactorMethod: true,
        totpEnabled: true,
        totpSecret: true,
      },
    });
    if (!dbUser) throw new UnauthorizedException('User not found');

    const effectiveSuperAdmin = Boolean(dbUser.isSuperAdmin && isMasterSuperAdminEmail(dbUser.email));
    const isPlatformMandatory2fa = effectiveSuperAdmin || Boolean(dbUser.isDharixManager);
    const hasLinkedTotp = Boolean(
      dbUser.totpSecret && (dbUser.totpEnabled || dbUser.twoFactorMethod === 'BOTH' || dbUser.twoFactorMethod === 'TOTP'),
    );
    const requires2fa = isPlatformMandatory2fa || Boolean(dbUser.twoFactorEnabled) || hasLinkedTotp;

    if (requires2fa) {
      const now = new Date();
      const challengeToken = randomUUID();
      const deliveryChannel: 'EMAIL' = 'EMAIL';
      const deliveryDestination = dbUser.email.trim().toLowerCase();
      const maskedDestination = maskEmail(deliveryDestination);
      const actorRole = effectiveSuperAdmin
        ? 'SUPER_ADMIN'
        : dbUser.isDharixManager
          ? 'DHARIX_MANAGER'
          : user.activeRole?.name || 'STAFF';

      const useAuthenticatorByDefault =
        hasLinkedTotp && dbUser.preferredTwoFactorMethod === 'AUTHENTICATOR_APP';

      // Case A: User has Authenticator App linked & set as preferred -> DO NOT send Resend email OTP!
      if (useAuthenticatorByDefault) {
        const challengeExpiry = new Date(now.getTime() + 10 * 60 * 1000);
        const placeholderHash = `UNSENT_EMAIL_OTP:${randomUUID()}`;

        await this.prisma.$transaction([
          this.prisma.authOtpChallenge.updateMany({
            where: {
              userId: dbUser.id,
              consumedAt: null,
            },
            data: { consumedAt: now },
          }),
          this.prisma.authOtpChallenge.create({
            data: {
              userId: dbUser.id,
              challengeToken,
              codeHash: placeholderHash,
              method: 'AUTHENTICATOR_APP',
              attempts: 0,
              maxAttempts: 5,
              expiresAt: challengeExpiry,
              ipAddress: meta?.ipAddress || null,
              userAgent: meta?.userAgent?.slice(0, 300) || null,
            },
          }),
        ]);

        return {
          requiresTwoFactor: true,
          requires2FA: true,
          challengeToken,
          challengeId: challengeToken,
          defaultMethod: 'AUTHENTICATOR_APP',
          availableMethods: ['AUTHENTICATOR_APP', 'EMAIL_OTP', 'RECOVERY_CODE'],
          channel: 'TOTP',
          method: 'BOTH',
          maskedEmail: maskedDestination,
          maskedDestination,
          hasTotp: true,
          totpEnabled: true,
          emailSent: false,
          expiresInSeconds: 600,
        };
      }

      // Case B: Preferred method is EMAIL_OTP (or TOTP not linked) -> dispatch fresh 6-digit 5-min Resend email OTP
      const otpCode = randomInt(100000, 999999).toString();
      const ttlMinutes = 5;
      const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);
      const codeHash = hashOtpWithSecret(otpCode, challengeToken);

      await this.prisma.$transaction([
        // Immediately invalidate all previous unused OTPs and challenges for this user / normalized email
        this.prisma.verificationOtp.updateMany({
          where: {
            OR: [{ userId: dbUser.id }, { destination: deliveryDestination }],
            purpose: 'LOGIN_2FA',
            consumedAt: null,
          },
          data: { consumedAt: now },
        }),
        this.prisma.authOtpChallenge.updateMany({
          where: {
            userId: dbUser.id,
            consumedAt: null,
          },
          data: { consumedAt: now },
        }),
        this.prisma.authOtpChallenge.create({
          data: {
            userId: dbUser.id,
            challengeToken,
            codeHash,
            method: hasLinkedTotp ? 'BOTH' : 'EMAIL_OTP',
            attempts: 0,
            maxAttempts: 5,
            expiresAt,
            ipAddress: meta?.ipAddress || null,
            userAgent: meta?.userAgent?.slice(0, 300) || null,
          },
        }),
        this.prisma.verificationOtp.create({
          data: {
            userId: dbUser.id,
            channel: deliveryChannel,
            destination: deliveryDestination,
            purpose: 'LOGIN_2FA',
            otpHash: codeHash,
            attempts: 0,
            expiresAt,
          },
        }),
      ]);

      const dispatch = this.otpService
        ? await this.otpService.sendEmailOtp(
            deliveryDestination,
            otpCode,
            'LOGIN_2FA',
            user.name,
          )
        : { delivered: true, mode: 'DEV_CONSOLE' as const };

      if (!dispatch.delivered) {
        throw new HttpException(
          { message: dispatch.errorMessage || 'Verification code delivery failed. Please try again or use your alternate contact.' },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      await this.writeAuthAuditLog({
        businessId: user.activeBusinessId,
        actorUserId: dbUser.id,
        actorRole,
        action: 'LOGIN_2FA_SENT',
        reason: `6-digit Email 2FA code dispatched to ${maskedDestination} (${dispatch.mode || 'RESEND'})`,
        meta,
      });

      return {
        requiresTwoFactor: true,
        requires2FA: true,
        challengeToken,
        challengeId: challengeToken,
        defaultMethod: 'EMAIL_OTP',
        availableMethods: hasLinkedTotp
          ? ['EMAIL_OTP', 'AUTHENTICATOR_APP', 'RECOVERY_CODE']
          : ['EMAIL_OTP', 'RECOVERY_CODE'],
        channel: deliveryChannel,
        method: hasLinkedTotp ? 'BOTH' : 'EMAIL_OTP',
        maskedEmail: maskedDestination,
        maskedDestination,
        hasTotp: hasLinkedTotp,
        totpEnabled: hasLinkedTotp,
        emailSent: true,
        expiresInSeconds: ttlMinutes * 60,
        deliveryMode: dispatch.mode,
      };
    }

    const session = await this.buildSessionResponse(user.id, user.activeBusinessId, undefined, {
      ...meta,
      rotateActiveSession: true,
    });

    await this.writeAuthAuditLog({
      businessId: session.user.activeBusinessId,
      companyId: session.user.company?.id ?? null,
      storeId: session.user.activeStoreId ?? null,
      actorUserId: session.user.id,
      actorRole: session.user.platformRole ?? session.user.storeRole ?? 'STAFF',
      action: 'LOGIN_SUCCESS',
      reason: `Signed in as ${session.user.email}`,
      meta,
    });

    return session;
  }

  async verifyOtp(
    challengeToken: string,
    code: string,
    meta?: RequestMeta,
    requestedMethod?: TwoFactorVerifyMethod,
  ): Promise<LoginResult> {
    const cleanCode = String(code || '').trim();
    if (!challengeToken || !cleanCode) {
      throw new BadRequestException('Verification token and code are required');
    }

    const challenge = await this.prisma.authOtpChallenge.findUnique({
      where: { challengeToken },
      include: {
        user: {
          include: {
            memberships: { where: { isActive: true }, take: 1 },
          },
        },
      },
    });

    const EXPIRED_OTP_MSG = 'Verification code has expired (valid for 5 minutes). Please request a new code.';
    const REPLACED_OR_EXPIRED_MSG =
      'This code has expired or been replaced by a newer code. Please use the latest code sent to you.';

    if (!challenge || !challenge.user || !challenge.user.isActive) {
      throw new UnauthorizedException('Invalid or expired verification session. Please log in again.');
    }
    if (challenge.consumedAt) {
      throw new UnauthorizedException(REPLACED_OR_EXPIRED_MSG);
    }
    if (new Date() > challenge.expiresAt) {
      const now = new Date();
      const normalizedEmail = challenge.user.email.trim().toLowerCase();
      await this.prisma.$transaction([
        this.prisma.authOtpChallenge.update({
          where: { id: challenge.id },
          data: { consumedAt: now },
        }),
        this.prisma.verificationOtp.updateMany({
          where: {
            OR: [{ userId: challenge.userId }, { destination: normalizedEmail }],
            purpose: 'LOGIN_2FA',
            consumedAt: null,
          },
          data: { consumedAt: now },
        }),
      ]);
      throw new BadRequestException(EXPIRED_OTP_MSG);
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      throw new HttpException(
        {
          code: 'OTP_MAX_ATTEMPTS',
          message: 'Maximum verification attempts (5) exceeded. Please start a new login.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const dbUser = challenge.user;
    const effectiveSuperAdmin = Boolean(dbUser.isSuperAdmin && isMasterSuperAdminEmail(dbUser.email));
    const actorRole = effectiveSuperAdmin
      ? 'SUPER_ADMIN'
      : dbUser.isDharixManager
        ? 'DHARIX_MANAGER'
        : 'COMPANY_OWNER';

    const emailCodeWasSent = !challenge.codeHash.startsWith('UNSENT_EMAIL_OTP:');
    const hasLinkedTotp = Boolean(
      dbUser.totpSecret && (dbUser.totpEnabled || dbUser.twoFactorMethod === 'BOTH' || dbUser.twoFactorMethod === 'TOTP'),
    );

    if (requestedMethod === 'EMAIL_OTP' && !emailCodeWasSent) {
      throw new BadRequestException('No email verification code has been sent yet. Click "Send 6-digit code to my email instead" first.');
    }
    if (requestedMethod === 'AUTHENTICATOR_APP' && !hasLinkedTotp) {
      throw new BadRequestException('Authenticator App is not linked to this account.');
    }

    const allowEmailCheck = !requestedMethod || requestedMethod === 'EMAIL_OTP';
    const allowTotpCheck = !requestedMethod || requestedMethod === 'AUTHENTICATOR_APP';
    const allowRecoveryCheck = !requestedMethod || requestedMethod === 'RECOVERY_CODE';

    // 1. Check 6-digit Email OTP via HMAC-SHA256 + timingSafeEqual (only when an email code was sent)
    let verifiedBy: 'EMAIL_OTP' | 'TOTP' | 'RECOVERY_CODE' | null = null;
    if (allowEmailCheck && emailCodeWasSent && verifyOtpWithSecret(cleanCode, challenge.codeHash, challengeToken)) {
      verifiedBy = 'EMAIL_OTP';
    }
    // 2. Check RFC 6238 Authenticator App TOTP via otplib (±1 time-step tolerance)
    if (!verifiedBy && allowTotpCheck && hasLinkedTotp && dbUser.totpSecret) {
      try {
        const plainSecret = decryptSecret(dbUser.totpSecret);
        const totpResult = verifySync({
          secret: plainSecret,
          token: cleanCode.replace(/\s+/g, ''),
          epochTolerance: 30,
        });
        if (totpResult?.valid) {
          verifiedBy = 'TOTP';
        }
      } catch {
        // Ignore decrypt mismatch
      }
    }
    // 3. Check 8 One-Time Recovery Codes (consume on match)
    let matchedRecoveryIndex = -1;
    if (
      !verifiedBy &&
      allowRecoveryCheck &&
      Array.isArray(dbUser.twoFactorRecoveryCodes) &&
      dbUser.twoFactorRecoveryCodes.length > 0
    ) {
      matchedRecoveryIndex = dbUser.twoFactorRecoveryCodes.findIndex((hashed) =>
        verifyOtpOrRecoveryCode(cleanCode, hashed, 'recovery'),
      );
      if (matchedRecoveryIndex >= 0) {
        verifiedBy = 'RECOVERY_CODE';
      }
    }

    if (!verifiedBy) {
      const nextAttempts = challenge.attempts + 1;
      await this.prisma.authOtpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: nextAttempts },
      });

      await this.writeAuthAuditLog({
        businessId: dbUser.memberships?.[0]?.businessId,
        actorUserId: dbUser.id,
        actorRole,
        action: 'OTP_FAILED',
        reason: `Invalid 2FA verification code (attempt ${nextAttempts}/${challenge.maxAttempts})`,
        meta,
      });

      // Detect if user entered an older OTP that was replaced by a newer Resend / Login attempt
      const recentReplacedOtps = await this.prisma.verificationOtp.findMany({
        where: {
          userId: dbUser.id,
          purpose: 'LOGIN_2FA',
          consumedAt: { not: null },
          createdAt: { gte: new Date(Date.now() - 30 * 60 * 1000) },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { otpHash: true },
      });
      const recentOldChallenges = await this.prisma.authOtpChallenge.findMany({
        where: {
          userId: dbUser.id,
          createdAt: { gte: new Date(Date.now() - 30 * 60 * 1000) },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { challengeToken: true, codeHash: true },
      });

      const matchedOldOtp =
        recentReplacedOtps.some((row) => verifyOtpWithSecret(cleanCode, row.otpHash, challengeToken)) ||
        recentOldChallenges.some(
          (oldCh) =>
            oldCh.challengeToken !== challengeToken &&
            verifyOtpWithSecret(cleanCode, oldCh.codeHash, oldCh.challengeToken),
        );

      if (matchedOldOtp) {
        throw new UnauthorizedException(REPLACED_OR_EXPIRED_MSG);
      }

      const remaining = Math.max(0, challenge.maxAttempts - nextAttempts);
      throw new UnauthorizedException(
        remaining > 0
          ? `Invalid 2FA code. ${remaining} attempt(s) remaining.`
          : 'Maximum 2FA attempts reached. Challenge invalidated — please log in again.',
      );
    }

    await this.prisma.$transaction([
      this.prisma.authOtpChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      }),
      this.prisma.verificationOtp.updateMany({
        where: {
          userId: dbUser.id,
          purpose: 'LOGIN_2FA',
          otpHash: challenge.codeHash,
          consumedAt: null,
        },
        data: { consumedAt: new Date() },
      }),
    ]);

    const userUpdateData: { lastLoginAt: Date; twoFactorRecoveryCodes?: string[] } = {
      lastLoginAt: new Date(),
    };
    if (matchedRecoveryIndex >= 0) {
      const remainingCodes = [...dbUser.twoFactorRecoveryCodes];
      remainingCodes.splice(matchedRecoveryIndex, 1);
      userUpdateData.twoFactorRecoveryCodes = remainingCodes;
    }

    await this.prisma.user.update({
      where: { id: dbUser.id },
      data: userUpdateData,
    });

    const activeBusinessId = dbUser.memberships?.[0]?.businessId || '';
    const session = await this.buildSessionResponse(dbUser.id, activeBusinessId, undefined, {
      ...meta,
      rotateActiveSession: true,
    });

    await this.writeAuthAuditLog({
      businessId: session.user.activeBusinessId,
      companyId: session.user.company?.id ?? null,
      storeId: session.user.activeStoreId ?? null,
      actorUserId: dbUser.id,
      actorRole,
      action: 'LOGIN_SUCCESS',
      reason: `Signed in via 2FA (${verifiedBy}) as ${dbUser.email}`,
      meta,
    });

    if (effectiveSuperAdmin) {
      sendSecurityNotification({
        event: 'SUPER_ADMIN_LOGIN',
        subject: `Master Super Admin Signed In (${verifiedBy})`,
        body: `${dbUser.email} completed 2FA (${verifiedBy}) from IP ${meta?.ipAddress || 'local'}.`,
      });
    }

    return session;
  }

  async resendOtp(challengeToken: string, meta?: RequestMeta) {
    const challenge = await this.prisma.authOtpChallenge.findUnique({
      where: { challengeToken },
      include: { user: true },
    });
    if (!challenge || challenge.consumedAt || !challenge.user?.isActive) {
      throw new UnauthorizedException('Verification session expired. Please sign in again.');
    }

    const now = new Date();
    let otpCode = randomInt(100000, 999999).toString();
    let codeHash = hashOtpWithSecret(otpCode, challengeToken);
    // Guarantee the newly generated 6-digit code never repeats the previous code
    if (codeHash === challenge.codeHash) {
      otpCode = randomInt(100000, 999999).toString();
      codeHash = hashOtpWithSecret(otpCode, challengeToken);
    }
    const ttlMinutes = 5;
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);

    // Email-only dispatch via Resend HTTP API
    const deliveryChannel: 'EMAIL' = 'EMAIL';
    const deliveryDest = challenge.user.email.trim().toLowerCase();
    const maskedDest = maskEmail(deliveryDest);

    await this.prisma.$transaction([
      // Immediately invalidate all previous unused LOGIN_2FA OTPs for this user / normalized email
      this.prisma.verificationOtp.updateMany({
        where: {
          OR: [{ userId: challenge.user.id }, { destination: deliveryDest }],
          purpose: 'LOGIN_2FA',
          consumedAt: null,
        },
        data: { consumedAt: now },
      }),
      this.prisma.authOtpChallenge.update({
        where: { id: challenge.id },
        data: { codeHash, attempts: 0, expiresAt },
      }),
      this.prisma.verificationOtp.create({
        data: {
          userId: challenge.user.id,
          channel: deliveryChannel,
          destination: deliveryDest,
          purpose: 'LOGIN_2FA',
          otpHash: codeHash,
          attempts: 0,
          expiresAt,
        },
      }),
    ]);

    const dispatch = this.otpService
      ? await this.otpService.sendEmailOtp(
          deliveryDest,
          otpCode,
          'LOGIN_2FA',
          challenge.user.name,
        )
      : { delivered: true, mode: 'DEV_CONSOLE' as const };

    if (!dispatch.delivered) {
      throw new HttpException(
        { message: dispatch.errorMessage || 'Verification code delivery failed. Please try again or use your alternate contact.' },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const effectiveSuperAdmin = Boolean(
      challenge.user.isSuperAdmin && isMasterSuperAdminEmail(challenge.user.email),
    );
    await this.writeAuthAuditLog({
      actorUserId: challenge.user.id,
      actorRole: effectiveSuperAdmin
        ? 'SUPER_ADMIN'
        : challenge.user.isDharixManager
          ? 'DHARIX_MANAGER'
          : 'COMPANY_OWNER',
      action: 'LOGIN_2FA_SENT',
      reason: `On-demand 6-digit Email 2FA code dispatched to ${maskedDest} (${dispatch.mode || 'RESEND'})`,
      meta,
    });

    return {
      resent: true,
      emailSent: true,
      channel: deliveryChannel,
      maskedEmail: maskedDest,
      maskedDestination: maskedDest,
      expiresInSeconds: ttlMinutes * 60,
      deliveryMode: dispatch.mode,
    };
  }

  // --- Security Settings, TOTP Setup & Active Sessions Management ---

  async getSecurityProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phoneNumber: true,
        emailVerified: true,
        phoneVerified: true,
        mustChangePassword: true,
        passwordChangedAt: true,
        name: true,
        isSuperAdmin: true,
        isDharixManager: true,
        twoFactorEnabled: true,
        twoFactorMethod: true,
        twoFactorChannel: true,
        preferredTwoFactorMethod: true,
        totpEnabled: true,
        totpSecret: true,
        twoFactorRecoveryCodes: true,
        tokenVersion: true,
        lastLoginIp: true,
        enforceSingleIp: true,
      },
    });
    if (!user) throw new UnauthorizedException('User not found');

    const sessions = await this.prisma.refreshToken.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        familyId: true,
        ipAddress: true,
        userAgent: true,
        lastUsedAt: true,
        createdAt: true,
        expiresAt: true,
      },
    });

    const isMaster = Boolean(user.isSuperAdmin && isMasterSuperAdminEmail(user.email));
    const isPlatformUser = isMaster || Boolean(user.isDharixManager);
    const strictIpLockEnabled =
      (process.env.ENABLE_STRICT_IP_LOCK || '').toLowerCase() === 'true';

    return {
      email: user.email,
      phoneNumber: user.phoneNumber ?? null,
      emailVerified: Boolean(user.emailVerified),
      phoneVerified: Boolean(user.phoneVerified),
      mustChangePassword: Boolean(user.mustChangePassword),
      passwordChangedAt: user.passwordChangedAt ?? null,
      isMasterSuperAdmin: isMaster,
      twoFactorEnforced: isPlatformUser,
      twoFactorEnabled: isPlatformUser ? true : Boolean(user.twoFactorEnabled),
      twoFactorMethod: user.twoFactorMethod || 'EMAIL_OTP',
      twoFactorChannel: isPlatformUser
        ? user.twoFactorChannel && user.twoFactorChannel !== 'NONE'
          ? user.twoFactorChannel
          : 'EMAIL'
        : user.twoFactorChannel || 'NONE',
      totpEnabled: Boolean(user.totpSecret && (user.totpEnabled || user.twoFactorMethod === 'BOTH' || user.twoFactorMethod === 'TOTP')),
      hasTotpConfigured: Boolean(user.totpSecret && (user.totpEnabled || user.twoFactorMethod === 'BOTH' || user.twoFactorMethod === 'TOTP')),
      preferredTwoFactorMethod:
        user.preferredTwoFactorMethod === 'AUTHENTICATOR_APP' &&
        Boolean(user.totpSecret && (user.totpEnabled || user.twoFactorMethod === 'BOTH' || user.twoFactorMethod === 'TOTP'))
          ? 'AUTHENTICATOR_APP'
          : 'EMAIL_OTP',
      recoveryCodesRemaining: user.twoFactorRecoveryCodes?.length ?? 0,
      tokenVersion: user.tokenVersion,
      enforceSingleIp: strictIpLockEnabled,
      globalSingleIpEnforced: strictIpLockEnabled,
      lastLoginIp: user.lastLoginIp ? normalizeClientIp(user.lastLoginIp) : null,
      activeSessions: sessions.map((s) => ({
        ...s,
        ipAddress: normalizeClientIp(s.ipAddress),
      })),
    };
  }

  async toggleSingleIpLock(userId: string, enabled: boolean, meta?: RequestMeta) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isSuperAdmin: true,
        isDharixManager: true,
        lastLoginIp: true,
      },
    });
    if (!user) throw new UnauthorizedException('User not found');

    const globalSingleIpEnforced =
      (process.env.ENFORCE_SINGLE_IP || '').toLowerCase() === 'true';

    const resolvedIp = meta?.ipAddress
      ? normalizeClientIp(meta.ipAddress)
      : user.lastLoginIp
        ? normalizeClientIp(user.lastLoginIp)
        : null;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        enforceSingleIp: Boolean(enabled),
        ...(resolvedIp ? { lastLoginIp: resolvedIp } : {}),
      },
    });

    const isMaster = Boolean(user.isSuperAdmin && isMasterSuperAdminEmail(user.email));
    await this.writeAuthAuditLog({
      actorUserId: userId,
      actorRole: isMaster
        ? 'SUPER_ADMIN'
        : user.isDharixManager
          ? 'DHARIX_MANAGER'
          : 'COMPANY_OWNER',
      action: 'SINGLE_IP_LOCK_UPDATED',
      reason: `Single-IP Session Lock ${enabled ? 'enabled' : 'disabled'} for ${user.email}`,
      meta,
    });

    return {
      enforceSingleIp: globalSingleIpEnforced || Boolean(enabled),
      userPreference: Boolean(enabled),
      globalSingleIpEnforced,
    };
  }

  async initiateTotpSetup(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (!user) throw new UnauthorizedException('User not found');

    const secret = generateSecret();
    const otpauthUrl = `otpauth://totp/Dharix:${encodeURIComponent(user.email)}?secret=${secret}&issuer=Dharix`;
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0B1E3B',
        light: '#FFFFFF',
      },
    });

    // Store encrypted pending secret in PostgreSQL WITHOUT enabling TOTP until verified
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpPendingSecret: encryptSecret(secret),
      },
    });

    return {
      qrCodeDataUrl,
      manualKey: secret,
      otpauthUrl,
      // Backward-compatible aliases
      secret,
      otpauthUri: otpauthUrl,
      email: user.email,
      issuer: 'Dharix',
    };
  }

  async verifyTotpSetup(
    userId: string,
    code: string,
    meta?: RequestMeta,
    fallbackSecret?: string,
  ) {
    const cleanCode = String(code || '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      throw new BadRequestException('Invalid authenticator code. Please check your app time sync and try again.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isSuperAdmin: true,
        isDharixManager: true,
        totpPendingSecret: true,
        memberships: { where: { isActive: true }, take: 1, select: { businessId: true } },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');

    let plainSecret: string | null = null;
    if (user.totpPendingSecret) {
      try {
        plainSecret = decryptSecret(user.totpPendingSecret);
      } catch {
        plainSecret = null;
      }
    }
    if (!plainSecret && fallbackSecret) {
      plainSecret = String(fallbackSecret).trim().toUpperCase();
    }
    if (!plainSecret || plainSecret.length < 16) {
      throw new BadRequestException('No pending authenticator setup found. Please click Setup Authenticator App (QR) first.');
    }

    const verification = verifySync({
      secret: plainSecret,
      token: cleanCode,
      epochTolerance: 30,
    });
    if (!verification?.valid) {
      throw new BadRequestException('Invalid authenticator code. Please check your app time sync and try again.');
    }

    const recovery = generateRecoveryCodes(8);
    const encrypted = encryptSecret(plainSecret);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpSecret: encrypted,
        totpPendingSecret: null,
        totpEnabled: true,
        twoFactorEnabled: true,
        twoFactorMethod: 'BOTH',
        twoFactorChannel: 'TOTP',
        preferredTwoFactorMethod: 'AUTHENTICATOR_APP',
        twoFactorRecoveryCodes: recovery.hashed,
      },
    });

    const isMaster = Boolean(user.isSuperAdmin && isMasterSuperAdminEmail(user.email));
    await this.writeAuthAuditLog({
      businessId: user.memberships?.[0]?.businessId ?? null,
      actorUserId: userId,
      actorRole: isMaster ? 'SUPER_ADMIN' : user.isDharixManager ? 'DHARIX_MANAGER' : 'COMPANY_OWNER',
      action: 'TOTP_ENABLED',
      reason: `Authenticator App (RFC 6238 TOTP) linked and verified for ${user.email}`,
      meta,
    });

    return {
      enabled: true,
      totpEnabled: true,
      method: 'BOTH',
      recoveryCodes: recovery.plain,
    };
  }

  async disableTotp(userId: string, currentPassword?: string, meta?: RequestMeta) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        isSuperAdmin: true,
        isDharixManager: true,
        emailVerified: true,
        twoFactorChannel: true,
        memberships: { where: { isActive: true }, take: 1, select: { businessId: true } },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');

    const isMaster = Boolean(user.isSuperAdmin && isMasterSuperAdminEmail(user.email));
    if (isMaster) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Master Super Admin 2FA is permanently enforced. Use Re-link Authenticator App to switch devices.',
      });
    }

    if (currentPassword && currentPassword.trim()) {
      const ok = await this.hashService.compare(currentPassword, user.passwordHash);
      if (!ok) {
        throw new UnauthorizedException('Incorrect password.');
      }
    }

    const keepMandatoryEmail2fa = Boolean(user.isDharixManager);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpEnabled: false,
        totpSecret: null,
        totpPendingSecret: null,
        twoFactorMethod: 'EMAIL_OTP',
        twoFactorChannel: keepMandatoryEmail2fa ? 'EMAIL' : 'NONE',
        preferredTwoFactorMethod: 'EMAIL_OTP',
        twoFactorEnabled: keepMandatoryEmail2fa,
      },
    });

    await this.writeAuthAuditLog({
      businessId: user.memberships?.[0]?.businessId ?? null,
      actorUserId: userId,
      actorRole: user.isDharixManager ? 'DHARIX_MANAGER' : 'COMPANY_OWNER',
      action: 'TOTP_DISABLED',
      reason: `Authenticator App (TOTP) unlinked for ${user.email}`,
      meta,
    });

    return {
      totpEnabled: false,
      preferredTwoFactorMethod: 'EMAIL_OTP' as const,
      twoFactorEnabled: keepMandatoryEmail2fa,
    };
  }

  async setPreferredTwoFactorMethod(
    userId: string,
    method: 'EMAIL_OTP' | 'AUTHENTICATOR_APP',
    meta?: RequestMeta,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isSuperAdmin: true,
        isDharixManager: true,
        totpEnabled: true,
        totpSecret: true,
        twoFactorMethod: true,
        memberships: { where: { isActive: true }, take: 1, select: { businessId: true } },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');

    const hasLinkedTotp = Boolean(
      user.totpSecret && (user.totpEnabled || user.twoFactorMethod === 'BOTH' || user.twoFactorMethod === 'TOTP'),
    );

    if (method === 'AUTHENTICATOR_APP' && !hasLinkedTotp) {
      throw new BadRequestException('Please link an Authenticator App first.');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        preferredTwoFactorMethod: method,
        twoFactorChannel: method === 'AUTHENTICATOR_APP' ? 'TOTP' : 'EMAIL',
      },
    });

    const isMaster = Boolean(user.isSuperAdmin && isMasterSuperAdminEmail(user.email));
    await this.writeAuthAuditLog({
      businessId: user.memberships?.[0]?.businessId ?? null,
      actorUserId: userId,
      actorRole: isMaster ? 'SUPER_ADMIN' : user.isDharixManager ? 'DHARIX_MANAGER' : 'COMPANY_OWNER',
      action: 'TWO_FACTOR_METHOD_UPDATED',
      reason: `Default 2FA login method changed to ${method === 'AUTHENTICATOR_APP' ? 'Authenticator App (TOTP)' : 'Email OTP'} for ${user.email}`,
      meta,
    });

    return {
      preferredTwoFactorMethod: method,
    };
  }

  async confirmTotpSetup(userId: string, secret: string, code: string, meta?: RequestMeta) {
    return this.verifyTotpSetup(userId, code, meta, secret);
  }

  async toggleTwoFactor(
    userId: string,
    enabled: boolean,
    method?: string,
    channel?: string,
    currentPassword?: string,
    meta?: RequestMeta,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        phoneNumber: true,
        emailVerified: true,
        phoneVerified: true,
        isSuperAdmin: true,
        isDharixManager: true,
        twoFactorRecoveryCodes: true,
        memberships: { where: { isActive: true }, take: 1, select: { businessId: true } },
      },
    });
    if (!user) throw new UnauthorizedException('User not found');

    const isMaster = Boolean(user.isSuperAdmin && isMasterSuperAdminEmail(user.email));
    const isPlatformMandatory = isMaster || Boolean(user.isDharixManager);

    if (!enabled && isPlatformMandatory) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message:
          'Email 2FA is permanently enforced for Platform Super Admin and Dharix Account Manager accounts and cannot be disabled.',
      });
    }

    const resolvedChannel = !enabled
      ? 'NONE'
      : channel && ['EMAIL', 'SMS_WHATSAPP', 'TOTP'].includes(channel)
        ? channel
        : method === 'TOTP'
          ? 'TOTP'
          : 'EMAIL';

    if (enabled && resolvedChannel === 'EMAIL' && (!user.emailVerified || !user.email?.includes('@'))) {
      throw new BadRequestException(
        'Verify your email address above before enabling Email 2FA.',
      );
    }

    if (enabled && resolvedChannel === 'SMS_WHATSAPP' && !user.phoneNumber) {
      throw new BadRequestException('Add and verify your mobile number before selecting Phone SMS/WhatsApp 2FA.');
    }

    // Store users disabling 2FA must confirm their current password
    if (!enabled) {
      if (!currentPassword || !currentPassword.trim()) {
        throw new BadRequestException('Please confirm your current password to turn off Email 2FA.');
      }
      const passwordOk = await this.hashService.compare(currentPassword, user.passwordHash);
      if (!passwordOk) {
        throw new UnauthorizedException('Incorrect password. Two-Factor Authentication remains enabled.');
      }
    }

    let plainRecoveryCodes: string[] | undefined;
    const updateData: {
      twoFactorEnabled: boolean;
      twoFactorMethod?: string;
      twoFactorChannel: string;
      twoFactorRecoveryCodes?: string[];
    } = {
      twoFactorEnabled: enabled,
      twoFactorChannel: resolvedChannel,
      ...(method && ['EMAIL_OTP', 'TOTP', 'BOTH'].includes(method) ? { twoFactorMethod: method } : {}),
    };

    if (enabled && (!user.twoFactorRecoveryCodes || user.twoFactorRecoveryCodes.length === 0)) {
      const generated = generateRecoveryCodes(8);
      updateData.twoFactorRecoveryCodes = generated.hashed;
      plainRecoveryCodes = generated.plain;
    }

    await this.prisma.user.update({ where: { id: userId }, data: updateData });

    await this.writeAuthAuditLog({
      businessId: user.memberships?.[0]?.businessId ?? null,
      actorUserId: userId,
      actorRole: isMaster ? 'SUPER_ADMIN' : user.isDharixManager ? 'DHARIX_MANAGER' : 'STORE_USER',
      action: enabled ? 'TWO_FACTOR_ENABLED' : 'TWO_FACTOR_DISABLED',
      reason: enabled
        ? `Optional 2FA enabled (${resolvedChannel}) for ${user.email}`
        : `Optional 2FA disabled after password confirmation for ${user.email}`,
      meta,
    });

    return {
      twoFactorEnabled: enabled,
      twoFactorMethod: updateData.twoFactorMethod || 'EMAIL_OTP',
      twoFactorChannel: resolvedChannel,
      ...(plainRecoveryCodes ? { recoveryCodes: plainRecoveryCodes } : {}),
    };
  }

  // --- Real-Time Email / Phone Contact Verification OTP ---

  async sendContactVerificationOtp(
    userId: string,
    channel: 'EMAIL' | 'SMS_WHATSAPP',
    rawDestination: string,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    let destination = '';
    let maskedDestination = '';

    if (channel === 'EMAIL') {
      destination = String(rawDestination || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)) {
        throw new BadRequestException('Please enter a valid email address.');
      }
      const conflict = await this.prisma.user.findFirst({
        where: { email: destination, id: { not: userId } },
      });
      if (conflict) {
        throw new ConflictException('This email address is already linked to another account.');
      }
      maskedDestination = maskEmail(destination);
    } else {
      const normalized = normalizePhoneE164(rawDestination);
      if (!normalized) {
        throw new BadRequestException('Please enter a valid Pakistani or international mobile number (e.g. 0300-1234567 or +923001234567).');
      }
      const conflict = await this.prisma.user.findFirst({
        where: { phoneNumber: normalized, id: { not: userId } },
      });
      if (conflict) {
        throw new ConflictException('This mobile number is already linked to another account.');
      }
      destination = normalized;
      maskedDestination = maskPhone(normalized);
    }

    const now = new Date();
    const otpCode = randomInt(100000, 999999).toString();
    const ttlMinutes = 5;
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);
    const [, otpRecord] = await this.prisma.$transaction([
      // Invalidate any previous unused VERIFY_CONTACT OTPs for this user or normalized destination
      this.prisma.verificationOtp.updateMany({
        where: {
          OR: [{ userId }, { destination }],
          channel,
          purpose: 'VERIFY_CONTACT',
          consumedAt: null,
        },
        data: { consumedAt: now },
      }),
      this.prisma.verificationOtp.create({
        data: {
          userId,
          channel,
          destination,
          purpose: 'VERIFY_CONTACT',
          otpHash: hashOtpWithSecret(otpCode, `verify:${userId}:${destination}`),
          expiresAt,
        },
      }),
    ]);

    const dispatch = this.otpService
      ? await this.otpService.sendOtp({
          channel,
          destination,
          otpCode,
          purpose: 'VERIFY_CONTACT',
          recipientName: user.name,
        })
      : { delivered: true, mode: 'DEV_CONSOLE' as const };

    if (!dispatch.delivered) {
      throw new HttpException(
        { message: dispatch.errorMessage || 'Verification code delivery failed. Please try again or use your alternate contact.' },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    return {
      sent: true,
      otpId: otpRecord.id,
      channel,
      destination,
      maskedDestination,
      expiresInSeconds: ttlMinutes * 60,
      deliveryMode: dispatch.mode,
    };
  }

  async verifyContactOtp(
    userId: string,
    channel: 'EMAIL' | 'SMS_WHATSAPP',
    rawDestination: string,
    code: string,
    meta?: RequestMeta,
  ) {
    const destination =
      channel === 'EMAIL'
        ? String(rawDestination || '').trim().toLowerCase()
        : normalizePhoneE164(rawDestination) || '';
    if (!destination) throw new BadRequestException('Invalid destination');

    const otpRecord = await this.prisma.verificationOtp.findFirst({
      where: {
        userId,
        channel,
        destination,
        purpose: 'VERIFY_CONTACT',
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otpRecord) {
      throw new BadRequestException('Verification code not found or already used. Please request a new code.');
    }
    if (new Date() > otpRecord.expiresAt) {
      await this.prisma.verificationOtp.update({
        where: { id: otpRecord.id },
        data: { consumedAt: new Date() },
      });
      throw new BadRequestException('Verification code has expired (valid for 5 minutes). Please request a new code.');
    }
    if (otpRecord.attempts >= 5) {
      throw new HttpException(
        { message: 'Maximum verification attempts (5) exceeded. Please request a new code.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const valid = verifyOtpWithSecret(code, otpRecord.otpHash, `verify:${userId}:${destination}`);
    if (!valid) {
      await this.prisma.verificationOtp.update({
        where: { id: otpRecord.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException(`Invalid 6-digit code. ${Math.max(0, 4 - otpRecord.attempts)} attempt(s) left.`);
    }

    await this.prisma.verificationOtp.update({
      where: { id: otpRecord.id },
      data: { consumedAt: new Date() },
    });

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data:
        channel === 'EMAIL'
          ? { email: destination, emailVerified: true }
          : { phoneNumber: destination, phoneVerified: true },
      select: { email: true, phoneNumber: true, emailVerified: true, phoneVerified: true, isSuperAdmin: true, isDharixManager: true },
    });

    await this.writeAuthAuditLog({
      actorUserId: userId,
      actorRole: updated.isSuperAdmin ? 'SUPER_ADMIN' : updated.isDharixManager ? 'DHARIX_MANAGER' : 'STAFF',
      action: 'CONTACT_VERIFIED',
      reason: `Verified ${channel} contact (${channel === 'EMAIL' ? maskEmail(destination) : maskPhone(destination)})`,
      meta,
    });

    return {
      verified: true,
      channel,
      email: updated.email,
      phoneNumber: updated.phoneNumber,
      emailVerified: updated.emailVerified,
      phoneVerified: updated.phoneVerified,
    };
  }

  // --- Strong Password Change & Self-Serve /forgot-password Flow ---

  async changePassword(userId: string, currentPassword: string | undefined, newPassword: string, meta?: RequestMeta) {
    const check = validateStrongPassword(newPassword);
    if (!check.valid) {
      throw new BadRequestException(`Password must contain ${check.errors.join(', ')}.`);
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    if (!user.mustChangePassword) {
      if (!currentPassword) {
        throw new BadRequestException('Current password is required.');
      }
      const matches = await this.hashService.compare(currentPassword, user.passwordHash);
      if (!matches) {
        throw new UnauthorizedException('Current password is incorrect.');
      }
    }

    const passwordHash = await this.hashService.hash(newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        mustChangePassword: false,
      },
    });

    await this.writeAuthAuditLog({
      actorUserId: userId,
      actorRole: user.isSuperAdmin ? 'SUPER_ADMIN' : user.isDharixManager ? 'DHARIX_MANAGER' : 'STAFF',
      action: 'PASSWORD_CHANGED',
      reason: `User ${user.email} updated their password`,
      meta,
    });

    return { updated: true, message: 'Password updated successfully.' };
  }

  async requestPasswordReset(identifier: string, meta?: RequestMeta) {
    const raw = String(identifier || '').trim();
    if (!raw) throw new BadRequestException('Enter your Email, Store Staff ID, or Mobile Number.');

    const cleanEmail = raw.toLowerCase();
    const normalizedPhone = normalizePhoneE164(raw);

    let user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email: cleanEmail },
          ...(normalizedPhone ? [{ phoneNumber: normalizedPhone }] : []),
        ],
      },
    });

    if (!user && typeof this.prisma.storeUser?.findFirst === 'function') {
      const su = await this.prisma.storeUser.findFirst({
        where: { storeStaffCode: { equals: raw, mode: 'insensitive' }, isActive: true },
        include: { user: true },
      });
      if (su?.user) user = su.user;
    }

    if (!user || !user.isActive) {
      throw new BadRequestException('No active account matched that Email, Staff ID, or Mobile Number.');
    }

    // Prefer verified Email; fallback to verified Phone; fallback to available Email or Phone
    let channel: 'EMAIL' | 'SMS_WHATSAPP' = 'EMAIL';
    let destination = user.email;
    if (user.emailVerified && user.email) {
      channel = 'EMAIL';
      destination = user.email;
    } else if (user.phoneVerified && user.phoneNumber) {
      channel = 'SMS_WHATSAPP';
      destination = user.phoneNumber;
    } else if (user.phoneNumber && !user.email?.includes('@')) {
      channel = 'SMS_WHATSAPP';
      destination = user.phoneNumber;
    } else if (user.email) {
      channel = 'EMAIL';
      destination = user.email;
    } else if (user.phoneNumber) {
      channel = 'SMS_WHATSAPP';
      destination = user.phoneNumber;
    } else {
      throw new BadRequestException('No recovery email or phone number is linked to this account. Ask your Store Owner or Dharix Manager to reset it.');
    }

    const now = new Date();
    const normalizedDest = channel === 'EMAIL' ? destination.trim().toLowerCase() : destination;
    const otpCode = randomInt(100000, 999999).toString();
    const ttlMinutes = 5;
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);
    const [, otpRecord] = await this.prisma.$transaction([
      // Invalidate any previous unused PASSWORD_RESET OTPs for this user or normalized destination
      this.prisma.verificationOtp.updateMany({
        where: {
          OR: [{ userId: user.id }, { destination: normalizedDest }],
          purpose: 'PASSWORD_RESET',
          consumedAt: null,
        },
        data: { consumedAt: now },
      }),
      this.prisma.verificationOtp.create({
        data: {
          userId: user.id,
          channel,
          destination: normalizedDest,
          purpose: 'PASSWORD_RESET',
          otpHash: hashOtpWithSecret(otpCode, `reset:${user.id}`),
          expiresAt,
        },
      }),
    ]);

    const dispatch = this.otpService
      ? await this.otpService.sendOtp({
          channel,
          destination: normalizedDest,
          otpCode,
          purpose: 'PASSWORD_RESET',
          recipientName: user.name,
        })
      : { delivered: true, mode: 'DEV_CONSOLE' as const };

    if (!dispatch.delivered) {
      throw new HttpException(
        { message: dispatch.errorMessage || 'Verification code delivery failed. Please try again or use your alternate contact.' },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const maskedDestination = channel === 'EMAIL' ? maskEmail(destination) : maskPhone(destination);
    await this.writeAuthAuditLog({
      actorUserId: user.id,
      actorRole: user.isSuperAdmin ? 'SUPER_ADMIN' : user.isDharixManager ? 'DHARIX_MANAGER' : 'STAFF',
      action: 'OTP_SENT',
      reason: `Password reset OTP sent via ${channel} to ${maskedDestination}`,
      meta,
    });

    return {
      sent: true,
      resetToken: otpRecord.id,
      channel,
      maskedDestination,
      expiresInSeconds: ttlMinutes * 60,
      deliveryMode: dispatch.mode,
    };
  }

  async completePasswordReset(resetToken: string, code: string, newPassword: string, meta?: RequestMeta) {
    const check = validateStrongPassword(newPassword);
    if (!check.valid) {
      throw new BadRequestException(`New password must contain ${check.errors.join(', ')}.`);
    }

    const otpRecord = await this.prisma.verificationOtp.findUnique({
      where: { id: resetToken },
      include: { user: true },
    });

    if (!otpRecord || otpRecord.purpose !== 'PASSWORD_RESET' || otpRecord.consumedAt || !otpRecord.user?.isActive) {
      throw new BadRequestException('Invalid or expired password reset session. Request a new code.');
    }
    if (new Date() > otpRecord.expiresAt) {
      await this.prisma.verificationOtp.update({
        where: { id: otpRecord.id },
        data: { consumedAt: new Date() },
      });
      throw new BadRequestException('Verification code has expired (valid for 5 minutes). Please request a new code.');
    }
    if (otpRecord.attempts >= 5) {
      throw new HttpException(
        { message: 'Maximum OTP attempts (5) exceeded. Please request a fresh password reset.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const valid = verifyOtpWithSecret(code, otpRecord.otpHash, `reset:${otpRecord.userId}`);
    if (!valid) {
      await this.prisma.verificationOtp.update({
        where: { id: otpRecord.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException(`Invalid 6-digit OTP code. ${Math.max(0, 4 - otpRecord.attempts)} attempt(s) left.`);
    }

    const passwordHash = await this.hashService.hash(newPassword);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.verificationOtp.update({
        where: { id: otpRecord.id },
        data: { consumedAt: now },
      }),
      this.prisma.user.update({
        where: { id: otpRecord.userId },
        data: {
          passwordHash,
          passwordChangedAt: now,
          mustChangePassword: false,
          failedLoginAttempts: 0,
          lockedUntil: null,
          tokenVersion: { increment: 1 },
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: otpRecord.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    await this.writeAuthAuditLog({
      actorUserId: otpRecord.userId,
      actorRole: otpRecord.user.isSuperAdmin
        ? 'SUPER_ADMIN'
        : otpRecord.user.isDharixManager
          ? 'DHARIX_MANAGER'
          : 'STAFF',
      action: 'PASSWORD_CHANGED',
      reason: `Self-serve password reset completed via ${otpRecord.channel} (all previous sessions invalidated)`,
      meta,
    });

    return {
      reset: true,
      message: 'Password reset successfully. All older sessions have been signed out.',
    };
  }

  async regenerateRecoveryCodes(userId: string) {
    const generated = generateRecoveryCodes(8);
    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorRecoveryCodes: generated.hashed },
    });
    return { recoveryCodes: generated.plain };
  }

  async revokeSession(userId: string, sessionId: string) {
    const token = await this.prisma.refreshToken.findFirst({
      where: { id: sessionId, userId },
    });
    if (!token) throw new BadRequestException('Session not found');
    await this.prisma.refreshToken.update({
      where: { id: token.id },
      data: { revokedAt: new Date() },
    });
    return { revoked: true, sessionId };
  }

  async revokeAllSessions(userId: string, meta?: RequestMeta) {
    const now = new Date();
    const [updatedUser] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { tokenVersion: { increment: 1 } },
        select: { email: true, tokenVersion: true, isSuperAdmin: true, isDharixManager: true },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    await this.writeAuthAuditLog({
      actorUserId: userId,
      actorRole: updatedUser.isSuperAdmin
        ? 'SUPER_ADMIN'
        : updatedUser.isDharixManager
          ? 'DHARIX_MANAGER'
          : 'COMPANY_OWNER',
      action: 'ALL_SESSIONS_REVOKED',
      reason: `Logged out all devices (tokenVersion -> ${updatedUser.tokenVersion})`,
      meta,
    });

    return {
      revokedAll: true,
      tokenVersion: updatedUser.tokenVersion,
    };
  }

  async register(data: RegisterInput, meta?: RequestMeta): Promise<LoginResult> {
    const cleanEmail = data.email.trim().toLowerCase();
    const ownerName = (data.ownerName || data.name || '').trim();
    const companyName = (data.companyName || data.businessName || '').trim();

    if (ownerName.length < 2) {
      throw new BadRequestException('Owner full name must be at least 2 characters.');
    }
    if (companyName.length < 2) {
      throw new BadRequestException('Company / Store name must be at least 2 characters.');
    }

    const pwCheck = validateStrongPassword(data.password);
    if (!pwCheck.valid) {
      throw new BadRequestException(`Password must contain ${pwCheck.errors.join(', ')}.`);
    }

    const existing = await this.prisma.user.findFirst({ where: { email: cleanEmail } });
    if (existing) {
      throw new ConflictException('An account with this email address is already registered.');
    }

    const rawPhone = data.phone?.trim() || null;
    const normalizedPhone = rawPhone ? normalizePhoneE164(rawPhone) : null;
    if (normalizedPhone) {
      const existingPhone = await this.prisma.user.findFirst({
        where: { phoneNumber: normalizedPhone },
      });
      if (existingPhone) {
        throw new ConflictException('This phone / WhatsApp number is already registered with another account.');
      }
    }

    const baseSlug = this.slugify(companyName);
    const [existingSlug, existingCompanyName] = await Promise.all([
      this.prisma.business.findFirst({ where: { slug: baseSlug } }),
      this.prisma.company.findFirst({ where: { name: { equals: companyName, mode: 'insensitive' } } }),
    ]);
    if (existingSlug || existingCompanyName) {
      throw new ConflictException('A store or company with this name is already registered. Please choose another name.');
    }

    // Validate selectedPlanTier against active PlatformPlanConfig tiers
    const requestedTier = (data.selectedPlanTier || 'TRIAL').toUpperCase() as
      | 'TRIAL'
      | 'SIMPLE_SHOP'
      | 'BASIC'
      | 'PRO'
      | 'ENTERPRISE';
    const validTiers = new Set(['TRIAL', 'SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE']);
    if (!validTiers.has(requestedTier)) {
      throw new BadRequestException('Invalid subscription plan selected. Please choose an active plan.');
    }

    let selectedPlanCfg: {
      tier: string;
      maxStores: number | null;
      maxUsersPerStore: number | null;
      featureFlags: unknown;
      isActive: boolean;
    } | null = null;
    let trialPlanCfg: { featureFlags: unknown; maxStores: number | null; maxUsersPerStore: number | null } | null =
      null;

    if (typeof this.prisma.platformPlanConfig?.findMany === 'function') {
      const allConfigs = await this.prisma.platformPlanConfig.findMany();
      if (allConfigs.length > 0) {
        const matched = allConfigs.find((c) => c.tier === requestedTier);
        if (!matched || !matched.isActive) {
          throw new BadRequestException(
            `The selected subscription plan (${requestedTier}) is currently unavailable. Please choose another plan.`,
          );
        }
        selectedPlanCfg = matched;
        trialPlanCfg = allConfigs.find((c) => c.tier === 'TRIAL') ?? matched;
      }
    }

    // Validate optional DHARIX_MANAGER referral ID
    const rawReferral = data.referredByManagerId?.trim() || '';
    let verifiedManagerId: string | null = null;
    if (rawReferral) {
      const cleanRefLower = rawReferral.toLowerCase();
      const managers = await this.prisma.user.findMany({
        where: { isDharixManager: true, isActive: true },
        select: { id: true, email: true, name: true },
      });
      const strippedPrefix = cleanRefLower.replace(/^dm[-_]?/i, '');
      const matchedManager = managers.find(
        (m) =>
          m.id.toLowerCase() === cleanRefLower ||
          m.email.toLowerCase() === cleanRefLower ||
          (strippedPrefix.length >= 6 && m.id.toLowerCase().startsWith(strippedPrefix)),
      );
      if (!matchedManager) {
        throw new BadRequestException(
          'Invalid Dharix Manager referral ID. Please verify the ID/email with your representative or leave it blank.',
        );
      }
      verifiedManagerId = matchedManager.id;
    }

    const passwordHash = await this.hashService.hash(data.password);
    const branchCity = (data.branchCity || data.city || '').trim() || 'Lahore';
    const branchAddress = (data.branchAddress || data.address || '').trim() || null;
    const cleanNtn = data.ntnNumber?.trim() || null;
    const cleanBusinessType = data.businessType || null;
    const initialStoreName = data.storeName?.trim() || companyName;

    const trialFlags = (trialPlanCfg?.featureFlags ?? {}) as Record<string, unknown>;
    const trialDays = Math.max(1, Number(trialFlags.trialDurationDays ?? 3) || 3);
    const trialEndsAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);
    const planMaxStores = selectedPlanCfg ? selectedPlanCfg.maxStores : 1;
    const planMaxUsers = selectedPlanCfg ? selectedPlanCfg.maxUsersPerStore : 2;

    let result: {
      user: { id: string };
      business: { id: string };
      initialStore: { id: string };
    };

    try {
      result = await this.prisma.$transaction(async (tx) => {
        const business = await tx.business.create({
          data: {
            name: companyName,
            slug: baseSlug,
            address: branchAddress || branchCity,
            phone: normalizedPhone || rawPhone || undefined,
            ntn: cleanNtn || undefined,
          },
        });

        const ownerRole = await tx.role.create({
          data: {
            businessId: business.id,
            name: DEFAULT_SYSTEM_ROLES.OWNER.name,
            description: DEFAULT_SYSTEM_ROLES.OWNER.description,
            isSystem: true,
            permissions: DEFAULT_SYSTEM_ROLES.OWNER.permissions,
          },
        });

        for (const roleDef of [
          DEFAULT_SYSTEM_ROLES.ADMIN,
          DEFAULT_SYSTEM_ROLES.STORE_MANAGER,
          DEFAULT_SYSTEM_ROLES.CASHIER,
        ]) {
          await tx.role.create({
            data: {
              businessId: business.id,
              name: roleDef.name,
              description: roleDef.description,
              isSystem: true,
              permissions: roleDef.permissions,
            },
          });
        }

        const user = await tx.user.create({
          data: {
            email: cleanEmail,
            phoneNumber: normalizedPhone || undefined,
            name: ownerName,
            passwordHash,
          },
        });

        await tx.businessMembership.create({
          data: {
            userId: user.id,
            businessId: business.id,
            roleId: ownerRole.id,
            isActive: true,
          },
        });

        // Create Company with selected plan tier, store metadata, and optional manager referral
        const company = await tx.company.create({
          data: {
            businessId: business.id,
            name: companyName,
            ownerUserId: user.id,
            planTier: requestedTier,
            subscriptionStatus: 'TRIALING',
            trialEndsAt,
            maxStores: planMaxStores,
            maxUsersPerStore: planMaxUsers,
            businessType: cleanBusinessType,
            phone: normalizedPhone || rawPhone,
            address: branchAddress,
            ntnNumber: cleanNtn,
            referredByManagerId: verifiedManagerId,
          },
        });

        if (verifiedManagerId && typeof tx.managerCompanyAssignment?.create === 'function') {
          await tx.managerCompanyAssignment.create({
            data: {
              dharixManagerUserId: verifiedManagerId,
              companyId: company.id,
            },
          });
        }

        // Create initial Store / Branch
        const initialStore = await tx.store.create({
          data: {
            companyId: company.id,
            name: initialStoreName,
            displayName: initialStoreName,
            city: branchCity,
            address: branchAddress || undefined,
            phone: normalizedPhone || rawPhone || undefined,
            registerNumber: 'Register #1',
            isActive: true,
          },
        });

        // Assign creator as COMPANY_OWNER (storeId = null -> access to all branches)
        await tx.storeUser.create({
          data: {
            userId: user.id,
            companyId: company.id,
            storeId: null,
            role: 'COMPANY_OWNER',
            storeStaffCode: 'OWN-001',
            isActive: true,
          },
        });

        return { user, business, initialStore };
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const targets = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target || '');
        if (targets.includes('email')) {
          throw new ConflictException('An account with this email address is already registered.');
        }
        if (targets.includes('phoneNumber')) {
          throw new ConflictException('This phone / WhatsApp number is already registered with another account.');
        }
        throw new ConflictException('A store or company with this name is already registered.');
      }
      throw err;
    }

    const session = await this.buildSessionResponse(result.user.id, result.business.id, result.initialStore.id, {
      ...meta,
      rotateActiveSession: true,
    });

    await this.writeAuthAuditLog({
      businessId: session.user.activeBusinessId,
      companyId: session.user.company?.id ?? null,
      storeId: session.user.activeStoreId ?? null,
      actorUserId: session.user.id,
      actorRole: session.user.storeRole ?? 'COMPANY_OWNER',
      action: 'LOGIN_SUCCESS',
      reason: `Registered and signed in as ${session.user.email} (${companyName})`,
      meta,
    });

    return session;
  }

  async refreshTokens(token: string, meta?: RequestMeta) {
    try {
      const verified = this.jwtService.verify(token, {
        secret: process.env.JWT_REFRESH_SECRET || 'change-me',
      }) as {
        sub: string;
        email: string;
        tv?: number;
        tokenVersion?: number;
        sid?: string;
        sessionId?: string;
        ipAddress?: string;
        fam?: string;
        businessId: string;
        storeId?: string;
        role: { name: string; permissions: Record<string, boolean> };
      };

      const dbUser = await this.prisma.user.findUnique({
        where: { id: verified.sub },
        select: {
          id: true,
          email: true,
          isSuperAdmin: true,
          isDharixManager: true,
          isActive: true,
          tokenVersion: true,
          activeSessionId: true,
          lastLoginIp: true,
          enforceSingleIp: true,
        },
      });
      if (!dbUser || !dbUser.isActive) {
        throw new UnauthorizedException('Account is inactive');
      }

      const tokenVer = typeof verified.tokenVersion === 'number' ? verified.tokenVersion : verified.tv;
      const tokenSid = verified.sid || verified.sessionId;
      if (
        (typeof tokenVer === 'number' && tokenVer !== dbUser.tokenVersion) ||
        (tokenSid && (!dbUser.activeSessionId || tokenSid !== dbUser.activeSessionId))
      ) {
        throw new UnauthorizedException({
          code: 'SESSION_REPLACED',
          message:
            'Your account was signed in from another browser or device. Only one active session is allowed at a time.',
        });
      }

      const stored = await this.prisma.refreshToken.findFirst({
        where: { token, userId: verified.sub },
      });

      if (!stored) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      // If this refresh token was already revoked (either by a newer login or replay)
      if (stored.revokedAt) {
        if (stored.familyId) {
          await this.prisma.refreshToken.updateMany({
            where: { familyId: stored.familyId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        throw new UnauthorizedException({
          code: 'SESSION_REPLACED',
          message:
            'Your account was signed in from another browser or device. Only one active session is allowed at a time.',
        });
      }

      if (stored.expiresAt < new Date()) {
        throw new UnauthorizedException('Refresh token expired');
      }

      // Strict IP locking is disabled by default so rotating proxy/ISP IPs never interrupt active sessions
      const effectiveSuperAdmin = Boolean(dbUser.isSuperAdmin && isMasterSuperAdminEmail(dbUser.email));
      const strictIpLockEnabled = (process.env.ENABLE_STRICT_IP_LOCK || '').toLowerCase() === 'true';

      if (strictIpLockEnabled) {
        const recordedIp = verified.ipAddress || stored.ipAddress || dbUser.lastLoginIp;
        const incomingIp = meta?.ipAddress;
        if (recordedIp && incomingIp && !isSameClientIp(incomingIp, recordedIp)) {
          const now = new Date();
          await this.prisma.$transaction([
            this.prisma.user.update({
              where: { id: dbUser.id },
              data: { tokenVersion: { increment: 1 }, activeSessionId: null },
            }),
            this.prisma.refreshToken.updateMany({
              where: { userId: dbUser.id, revokedAt: null },
              data: { revokedAt: now },
            }),
          ]);
          await this.writeAuthAuditLog({
            businessId: verified.businessId || null,
            actorUserId: dbUser.id,
            actorRole: effectiveSuperAdmin
              ? 'SUPER_ADMIN'
              : dbUser.isDharixManager
                ? 'DHARIX_MANAGER'
                : 'STORE_USER',
            action: 'IP_MISMATCH',
            reason: `Refresh token blocked & session revoked: IP changed from ${recordedIp} to ${normalizeClientIp(incomingIp)}`,
            meta,
          });
          throw new UnauthorizedException({
            code: 'IP_MISMATCH',
            message: 'Your session was ended because your account was accessed from a different IP address.',
          });
        }
      }

      // Mark old token revoked (rotating refresh token in same family & same active session)
      await this.prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date(), lastUsedAt: new Date() },
      });

      return this.buildSessionResponse(verified.sub, verified.businessId, verified.storeId, {
        ...meta,
        familyId: stored.familyId || verified.fam || randomUUID(),
        existingSessionId: verified.sessionId || dbUser.activeSessionId || undefined,
      });
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  async logout(userId: string, refreshToken?: string, meta?: RequestMeta) {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { tokenVersion: { increment: 1 }, activeSessionId: null },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, ...(refreshToken ? { token: refreshToken } : {}), revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);
    const dbUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        isSuperAdmin: true,
        isDharixManager: true,
        memberships: { where: { isActive: true }, take: 1, select: { businessId: true } },
      },
    });
    if (dbUser) {
      await this.writeAuthAuditLog({
        businessId: dbUser.memberships?.[0]?.businessId ?? null,
        actorUserId: userId,
        actorRole: dbUser.isSuperAdmin
          ? 'SUPER_ADMIN'
          : dbUser.isDharixManager
            ? 'DHARIX_MANAGER'
            : 'STORE_USER',
        action: 'LOGOUT',
        reason: `Signed out cleanly (${dbUser.email})`,
        meta,
      });
    }
  }

  async getCurrentUser(userId: string, activeBusinessId?: string, requestedStoreId?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true },
      include: {
        memberships: {
          where: { isActive: true },
          include: { business: true, role: true },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const activeMembership =
      (activeBusinessId ? user.memberships.find((m) => m.businessId === activeBusinessId) : null) ??
      user.memberships[0];

    const platformRole: 'SUPER_ADMIN' | 'DHARIX_MANAGER' | null = user.isSuperAdmin
      ? 'SUPER_ADMIN'
      : user.isDharixManager
        ? 'DHARIX_MANAGER'
        : null;

    if (!activeMembership) {
      return {
        id: user.id,
        email: user.email,
        phoneNumber: user.phoneNumber ?? null,
        emailVerified: Boolean(user.emailVerified),
        phoneVerified: Boolean(user.phoneVerified),
        mustChangePassword: Boolean(user.mustChangePassword),
        twoFactorEnabled: Boolean(user.twoFactorEnabled || (user.isSuperAdmin && isMasterSuperAdminEmail(user.email))),
        twoFactorChannel: user.twoFactorChannel || 'NONE',
        sessionId: user.activeSessionId ?? null,
        name: user.name,
        isSuperAdmin: Boolean(user.isSuperAdmin),
        isDharixManager: Boolean(user.isDharixManager),
        platformRole,
        storeStaffCode: null,
        activeBusinessId: null,
        activeBusinessName: null,
        activeStoreId: null,
        activeStore: null,
        company: null,
        storeRole: 'SALESPERSON' as const,
        stores: [],
        role: null,
        memberships: [],
      };
    }

    const hierarchy = await this.ensureCompanyHierarchy(
      activeMembership.businessId,
      activeMembership.business.name,
      user.id,
      activeMembership.role.name,
    );

    if (this.notificationsService && hierarchy.company?.id) {
      void this.notificationsService
        .evaluateSubscriptionMilestones(hierarchy.company.id)
        .catch(() => {});
    }

    const activeStore =
      (requestedStoreId ? hierarchy.stores.find((s) => s.id === requestedStoreId) : null) ??
      hierarchy.stores[0] ??
      null;

    return {
      id: user.id,
      email: user.email,
      phoneNumber: user.phoneNumber ?? null,
      emailVerified: Boolean(user.emailVerified),
      phoneVerified: Boolean(user.phoneVerified),
      mustChangePassword: Boolean(user.mustChangePassword),
      twoFactorEnabled: Boolean(
        user.twoFactorEnabled ||
          (user.isSuperAdmin && isMasterSuperAdminEmail(user.email)) ||
          user.isDharixManager,
      ),
      twoFactorChannel:
        user.twoFactorChannel && user.twoFactorChannel !== 'NONE'
          ? user.twoFactorChannel
          : (user.isSuperAdmin && isMasterSuperAdminEmail(user.email)) || user.isDharixManager
            ? 'EMAIL'
            : 'NONE',
      sessionId: user.activeSessionId ?? null,
      name: user.name,
      isSuperAdmin: Boolean(user.isSuperAdmin),
      isDharixManager: Boolean(user.isDharixManager),
      platformRole,
      storeStaffCode: hierarchy.storeStaffCode,
      activeBusinessId: activeMembership.businessId,
      activeBusinessName: activeMembership.business.name,
      activeStoreId: activeStore?.id ?? null,
      activeStore,
      company: hierarchy.company,
      storeRole: hierarchy.storeRole,
      stores: hierarchy.stores,
      role: {
        name: activeMembership.role.name,
        permissions: activeMembership.role.permissions as Record<string, boolean>,
      },
      memberships: user.memberships.map((m) => ({
        businessId: m.businessId,
        businessName: m.business.name,
        role: { name: m.role.name, permissions: m.role.permissions as Record<string, boolean> },
      })),
    };
  }

  async switchBusiness(userId: string, businessId: string, meta?: RequestMeta) {
    const membership = await this.prisma.businessMembership.findFirst({
      where: { userId, businessId, isActive: true },
    });

    if (!membership) {
      throw new UnauthorizedException('Invalid business selection');
    }

    return this.buildSessionResponse(userId, businessId, undefined, meta);
  }

  async switchStore(userId: string, activeBusinessId: string, storeId: string, meta?: RequestMeta) {
    const company = await this.prisma.company.findUnique({
      where: { businessId: activeBusinessId },
      include: { stores: { where: { isActive: true } } },
    });

    if (!company) {
      throw new UnauthorizedException('Company not found');
    }

    const targetStore = company.stores.find((s) => s.id === storeId);
    if (!targetStore) {
      throw new ForbiddenException('Selected branch does not exist or is inactive');
    }

    const storeUser = await this.prisma.storeUser.findUnique({
      where: { userId_companyId: { userId, companyId: company.id } },
    });

    if (storeUser && storeUser.role !== 'COMPANY_OWNER' && storeUser.storeId && storeUser.storeId !== storeId) {
      throw new ForbiddenException('You do not have access to this branch');
    }

    return this.buildSessionResponse(userId, activeBusinessId, storeId, meta);
  }

  private slugify(value: string): string {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
}
