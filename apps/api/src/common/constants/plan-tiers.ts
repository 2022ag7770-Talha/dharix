export type PlanTierKey = 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';

export interface PlanTierDefinition {
  tier: PlanTierKey;
  name: string;
  displayName: string;
  tagline: string;
  pricePkr: number;
  monthlyPricePkr: number;
  annualPricePkr: number;
  billingLabel: string;
  maxStores: number | null; // null = unlimited
  maxUsersPerStore: number | null; // null = unlimited
  highlights: string[];
  featuresList: string[];
  lockedOnTrial?: boolean;
}

export const PLAN_TIER_CONFIG: Record<PlanTierKey, PlanTierDefinition> = {
  TRIAL: {
    tier: 'TRIAL',
    name: '3-Day Free Trial',
    displayName: '3-Day Free Trial',
    tagline: 'Test core POS checkout, basic inventory & thermal printing for 72 hours.',
    pricePkr: 0,
    monthlyPricePkr: 0,
    annualPricePkr: 0,
    billingLabel: '72 Hours Free',
    maxStores: 1,
    maxUsersPerStore: 2,
    highlights: [
      '1 Store / Branch',
      'Up to 2 Staff Accounts (Owner + 1 Cashier)',
      'Core POS Barcode Checkout & 80mm Thermal Receipts',
      'Basic Inventory & Customer Khata Ledger',
    ],
    featuresList: [
      '1 Store / Branch · Up to 2 Staff Accounts',
      'Core POS Barcode Checkout & 80mm Thermal Receipts',
      'Basic Inventory & Customer Khata Ledger',
      'Offline POS Queue & Today Sales CSV Preview',
    ],
  },
  SIMPLE_SHOP: {
    tier: 'SIMPLE_SHOP',
    name: 'Simple Shop (Express)',
    displayName: 'Simple Shop (Express)',
    tagline: 'Ultra-fast cash register POS for bakeries, kiosks & general stores with instant item entry.',
    pricePkr: 1000,
    monthlyPricePkr: 1000,
    annualPricePkr: 10000,
    billingLabel: 'Rs. 1,000 / month',
    maxStores: 1,
    maxUsersPerStore: 2,
    highlights: [
      '1 Store / Branch · Up to 2 Staff Accounts',
      'Express Cash Register Keypad Mode (direct amount billing)',
      '+ Quick Add Item right inside POS checkout',
      'Thermal Slips, Customer Khata & Daily Cash Totals',
    ],
    featuresList: [
      '1 Store / Branch · Up to 2 Staff Seats',
      'Express Register Keypad Mode (direct Rs. punch-in)',
      '+ Quick Add Product directly inside POS checkout',
      'Cash, EasyPaisa, JazzCash & Khata Slips (clutter-free UI)',
    ],
  },
  BASIC: {
    tier: 'BASIC',
    name: 'Basic',
    displayName: 'Basic Retail',
    tagline: 'Built for single-location retail shops, marts, and pharmacies.',
    pricePkr: 2500,
    monthlyPricePkr: 2500,
    annualPricePkr: 25000,
    billingLabel: 'Rs. 2,500 / month',
    maxStores: 1,
    maxUsersPerStore: 2,
    highlights: [
      '1 Store / Branch',
      'Up to 2 Staff Accounts per Store (1 Owner/Manager + 1 Salesperson)',
      'Full POS Checkout, Discounts, Returns & Customer Khata',
      'Suppliers GRN Ledger, Expenses & Financial Reports',
    ],
    featuresList: [
      '1 Store / Branch · Up to 2 Staff Accounts',
      'Full POS, Returns, Exchanges & IMEI Serial Tracking',
      'Customer Khata Ledger & WhatsApp Receipt Sharing',
      'Suppliers PO/GRN, Expenses, P&L, Payroll & Data Exports',
    ],
  },
  PRO: {
    tier: 'PRO',
    name: 'Pro',
    displayName: 'Pro Multi-Branch',
    tagline: 'Multi-branch retail chains with advanced analytics & staff management.',
    pricePkr: 5500,
    monthlyPricePkr: 5500,
    annualPricePkr: 55000,
    billingLabel: 'Rs. 5,500 / month',
    maxStores: 3,
    maxUsersPerStore: 5,
    highlights: [
      'Up to 3 Stores / City Branches',
      'Up to 5 Staff Accounts per Store',
      'Multi-Branch Switcher & Consolidated Owner Reports',
      'FBR POS Fiscalization, Dead-Stock Aging & Shift Logs',
    ],
    featuresList: [
      'Up to 3 City Branches · Up to 5 Staff / Branch',
      'Multi-Branch Switcher & Consolidated Owner P&L',
      'FBR POS Fiscalization & GST Annex-C Reports',
      'Salesperson Commissions, Attendance & Monthly Payroll',
    ],
  },
  ENTERPRISE: {
    tier: 'ENTERPRISE',
    name: 'Enterprise',
    displayName: 'Enterprise Chain',
    tagline: 'Unlimited branches, seats, and custom tax/FBR integrations across Pakistan.',
    pricePkr: 12000,
    monthlyPricePkr: 12000,
    annualPricePkr: 120000,
    billingLabel: 'Rs. 12,000 / month',
    maxStores: null,
    maxUsersPerStore: null,
    highlights: [
      'Unlimited Stores / City Branches',
      'Unlimited Staff Seats per Store',
      'Full FBR POS IMS Live Integration & Priority Support',
      'Dedicated Multi-City Inventory & Cashier Performance Audits',
    ],
    featuresList: [
      'Unlimited City Branches & Unlimited Staff Seats',
      'Custom FBR IMS Integration & Dedicated Onboarding',
      'On-Demand Tenant Backups & Full Archive Exports',
      'Priority WhatsApp & Phone Support across Pakistan',
    ],
  },
};

