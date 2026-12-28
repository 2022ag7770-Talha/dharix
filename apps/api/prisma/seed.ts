import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const MASTER_SUPER_ADMIN_EMAIL = 'talhakhaliddhariwal@gmail.com';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const DEFAULT_FEATURES = [
  { key: 'dashboard', name: 'Dashboard', description: 'Business overview and analytics' },
  { key: 'pos', name: 'Point of Sale', description: 'In-store sales operations' },
  { key: 'products', name: 'Products', description: 'Product catalog management' },
  { key: 'customers', name: 'Customers', description: 'Customer relationship management' },
  { key: 'inventory', name: 'Inventory', description: 'Stock and inventory management' },
  { key: 'expenses', name: 'Expenses', description: 'Expense tracking' },
  { key: 'reports', name: 'Reports', description: 'Business insights and reporting' },
  { key: 'settings', name: 'Settings', description: 'Workspace configuration' },
  { key: 'subscription', name: 'Subscription', description: 'Plan and billing management' },
  { key: 'users', name: 'Users & Roles', description: 'Team management' },
];

const DEFAULT_PLANS = [
  {
    name: 'Lite',
    description: 'Essential tools for small businesses',
    features: ['dashboard', 'pos', 'products', 'customers', 'inventory', 'expenses', 'reports'],
  },
  {
    name: 'Professional',
    description: 'Advanced features for growing businesses',
    features: ['dashboard', 'pos', 'products', 'customers', 'inventory', 'expenses', 'reports', 'settings', 'users'],
  },
  {
    name: 'Enterprise',
    description: 'Full platform access for established businesses',
    features: DEFAULT_FEATURES.map((f) => f.key),
  },
];

const DEFAULT_PLATFORM_PLANS = [
  {
    tier: 'TRIAL' as const,
    name: '3-Day Free Trial',
    tagline: 'Test core POS checkout, basic inventory & thermal printing for 72 hours.',
    pricePkr: 0,
    maxStores: 1,
    maxUsersPerStore: 2,
    featureFlags: {
      multiBranch: false,
      fbrPos: false,
      advancedReports: false,
      managerPin: true,
      serialTracking: true,
      trialDurationDays: 3,
    },
  },
  {
    tier: 'SIMPLE_SHOP' as const,
    name: 'Simple Shop',
    tagline: 'Express Register keypad, quick billing & Udhaar Khata for Karyana & local shops.',
    pricePkr: 1200,
    maxStores: 1,
    maxUsersPerStore: 2,
    featureFlags: {
      multiBranch: false,
      fbrPos: false,
      advancedReports: false,
      managerPin: false,
      serialTracking: false,
      expressRegister: true,
    },
  },
  {
    tier: 'BASIC' as const,
    name: 'Basic',
    tagline: 'Single-location retail shops, grocery marts, and pharmacies.',
    pricePkr: 2500,
    maxStores: 1,
    maxUsersPerStore: 2,
    featureFlags: {
      multiBranch: false,
      fbrPos: true,
      advancedReports: true,
      managerPin: true,
      serialTracking: true,
    },
  },
  {
    tier: 'PRO' as const,
    name: 'Pro',
    tagline: 'Multi-branch retail chains with advanced analytics & staff management.',
    pricePkr: 6500,
    maxStores: 3,
    maxUsersPerStore: 5,
    featureFlags: {
      multiBranch: true,
      fbrPos: true,
      advancedReports: true,
      managerPin: true,
      serialTracking: true,
    },
  },
  {
    tier: 'ENTERPRISE' as const,
    name: 'Enterprise',
    tagline: 'Unlimited branches, seats, and custom FBR POS integrations across Pakistan.',
    pricePkr: 14500,
    maxStores: null,
    maxUsersPerStore: null,
    featureFlags: {
      multiBranch: true,
      fbrPos: true,
      advancedReports: true,
      managerPin: true,
      serialTracking: true,
    },
  },
];

