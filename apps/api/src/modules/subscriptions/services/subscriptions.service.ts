import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  isCompanyTrialExpired,
  PLAN_TIER_CONFIG,
  resolveEffectiveCompanySubscription,
  type PlanTierKey,
} from '../../../common/constants/plan-tiers';
import { validateReceiptMagicBytes } from '../../../common/security/security.utils';
import { AppPrismaService } from '../../../common/services/prisma.service';

export interface SubmitPaymentRequestInput {
  targetPlanTier: 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  billingCycle: 'MONTHLY' | 'ANNUAL';
  paymentMethod: string;
  senderAccountName?: string;
  senderPhoneOrAccount: string;
  transactionId: string;
  receiptImageUrl?: string;
  receiptMimeType?: string;
  receiptFileName?: string;
  notes?: string;
}

const ALLOWED_RECEIPT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

const ALLOWED_RECEIPT_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.heic',
  '.heif',
  '.pdf',
]);

const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB

const DEFAULT_PAYMENT_SETTINGS = {
  jazzcashAccountTitle: 'Dharix Technologies Pvt Ltd',
  jazzcashNumber: '0301-8854210',
  easypaisaAccountTitle: 'Dharix Technologies Pvt Ltd',
  easypaisaNumber: '0345-8854210',
  bankName: 'Meezan Bank Limited',
  bankAccountTitle: 'Dharix Technologies (Pvt) Ltd',
  bankAccountNumber: '02010104512345',
  raastIban: 'PK44MEZN0002010104512345',
  billingSupportWhatsApp: '+923018854210',
  paymentInstructionsNote:
    'Transfer the exact subscription amount and upload a clear screenshot showing the Transaction ID (TID). Verification takes 10-30 minutes.',
};

@Injectable()
export class SubscriptionsService {
  constructor(private readonly prisma: AppPrismaService) {}

  private async getPlatformPaymentSettings() {
    if (typeof this.prisma.platformPaymentSettings?.findUnique !== 'function') {
      return DEFAULT_PAYMENT_SETTINGS;
    }
    const existing = await this.prisma.platformPaymentSettings.findUnique({ where: { id: 1 } });
    if (existing) return existing;
    return this.prisma.platformPaymentSettings.create({
      data: { id: 1, ...DEFAULT_PAYMENT_SETTINGS },
    });
  }