export const CUSTOM_FEATURE_FLAG_KEYS = [
  'multiBranch',
  'fbrPos',
  'advancedReports',
  'managerPin',
  'serialTracking',
  'expressRegister',
] as const;

export type CustomFeatureFlagKey = (typeof CUSTOM_FEATURE_FLAG_KEYS)[number];
export type CustomFeatureFlags = Record<CustomFeatureFlagKey, boolean>;

export function getDefaultCustomFeatureFlags(tier: PlanTierKey): CustomFeatureFlags {
  const isSimple = tier === 'SIMPLE_SHOP';
  const isMulti = tier === 'PRO' || tier === 'ENTERPRISE';
  const isFullPaid = tier === 'BASIC' || tier === 'PRO' || tier === 'ENTERPRISE';
  return {
    multiBranch: isMulti,
    fbrPos: isFullPaid,
    advancedReports: isFullPaid,
    managerPin: true,
    serialTracking: !isSimple,
    expressRegister: isSimple,
  };
}

export function normalizeCustomFeatureFlags(
  raw: unknown,
  fallbackTier: PlanTierKey,
  baseFlags?: Partial<CustomFeatureFlags>,
): CustomFeatureFlags {
  const defaults = { ...getDefaultCustomFeatureFlags(fallbackTier), ...(baseFlags ?? {}) };
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const pickBool = (primary: string, alias: string | undefined, fallback: boolean) => {
    if (typeof obj[primary] === 'boolean') return obj[primary] as boolean;
    if (alias && typeof obj[alias] === 'boolean') return obj[alias] as boolean;
    return fallback;
  };
  return {
    multiBranch: pickBool('multiBranch', 'allowMultiBranch', defaults.multiBranch),
    fbrPos: pickBool('fbrPos', 'allowFbrIntegration', defaults.fbrPos),
    advancedReports: pickBool('advancedReports', 'allowDataExport', defaults.advancedReports),
    managerPin: pickBool('managerPin', undefined, defaults.managerPin),
    serialTracking: pickBool('serialTracking', 'allowImeiTracking', defaults.serialTracking),
    expressRegister: pickBool('expressRegister', 'simpleRegisterMode', defaults.expressRegister),
  };
}

export interface CompanySubscriptionLike {
  planTier?: string | null;
  subscriptionStatus?: string | null;
  trialEndsAt?: Date | string | null;
  subscriptionExpiresAt?: Date | string | null;
  currentPeriodEndsAt?: Date | string | null;
  gracePeriodActive?: boolean | null;
  gracePeriodEndsAt?: Date | string | null;
  maxStores?: number | null;
  maxUsersPerStore?: number | null;
  isCustom?: boolean | null;
  customPlanName?: string | null;
  customPricePkr?: unknown;
  customMaxStores?: number | null;
  customMaxUsersPerStore?: number | null;
  customFeatureFlags?: unknown;
  customBillingNotes?: string | null;
  customExpiresAt?: Date | string | null;
}