async function seed() {
  const prisma = new PrismaClient();

  try {
    // 1. Seed default Features & legacy Plan rows
    for (const feature of DEFAULT_FEATURES) {
      await prisma.feature.upsert({
        where: { key: feature.key },
        update: { name: feature.name, description: feature.description, isActive: true },
        create: feature,
      });
    }

    for (const plan of DEFAULT_PLANS) {
      const existing = await prisma.plan.findFirst({ where: { name: plan.name } });
      const dbPlan = existing
        ? await prisma.plan.update({ where: { id: existing.id }, data: { description: plan.description, isActive: true } })
        : await prisma.plan.create({ data: { name: plan.name, description: plan.description, isActive: true } });

      const allFeatures = await prisma.feature.findMany();
      for (const feature of allFeatures) {
        const isEnabled = plan.features.includes(feature.key);
        const existingPlanFeature = await prisma.planFeature.findFirst({
          where: { planId: dbPlan.id, featureId: feature.id },
        });
        if (existingPlanFeature) {
          await prisma.planFeature.update({
            where: { id: existingPlanFeature.id },
            data: { isEnabled },
          });
        } else {
          await prisma.planFeature.create({
            data: { planId: dbPlan.id, featureId: feature.id, isEnabled },
          });
        }
      }
    }

    // 2. Seed default Subscription Plan Configurations (PlatformPlanConfig)
    for (const planCfg of DEFAULT_PLATFORM_PLANS) {
      await prisma.platformPlanConfig.upsert({
        where: { tier: planCfg.tier },
        update: {
          name: planCfg.name,
          tagline: planCfg.tagline,
          pricePkr: planCfg.pricePkr,
          maxStores: planCfg.maxStores,
          maxUsersPerStore: planCfg.maxUsersPerStore,
          featureFlags: planCfg.featureFlags,
          isActive: true,
        },
        create: {
          ...planCfg,
          isActive: true,
        },
      });
    }

    // 3. Bind sole Master SUPER_ADMIN to talhakhaliddhariwal@gmail.com
    const existingSuperAdmin = await prisma.user.findUnique({
      where: { email: MASTER_SUPER_ADMIN_EMAIL },
      select: { id: true },
    });

    if (IS_PRODUCTION && !existingSuperAdmin && !process.env.SUPER_ADMIN_INITIAL_PASSWORD) {
      throw new Error(
        'SUPER_ADMIN_INITIAL_PASSWORD must be set in environment variables when seeding a fresh production database.',
      );
    }

    const initialPassword = process.env.SUPER_ADMIN_INITIAL_PASSWORD || 'DharixRoot#2026!';
    const passwordHash = await argon2.hash(initialPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
      secret: Buffer.from(process.env.ARGON2_SECRET || ''),
    });

    await prisma.user.updateMany({
      where: { email: { not: MASTER_SUPER_ADMIN_EMAIL }, isSuperAdmin: true },
      data: { isSuperAdmin: false, tokenVersion: { increment: 1 } },
    });

    await prisma.user.upsert({
      where: { email: MASTER_SUPER_ADMIN_EMAIL },
      update: {
        name: 'Talha Khalid (Master Super Admin)',
        isSuperAdmin: true,
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: true,
        twoFactorChannel: 'EMAIL',
      },
      create: {
        email: MASTER_SUPER_ADMIN_EMAIL,
        name: 'Talha Khalid (Master Super Admin)',
        passwordHash,
        isSuperAdmin: true,
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: true,
        twoFactorMethod: 'EMAIL_OTP',
        twoFactorChannel: 'EMAIL',
      },
    });

    // Enforce mandatory Email 2FA on all DHARIX_MANAGER accounts
    await prisma.user.updateMany({
      where: { isDharixManager: true },
      data: {
        twoFactorEnabled: true,
        twoFactorChannel: 'EMAIL',
      },
    });

    // 3b. Migrate legacy JazzCash / EasyPaisa / Bank settings into PlatformPaymentAccount if empty
    const existingAccountCount = await prisma.platformPaymentAccount.count();
    if (existingAccountCount === 0) {
      const legacy = await prisma.platformPaymentSettings.findUnique({ where: { id: 1 } });
      await prisma.platformPaymentAccount.createMany({
        data: [
          {
            label: 'JazzCash Account',
            category: 'LOCAL_PK',
            accountType: 'Mobile Wallet',
            accountTitle: legacy?.jazzcashAccountTitle || 'Dharix Technologies Pvt Ltd',
            accountNumber: legacy?.jazzcashNumber || '0301-8854210',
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
            accountTitle: legacy?.easypaisaAccountTitle || 'Dharix Technologies Pvt Ltd',
            accountNumber: legacy?.easypaisaNumber || '0345-8854210',
            ibanOrNetwork: 'EasyPaisa Mobile Wallet',
            bankOrProvider: 'EasyPaisa',
            currency: 'PKR',
            instructions: 'Send exact PKR amount via EasyPaisa app and upload the confirmation screenshot.',
            audience: 'PAKISTAN_ONLY',
            isActive: true,
            sortOrder: 2,
          },
          {
            label: `${legacy?.bankName || 'Meezan Bank'} (PKR)`,
            category: 'LOCAL_PK',
            accountType: 'Bank Transfer',
            accountTitle: legacy?.bankAccountTitle || 'Dharix Technologies (Pvt) Ltd',
            accountNumber: legacy?.bankAccountNumber || '02010104512345',
            ibanOrNetwork: legacy?.raastIban || 'PK44MEZN0002010104512345',
            bankOrProvider: legacy?.bankName || 'Meezan Bank Limited',
            currency: 'PKR',
            instructions: 'Instant Raast IBAN or inter-bank IBFT transfer supported 24/7.',
            audience: 'ALL',
            isActive: true,
            sortOrder: 3,
          },
        ],
      });
    }

    // 4. Production Safety Guard — NEVER seed fake demo stores, placeholder emails, or QA fixtures in production
    if (IS_PRODUCTION) {
      console.log(
        '[Seed][PRODUCTION] Completed safely: ensured Master SUPER_ADMIN (talhakhaliddhariwal@gmail.com) and default Subscription Plans only. Demo stores and QA fixtures are strictly skipped.',
      );
      return;
    }

    console.log(
      '[Seed][DEV] Completed cleanly: ensured Master SUPER_ADMIN (talhakhaliddhariwal@gmail.com) and default Subscription Plans (no legacy demo fixtures created).',
    );
  } catch (error) {
    console.error('Seed failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

seed();