  async getActivePaymentAccounts(audience?: string) {
    const settings = await this.getPlatformPaymentSettings();
    const count = await this.prisma.platformPaymentAccount.count();
    if (count === 0) {
      await this.prisma.platformPaymentAccount.createMany({
        data: [
          {
            label: 'JazzCash Account',
            category: 'LOCAL_PK',
            accountType: 'Mobile Wallet',
            accountTitle: settings.jazzcashAccountTitle,
            accountNumber: settings.jazzcashNumber,
            ibanOrNetwork: 'JazzCash Mobile Wallet',
            bankOrProvider: 'JazzCash',
            currency: 'PKR',
            instructions: 'Send exact PKR amount via JazzCash app and enter your 11/12-digit TID below.',
            audience: 'PAKISTAN_ONLY',
            isActive: true,
            sortOrder: 1,
          },
          {
            label: 'EasyPaisa Account',
            category: 'LOCAL_PK',
            accountType: 'Mobile Wallet',
            accountTitle: settings.easypaisaAccountTitle,
            accountNumber: settings.easypaisaNumber,
            ibanOrNetwork: 'EasyPaisa Mobile Wallet',
            bankOrProvider: 'EasyPaisa',
            currency: 'PKR',
            instructions: 'Send exact PKR amount via EasyPaisa app and upload the confirmation screenshot.',
            audience: 'PAKISTAN_ONLY',
            isActive: true,
            sortOrder: 2,
          },
          {
            label: `${settings.bankName} (PKR)`,
            category: 'LOCAL_PK',
            accountType: 'Bank Transfer',
            accountTitle: settings.bankAccountTitle,
            accountNumber: settings.bankAccountNumber,
            ibanOrNetwork: settings.raastIban,
            bankOrProvider: settings.bankName,
            currency: 'PKR',
            instructions: 'Instant Raast IBAN or inter-bank IBFT transfer supported 24/7.',
            audience: 'ALL',
            isActive: true,
            sortOrder: 3,
          },
        ],
      });
    }

    const cleanAudience = (audience || '').trim().toUpperCase();
    const where: Prisma.PlatformPaymentAccountWhereInput = {
      isActive: true,
      ...(cleanAudience === 'PAKISTAN_ONLY' || cleanAudience === 'INTERNATIONAL_ONLY'
        ? { audience: { in: [cleanAudience, 'ALL'] } }
        : {}),
    };

    const accounts = await this.prisma.platformPaymentAccount.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });

    return {
      accounts,
      billingSupportWhatsApp: settings.billingSupportWhatsApp,
      paymentInstructionsNote: settings.paymentInstructionsNote,
    };
  }

  async getPublicPlans() {
    const orderedTiers: PlanTierKey[] = ['TRIAL', 'SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'];
    if (typeof this.prisma.platformPlanConfig?.findMany !== 'function') {
      return orderedTiers.map((tier) => ({
        ...PLAN_TIER_CONFIG[tier],
        trialDurationDays: 3,
        featureFlags: {},
      }));
    }
    const dbConfigs = await this.prisma.platformPlanConfig.findMany({
      where: { isActive: true },
      orderBy: { pricePkr: 'asc' },
    });
    const byTier = new Map(dbConfigs.map((c) => [c.tier as PlanTierKey, c]));
    return orderedTiers
      .map((tier) => {
        const cfg = byTier.get(tier);
        const fallback = PLAN_TIER_CONFIG[tier];
        if (!cfg) {
          return {
            ...fallback,
            trialDurationDays: 3,
            featureFlags: {},
          };
        }
        const monthlyPricePkr = Number(cfg.monthlyPricePkr || cfg.pricePkr || fallback.monthlyPricePkr);
        const annualPricePkr = Number(cfg.annualPricePkr || (monthlyPricePkr > 0 ? monthlyPricePkr * 10 : 0));
        const flags = (cfg.featureFlags && typeof cfg.featureFlags === 'object' ? cfg.featureFlags : {}) as Record<string, unknown>;
        return {
          tier,
          name: cfg.displayName || cfg.name || fallback.name,
          displayName: cfg.displayName || cfg.name || fallback.displayName,
          tagline: cfg.tagline || fallback.tagline,
          pricePkr: monthlyPricePkr,
          monthlyPricePkr,
          annualPricePkr,
          billingLabel: monthlyPricePkr > 0 ? `Rs. ${monthlyPricePkr.toLocaleString()} / month` : 'Free',
          maxStores: cfg.maxStores,
          maxUsersPerStore: cfg.maxUsersPerStore,
          trialDurationDays: Math.max(1, Number(flags.trialDurationDays ?? 3) || 3),
          highlights: cfg.featuresList?.length ? cfg.featuresList : fallback.featuresList,
          featuresList: cfg.featuresList?.length ? cfg.featuresList : fallback.featuresList,
          featureFlags: flags,
        };
      });
  }

  private async getConfiguredTiers() {
    const paidTiers: Array<'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE'> = ['SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'];
    if (typeof this.prisma.platformPlanConfig?.findMany !== 'function') {
      return paidTiers.map((t) => PLAN_TIER_CONFIG[t]);
    }
    const dbConfigs = await this.prisma.platformPlanConfig.findMany({
      where: { isActive: true, tier: { in: paidTiers } },
      orderBy: { pricePkr: 'asc' },
    });
    const byTier = new Map(dbConfigs.map((c) => [c.tier as 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE', c]));
    return paidTiers.map((tier) => {
      const cfg = byTier.get(tier);
      const fallback = PLAN_TIER_CONFIG[tier];
      if (!cfg) return fallback;
      const monthlyPricePkr = Number(cfg.monthlyPricePkr || cfg.pricePkr || fallback.monthlyPricePkr);
      const annualPricePkr = Number(cfg.annualPricePkr || monthlyPricePkr * 10);
      return {
        tier,
        name: cfg.name || fallback.name,
        displayName: cfg.displayName || cfg.name || fallback.displayName,
        tagline: cfg.tagline || fallback.tagline,
        pricePkr: monthlyPricePkr,
        monthlyPricePkr,
        annualPricePkr,
        billingLabel: `Rs. ${monthlyPricePkr.toLocaleString()} / month`,
        maxStores: cfg.maxStores,
        maxUsersPerStore: cfg.maxUsersPerStore,
        highlights: cfg.featuresList?.length ? cfg.featuresList : fallback.featuresList,
        featuresList: cfg.featuresList?.length ? cfg.featuresList : fallback.featuresList,
      };
    });
  }

  async findCurrent(businessId: string, scope?: { storeRole?: string }) {
    if (scope?.storeRole === 'SALESPERSON') {
      throw new ForbiddenException('Subscription & billing settings are restricted to Store Managers and Company Owners');
    }

    let subscription = await this.prisma.subscription.findFirst({
      where: { businessId },
      include: {
        plan: {
          include: {
            planFeatures: { include: { feature: true } },
          },
        },
      },
    });

    if (!subscription) {
      const defaultPlan = await this.prisma.plan.findFirst({
        where: { isActive: true },
      });

      if (defaultPlan) {
        const now = new Date();
        const periodEnd = new Date();
        periodEnd.setMonth(periodEnd.getMonth() + 1);

        subscription = await this.prisma.subscription.create({
          data: {
            businessId,
            planId: defaultPlan.id,
            status: 'ACTIVE',
            billingInterval: 'MONTHLY',
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
          include: {
            plan: {
              include: {
                planFeatures: { include: { feature: true } },
              },
            },
          },
        });
      }
    }

    const company =
      typeof this.prisma.company?.findUnique === 'function'
        ? await this.prisma.company.findUnique({
            where: { businessId },
            include: {
              stores: { where: { isActive: true } },
              storeUsers: { where: { isActive: true } },
            },
          })
        : null;

    const [tiers, paymentSettings, paymentRequests, basePlanConfig] = await Promise.all([
      this.getConfiguredTiers(),
      this.getPlatformPaymentSettings(),
      company && typeof this.prisma.subscriptionPaymentRequest?.findMany === 'function'
        ? this.prisma.subscriptionPaymentRequest.findMany({
            where: { companyId: company.id },
            include: {
              submittedBy: { select: { id: true, name: true, email: true } },
              reviewedByAdmin: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 30,
          })
        : [],
      company && typeof this.prisma.platformPlanConfig?.findUnique === 'function'
        ? this.prisma.platformPlanConfig.findUnique({ where: { tier: company.planTier } })
        : null,
    ]);

    const pendingRequest = paymentRequests.find((r) => r.status === 'PENDING_VERIFICATION') ?? null;
    const effective = company ? resolveEffectiveCompanySubscription(company, basePlanConfig) : null;
    const expired = effective ? effective.isExpired : isCompanyTrialExpired(company);
    const activePeriodEnd = effective?.expiresAt ?? null;

    const daysRemaining = activePeriodEnd
      ? Math.max(0, Math.ceil((new Date(activePeriodEnd).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
      : null;

    const graceActive = Boolean(
      company?.gracePeriodActive &&
        company?.gracePeriodEndsAt &&
        new Date(company.gracePeriodEndsAt).getTime() > Date.now(),
    );

    const companySummary =
      company && effective
        ? {
            id: company.id,
            name: company.name,
            planTier: company.planTier,
            planName: effective.planName,
            isCustom: effective.isCustom,
            customPlanName: effective.customPlanName,
            customPricePkr: effective.isCustom ? effective.monthlyPricePkr : null,
            customExpiresAt: company.customExpiresAt ? company.customExpiresAt.toISOString() : null,
            featureFlags: effective.featureFlags,
            subscriptionStatus: expired ? 'EXPIRED' : company.subscriptionStatus,
            trialEndsAt: company.trialEndsAt.toISOString(),
            currentPeriodEndsAt: activePeriodEnd ? new Date(activePeriodEnd).toISOString() : null,
            daysRemaining,
            gracePeriodActive: graceActive,
            gracePeriodEndsAt: company.gracePeriodEndsAt ? company.gracePeriodEndsAt.toISOString() : null,
            gracePeriodUsedCount: company.gracePeriodUsedCount ?? 0,
            canRequestGrace: Boolean(pendingRequest && !graceActive && (company.gracePeriodUsedCount ?? 0) < 1),
            maxStores: effective.maxStores,
            maxUsersPerStore: effective.maxUsersPerStore,
            activeStoreCount: company.stores.length,
            activeStaffCount: company.storeUsers.length,
            isTrialExpired: expired,
          }
        : null;

    return {
      ...(subscription ?? {}),
      company: companySummary,
      tiers,
      paymentSettings,
      pendingRequest: pendingRequest
        ? {
            id: pendingRequest.id,
            invoiceNumber: pendingRequest.invoiceNumber,
            targetPlanTier: pendingRequest.targetPlanTier,
            billingCycle: pendingRequest.billingCycle,
            amountPkr: Number(pendingRequest.amountPkr),
            paymentMethod: pendingRequest.paymentMethod,
            senderAccountName: pendingRequest.senderAccountName,
            senderPhoneOrAccount: pendingRequest.senderPhoneOrAccount,
            transactionId: pendingRequest.transactionId,
            status: pendingRequest.status,
            createdAt: pendingRequest.createdAt,
          }
        : null,
      paymentRequests: paymentRequests.map((r) => ({
        id: r.id,
        invoiceNumber: r.invoiceNumber,
        targetPlanTier: r.targetPlanTier,
        billingCycle: r.billingCycle,
        amountPkr: Number(r.amountPkr),
        paymentMethod: r.paymentMethod,
        senderAccountName: r.senderAccountName,
        senderPhoneOrAccount: r.senderPhoneOrAccount,
        transactionId: r.transactionId,
        receiptImageUrl: r.receiptImageUrl,
        receiptMimeType: r.receiptMimeType,
        receiptFileName: r.receiptFileName,
        notes: r.notes,
        status: r.status,
        rejectionReason: r.rejectionReason,
        periodStartsAt: r.periodStartsAt,
        periodEndsAt: r.periodEndsAt,
        reviewedAt: r.reviewedAt,
        reviewedByName: r.reviewedByAdmin?.name ?? null,
        submittedByName: r.submittedBy?.name ?? null,
        createdAt: r.createdAt,
      })),
    };
  }

  async submitPaymentRequest(
    businessId: string,
    submittedByUserId: string,
    data: SubmitPaymentRequestInput,
    scope?: { storeRole?: string; isSuperAdmin?: boolean },
  ) {
    if (!scope?.isSuperAdmin && scope?.storeRole && scope.storeRole !== 'COMPANY_OWNER') {
      throw new ForbiddenException('Only the Company Owner can submit subscription payment requests');
    }

    const tier = String(data.targetPlanTier || '').toUpperCase() as 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
    if (!['SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'].includes(tier)) {
      throw new BadRequestException('Invalid target plan tier. Choose SIMPLE_SHOP, BASIC, PRO, or ENTERPRISE.');
    }

    const cycle = String(data.billingCycle || 'MONTHLY').toUpperCase() as 'MONTHLY' | 'ANNUAL';
    if (!['MONTHLY', 'ANNUAL'].includes(cycle)) {
      throw new BadRequestException('Invalid billing cycle. Choose MONTHLY or ANNUAL.');
    }

    const method = String(data.paymentMethod || '').toUpperCase() as 'JAZZCASH' | 'EASYPAISA' | 'RAAST_BANK_TRANSFER';
    if (!['JAZZCASH', 'EASYPAISA', 'RAAST_BANK_TRANSFER'].includes(method)) {
      throw new BadRequestException('Invalid payment method');
    }

    const cleanTid = String(data.transactionId || '').trim();
    const cleanSender = String(data.senderPhoneOrAccount || '').trim();
    if (!cleanTid || cleanTid.length < 4) {
      throw new BadRequestException('Please enter a valid Transaction ID (TID / Bank Reference #)');
    }
    if (!cleanSender || cleanSender.length < 6) {
      throw new BadRequestException('Please enter the sender mobile number or bank account');
    }
    let normalizedMime: string | null = data.receiptMimeType?.trim().toLowerCase() || null;
    let normalizedFileName: string | null = data.receiptFileName?.trim().slice(0, 180) || null;

    if (data.receiptImageUrl) {
      const dataUrlMatch = /^data:([^;]+);base64,(.+)$/s.exec(data.receiptImageUrl);
      if (dataUrlMatch) {
        const detectedClaimedMime = dataUrlMatch[1].trim().toLowerCase();
        const base64Body = dataUrlMatch[2].replace(/\s+/g, '');
        const decodedBuffer = Buffer.from(base64Body, 'base64');
        if (decodedBuffer.length > MAX_RECEIPT_BYTES) {
          throw new BadRequestException('Receipt file exceeds the 10 MB maximum size limit.');
        }

        // Verify actual binary magic bytes / MIME signature & reject embedded script vectors
        const magicCheck = validateReceiptMagicBytes(decodedBuffer, normalizedMime || detectedClaimedMime);
        if ('error' in magicCheck) {
          throw new BadRequestException(magicCheck.error);
        }
        normalizedMime = magicCheck.detectedMime;
        if (!normalizedFileName) {
          normalizedFileName = magicCheck.safeUuidFileName;
        } else {
          // Sanitize filename (strip path traversal / unsafe chars) while preserving safe extension
          const cleanBase = normalizedFileName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
          const dotIdx = cleanBase.lastIndexOf('.');
          const baseOnly = dotIdx > 0 ? cleanBase.slice(0, dotIdx) : cleanBase;
          normalizedFileName = `${baseOnly || magicCheck.safeUuidFileName.replace(magicCheck.extension, '')}${magicCheck.extension}`;
        }
      } else if (data.receiptImageUrl.length > 14_500_000) {
        throw new BadRequestException('Receipt file exceeds the 10 MB maximum size limit.');
      }

      if (normalizedMime && !ALLOWED_RECEIPT_MIMES.has(normalizedMime)) {
        throw new BadRequestException(
          `Unsupported receipt format "${normalizedMime}". Accepted formats: JPG, JPEG, PNG, WebP, GIF, BMP, HEIC, HEIF, or PDF.`,
        );
      }
      if (normalizedFileName) {
        const dotIdx = normalizedFileName.lastIndexOf('.');
        const ext = dotIdx >= 0 ? normalizedFileName.slice(dotIdx).toLowerCase() : '';
        if (ext && !ALLOWED_RECEIPT_EXTS.has(ext)) {
          throw new BadRequestException(
            `Unsupported receipt file extension "${ext}". Accepted formats: .jpg, .jpeg, .png, .webp, .gif, .bmp, .heic, .heif, .pdf.`,
          );
        }
      }
    }

    const company = await this.prisma.company.findUnique({ where: { businessId } });
    if (!company) throw new NotFoundException('Company record not found');

    // Enforce TID uniqueness across APPROVED payments to prevent duplicate screenshot reuse
    const alreadyApprovedTid = await this.prisma.subscriptionPaymentRequest.findFirst({
      where: {
        transactionId: { equals: cleanTid, mode: 'insensitive' },
        status: 'APPROVED',
      },
      select: { invoiceNumber: true },
    });
    if (alreadyApprovedTid) {
      throw new ConflictException(
        `Transaction ID "${cleanTid}" was already used and approved on invoice ${alreadyApprovedTid.invoiceNumber}. Please submit a new transfer TID.`,
      );
    }

    const tiers = await this.getConfiguredTiers();
    const selectedPlan = tiers.find((t) => t.tier === tier) ?? PLAN_TIER_CONFIG[tier];
    const amountPkr = cycle === 'ANNUAL' ? selectedPlan.annualPricePkr : selectedPlan.monthlyPricePkr;

    const year = new Date().getFullYear();
    const count = await this.prisma.subscriptionPaymentRequest.count();
    const invoiceNumber = `SUB-${year}-${String(count + 1).padStart(4, '0')}-${Math.floor(100 + Math.random() * 900)}`;

    const created = await this.prisma.subscriptionPaymentRequest.create({
      data: {
        invoiceNumber,
        companyId: company.id,
        submittedByUserId,
        targetPlanTier: tier,
        billingCycle: cycle,
        amountPkr: new Prisma.Decimal(amountPkr),
        paymentMethod: method,
        senderAccountName: data.senderAccountName?.trim() || company.name,
        senderPhoneOrAccount: cleanSender,
        transactionId: cleanTid,
        receiptImageUrl: data.receiptImageUrl || null,
        receiptMimeType: normalizedMime,
        receiptFileName: normalizedFileName,
        notes: data.notes?.trim() || null,
        status: 'PENDING_VERIFICATION',
      },
    });

    return {
      id: created.id,
      invoiceNumber: created.invoiceNumber,
      companyName: company.name,
      targetPlanTier: created.targetPlanTier,
      billingCycle: created.billingCycle,
      amountPkr: Number(created.amountPkr),
      paymentMethod: created.paymentMethod,
      transactionId: created.transactionId,
      status: created.status,
      createdAt: created.createdAt,
    };
  }

  async requestTemporaryGrace(
    businessId: string,
    scope?: { storeRole?: string; isSuperAdmin?: boolean },
  ) {
    if (!scope?.isSuperAdmin && scope?.storeRole && scope.storeRole !== 'COMPANY_OWNER') {
      throw new ForbiddenException('Only the Company Owner can request 24-hour temporary grace access');
    }

    const company = await this.prisma.company.findUnique({ where: { businessId } });
    if (!company) throw new NotFoundException('Company record not found');

    const pendingReq = await this.prisma.subscriptionPaymentRequest.findFirst({
      where: { companyId: company.id, status: 'PENDING_VERIFICATION' },
      orderBy: { createdAt: 'desc' },
    });
    if (!pendingReq) {
      throw new BadRequestException(
        'Submit your payment transfer proof first before requesting 24-hour temporary grace access.',
      );
    }

    if ((company.gracePeriodUsedCount ?? 0) >= 1) {
      throw new ConflictException(
        'The 1-time 24-hour temporary grace access has already been used while awaiting admin verification.',
      );
    }

    const graceEndsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const updated = await this.prisma.company.update({
      where: { id: company.id },
      data: {
        gracePeriodActive: true,
        gracePeriodEndsAt: graceEndsAt,
        gracePeriodUsedCount: (company.gracePeriodUsedCount ?? 0) + 1,
      },
    });

    return {
      success: true,
      gracePeriodActive: updated.gracePeriodActive,
      gracePeriodEndsAt: graceEndsAt.toISOString(),
      message: 'Instant 24-hour temporary POS access unlocked while Dharix Billing verifies your payment.',
    };
  }

  async listFeatures(businessId: string) {
    const subscription = await this.prisma.subscription.findFirst({
      where: { businessId },
      include: {
        plan: {
          include: {
            planFeatures: {
              include: { feature: true },
            },
          },
        },
      },
    });

    if (!subscription) {
      return [];
    }

    return subscription.plan.planFeatures.map((pf) => ({
      key: pf.feature.key,
      name: pf.feature.name,
      description: pf.feature.description,
      isEnabled: pf.isEnabled,
      limitValue: pf.limitValue,
    }));
  }

  async switchTier(businessId: string, tier: string) {
    const normalizedTier = String(tier || '').toUpperCase() as PlanTierKey;
    if (!['SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'].includes(normalizedTier)) {
      throw new BadRequestException('Invalid plan tier. Choose SIMPLE_SHOP, BASIC, PRO, or ENTERPRISE.');
    }

    const config = PLAN_TIER_CONFIG[normalizedTier];
    const company = await this.prisma.company.findUnique({ where: { businessId } });
    if (!company) {
      throw new NotFoundException('Company record not found');
    }

    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const updatedCompany = await this.prisma.company.update({
      where: { id: company.id },
      data: {
        planTier: normalizedTier,
        subscriptionStatus: 'ACTIVE',
        currentPeriodEndsAt: periodEnd,
        subscriptionExpiresAt: periodEnd,
        gracePeriodActive: false,
        gracePeriodEndsAt: null,
        maxStores: config.maxStores,
        maxUsersPerStore: config.maxUsersPerStore,
      },
      include: { stores: { where: { isActive: true } } },
    });

    return {
      company: {
        id: updatedCompany.id,
        name: updatedCompany.name,
        planTier: updatedCompany.planTier,
        subscriptionStatus: updatedCompany.subscriptionStatus,
        trialEndsAt: updatedCompany.trialEndsAt.toISOString(),
        currentPeriodEndsAt: periodEnd.toISOString(),
        maxStores: updatedCompany.maxStores,
        maxUsersPerStore: updatedCompany.maxUsersPerStore,
        activeStoreCount: updatedCompany.stores.length,
        isTrialExpired: false,
      },
      tier: config,
    };
  }

  async switchPlan(businessId: string, planId: string) {
    const plan = await this.prisma.plan.findFirst({
      where: { id: planId, isActive: true },
    });

    if (!plan) {
      throw new NotFoundException('Plan not found');
    }

    const now = new Date();
    const periodEnd = new Date();
    periodEnd.setMonth(periodEnd.getMonth() + 1);

    const nameLower = plan.name.toLowerCase();
    const mappedTier: PlanTierKey = nameLower.includes('enterprise')
      ? 'ENTERPRISE'
      : nameLower.includes('pro')
        ? 'PRO'
        : 'BASIC';

    if (typeof this.prisma.company?.findUnique === 'function') {
      const company = await this.prisma.company.findUnique({ where: { businessId } });
      if (company) {
        const tierCfg = PLAN_TIER_CONFIG[mappedTier];
        await this.prisma.company.update({
          where: { id: company.id },
          data: {
            planTier: mappedTier,
            subscriptionStatus: 'ACTIVE',
            currentPeriodEndsAt: periodEnd,
            subscriptionExpiresAt: periodEnd,
            maxStores: tierCfg.maxStores,
            maxUsersPerStore: tierCfg.maxUsersPerStore,
          },
        });
      }
    }

    return this.prisma.subscription.upsert({
      where: { businessId },
      create: {
        businessId,
        planId,
        status: 'ACTIVE',
        billingInterval: 'MONTHLY',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
      update: {
        planId,
        status: 'ACTIVE',
        billingInterval: 'MONTHLY',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
    });
  }
}