export interface BasePlanConfigLike {
  name?: string | null;
  displayName?: string | null;
  pricePkr?: unknown;
  monthlyPricePkr?: unknown;
  maxStores?: number | null;
  maxUsersPerStore?: number | null;
  featureFlags?: unknown;
}

export interface EffectiveCompanySubscription {
  planTier: PlanTierKey;
  planName: string;
  isCustom: boolean;
  customPlanName: string | null;
  monthlyPricePkr: number;
  maxStores: number | null; // null = unlimited
  maxUsersPerStore: number | null; // null = unlimited
  featureFlags: CustomFeatureFlags;
  customBillingNotes: string | null;
  expiresAt: Date | null;
  isExpired: boolean;
}

export function isCompanyTrialExpired(company?: CompanySubscriptionLike | null): boolean {
  if (!company) return false;
  // Active 24-hour temporary grace unlock while payment proof is under review
  if (
    company.gracePeriodActive &&
    company.gracePeriodEndsAt &&
    Date.now() < new Date(company.gracePeriodEndsAt).getTime()
  ) {
    return false;
  }
  if (company.isCustom) {
    if (company.customExpiresAt) {
      return Date.now() > new Date(company.customExpiresAt).getTime();
    }
    return company.subscriptionStatus === 'EXPIRED';
  }
  if (company.subscriptionStatus === 'EXPIRED') return true;
  if (company.planTier === 'TRIAL' && company.trialEndsAt) {
    return Date.now() > new Date(company.trialEndsAt).getTime();
  }
  return false;
}

export function resolveEffectiveCompanySubscription(
  company?: CompanySubscriptionLike | null,
  basePlan?: BasePlanConfigLike | null,
): EffectiveCompanySubscription {
  const rawTier = String(company?.planTier || 'BASIC').toUpperCase() as PlanTierKey;
  const planTier: PlanTierKey = PLAN_TIER_CONFIG[rawTier] ? rawTier : 'BASIC';
  const fallback = PLAN_TIER_CONFIG[planTier];
  const isCustom = Boolean(company?.isCustom);

  const baseMonthlyPrice = Number(
    basePlan?.monthlyPricePkr ?? basePlan?.pricePkr ?? fallback.monthlyPricePkr,
  );
  const baseFlags = normalizeCustomFeatureFlags(basePlan?.featureFlags, planTier);

  const customPriceNum =
    company?.customPricePkr !== null && company?.customPricePkr !== undefined
      ? Number(company.customPricePkr)
      : null;

  const monthlyPricePkr =
    isCustom && customPriceNum !== null && Number.isFinite(customPriceNum)
      ? customPriceNum
      : baseMonthlyPrice;

  const maxStores = isCustom
    ? (company?.customMaxStores ?? null)
    : company?.maxStores !== undefined
      ? company.maxStores
      : (basePlan?.maxStores ?? fallback.maxStores);

  const maxUsersPerStore = isCustom
    ? (company?.customMaxUsersPerStore ?? null)
    : company?.maxUsersPerStore !== undefined
      ? company.maxUsersPerStore
      : (basePlan?.maxUsersPerStore ?? fallback.maxUsersPerStore);

  const featureFlags = isCustom
    ? normalizeCustomFeatureFlags(company?.customFeatureFlags, planTier, baseFlags)
    : baseFlags;

  const customPlanName = company?.customPlanName?.trim() || null;
  const planName =
    isCustom && customPlanName
      ? customPlanName
      : basePlan?.displayName || basePlan?.name || fallback.displayName;

  const rawExpires = isCustom
    ? (company?.customExpiresAt ?? company?.currentPeriodEndsAt ?? company?.subscriptionExpiresAt ?? null)
    : planTier === 'TRIAL'
      ? (company?.trialEndsAt ?? null)
      : (company?.currentPeriodEndsAt ?? company?.subscriptionExpiresAt ?? null);

  return {
    planTier,
    planName,
    isCustom,
    customPlanName,
    monthlyPricePkr,
    maxStores,
    maxUsersPerStore,
    featureFlags,
    customBillingNotes: company?.customBillingNotes ?? null,
    expiresAt: rawExpires ? new Date(rawExpires) : null,
    isExpired: isCompanyTrialExpired(company),
  };
}
