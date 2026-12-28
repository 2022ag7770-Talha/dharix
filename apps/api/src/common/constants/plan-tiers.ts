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

export function isCompanyTrialExpired(company?: {
  planTier?: string | null;
  subscriptionStatus?: string | null;
  trialEndsAt?: Date | string | null;
  currentPeriodEndsAt?: Date | string | null;
  gracePeriodActive?: boolean | null;
  gracePeriodEndsAt?: Date | string | null;
} | null): boolean {
  if (!company) return false;
  // Active 24-hour temporary grace unlock while payment proof is under review
  if (
    company.gracePeriodActive &&
    company.gracePeriodEndsAt &&
    Date.now() < new Date(company.gracePeriodEndsAt).getTime()
  ) {
    return false;
  }
  if (company.subscriptionStatus === 'EXPIRED') return true;
  if (company.planTier === 'TRIAL' && company.trialEndsAt) {
    return Date.now() > new Date(company.trialEndsAt).getTime();
  }
  return false;
}
