const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Load .env files without requiring extra dependencies
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const rawVal = trimmed.slice(eqIdx + 1).trim();
    const unquoted = rawVal.replace(/^["']|["']$/g, '');
    if (!process.env[key]) {
      process.env[key] = unquoted;
    }
  }
}

const repoRoot = path.resolve(__dirname, '../../..');
loadEnvFile(path.join(repoRoot, 'apps/api/.env'));
loadEnvFile(path.join(repoRoot, 'packages/database/.env'));
loadEnvFile(path.join(repoRoot, '.env'));

const { PrismaClient } = require(path.join(repoRoot, 'packages/database/node_modules/@prisma/client'));
const argon2 = require(path.join(repoRoot, 'apps/api/node_modules/argon2'));

const prisma = new PrismaClient();

if (process.env.NODE_ENV === 'production') {
  console.error(
    '[seed-demo.js] ABORTED: Refusing to seed demo stores or placeholder accounts when NODE_ENV=production. Use apps/api/prisma/seed.ts in production.',
  );
  process.exit(1);
}

async function hashPassword(plain) {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
    secret: Buffer.from(process.env.ARGON2_SECRET || ''),
  });
}

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

const SYSTEM_ROLES = {
  OWNER: {
    name: 'OWNER',
    description: 'Company Owner with full access across all branches, billing, and settings',
    permissions: {
      dashboard: true,
      pos: true,
      products: true,
      inventory: true,
      customers: true,
      expenses: true,
      reports: true,
      settings: true,
      subscription: true,
      users: true,
    },
  },
  ADMIN: {
    name: 'ADMIN',
    description: 'Administrator with full operational access',
    permissions: {
      dashboard: true,
      pos: true,
      products: true,
      inventory: true,
      customers: true,
      expenses: true,
      reports: true,
      settings: true,
      subscription: true,
      users: true,
    },
  },
  STORE_MANAGER: {
    name: 'STORE_MANAGER',
    description: 'Store Manager with POS, GST rules, Today Sales, and PIN override authority',
    permissions: {
      dashboard: true,
      pos: true,
      products: true,
      inventory: true,
      customers: true,
      expenses: true,
      reports: true,
      settings: true,
      subscription: false,
      users: true,
    },
  },
  CASHIER: {
    name: 'CASHIER',
    description: 'Salesperson / Counter Cashier restricted to POS checkout',
    permissions: {
      dashboard: true,
      pos: true,
      products: true,
      inventory: false,
      customers: true,
      expenses: false,
      reports: false,
      settings: false,
      subscription: false,
      users: false,
    },
  },
};

const DEFAULT_PLANS = [
  {
    tier: 'TRIAL',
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
    },
  },
  {
    tier: 'SIMPLE_SHOP',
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
    tier: 'BASIC',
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
    tier: 'PRO',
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
    tier: 'ENTERPRISE',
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

async function upsertUser({ email, legacyEmail, name, password, isSuperAdmin = false, emailVerified = undefined }) {
  const passwordHash = await hashPassword(password);
  let existing = await prisma.user.findUnique({ where: { email } });
  if (!existing && legacyEmail) {
    existing = await prisma.user.findUnique({ where: { email: legacyEmail } });
  }
  if (existing) {
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        email,
        name,
        passwordHash,
        isSuperAdmin,
        isActive: true,
        ...(emailVerified !== undefined ? { emailVerified } : {}),
      },
    });
  }
  return prisma.user.create({
    data: {
      email,
      name,
      passwordHash,
      isSuperAdmin,
      isActive: true,
      ...(emailVerified !== undefined ? { emailVerified } : {}),
    },
  });
}

async function ensureRolesForBusiness(businessId) {
  const result = {};
  for (const [key, def] of Object.entries(SYSTEM_ROLES)) {
    let role = await prisma.role.findFirst({ where: { businessId, name: def.name } });
    if (!role) {
      role = await prisma.role.create({
        data: {
          businessId,
          name: def.name,
          description: def.description,
          isSystem: true,
          permissions: def.permissions,
        },
      });
    } else {
      role = await prisma.role.update({
        where: { id: role.id },
        data: { permissions: def.permissions },
      });
    }
    result[key] = role;
  }
  return result;
}

async function ensureTaxSlabs(businessId, companyId, storeId) {
  const count = await prisma.taxRule.count({ where: { businessId, storeId, isActive: true } });
  if (count > 0) return;
  const slabs = [
    { name: '0% (Exempt)', rate: 0, pctCode: '00000000', isDefault: true },
    { name: '5% Reduced GST', rate: 5, pctCode: '00000000', isDefault: false },
    { name: '15% Services GST', rate: 15, pctCode: '00000000', isDefault: false },
    { name: '18% Standard GST', rate: 18, pctCode: '00000000', isDefault: false },
  ];
  for (const s of slabs) {
    await prisma.taxRule.create({
      data: { businessId, companyId, storeId, ...s, isActive: true },
    });
  }
}

async function ensureDepartment(businessId, companyId, name, code) {
  return prisma.department.upsert({
    where: { companyId_code: { companyId, code } },
    update: { name, isActive: true },
    create: { businessId, companyId, name, code, isActive: true },
  });
}

async function ensureCollection(companyId, departmentId, name, code) {
  return prisma.collection.upsert({
    where: { companyId_departmentId_code: { companyId, departmentId, code } },
    update: { name, isActive: true },
    create: { companyId, departmentId, name, code, isActive: true },
  });
}

async function ensureSubcategory(companyId, departmentId, collectionId, name) {
  const existing = await prisma.subcategory.findFirst({
    where: { companyId, departmentId, collectionId: collectionId || null, name: { equals: name, mode: 'insensitive' } },
  });
  if (existing) return existing;
  return prisma.subcategory.create({
    data: { companyId, departmentId, collectionId: collectionId || null, name, isActive: true },
  });
}

async function ensureSampleProducts(businessId, companyId, storeId, items) {
  for (const item of items) {
    let product = await prisma.product.findUnique({
      where: { businessId_sku: { businessId, sku: item.sku } },
    });
    if (product) {
      const updates = {};
      if (!product.departmentId && item.departmentId) {
        updates.departmentId = item.departmentId;
        updates.collectionId = item.collectionId || null;
        updates.subcategoryId = item.subcategoryId || null;
      }
      if (!product.isSampleData) {
        updates.isSampleData = true;
      }
      if (Object.keys(updates).length > 0) {
        product = await prisma.product.update({
          where: { id: product.id },
          data: updates,
        });
      }
    } else {
      const initialStock = Array.isArray(item.serials) && item.serials.length > 0 ? item.serials.length : item.stock;
      product = await prisma.product.create({
        data: {
          businessId,
          companyId,
          storeId,
          departmentId: item.departmentId || null,
          collectionId: item.collectionId || null,
          subcategoryId: item.subcategoryId || null,
          sku: item.sku,
          barcode: item.barcode,
          name: item.name,
          description: item.description || null,
          costPrice: item.costPrice,
          salePrice: item.salePrice,
          stockQuantity: initialStock,
          stockAlertLevel: item.stockAlertLevel ?? 5,
          unit: item.unit || 'pcs',
          taxRate: item.taxRate || 0,
          trackSerials: Boolean(item.requiresSerial),
          requiresSerial: Boolean(item.requiresSerial),
          serialLabel: item.serialLabel || 'Serial Number',
          isSampleData: true,
          isActive: true,
        },
      });

      await prisma.inventoryItem.create({
        data: {
          businessId,
          companyId,
          storeId,
          productId: product.id,
          onHand: initialStock,
          available: initialStock,
          lowStockThreshold: item.stockAlertLevel ?? 5,
        },
      });
    }

    if (Array.isArray(item.serials) && item.serials.length > 0) {
      for (const sn of item.serials) {
        const existsSn = await prisma.productSerial.findUnique({
          where: { businessId_serialNumber: { businessId, serialNumber: sn } },
        });
        if (!existsSn) {
          await prisma.productSerial.create({
            data: {
              businessId,
              companyId,
              storeId,
              productId: product.id,
              serialNumber: sn,
              status: 'IN_STOCK',
              warrantyMonths: item.warrantyMonths ?? 12,
              notes: item.warrantyNote || 'Official Brand Warranty',
            },
          });
        }
      }
    }
  }
}

async function main() {
  console.log('Seeding Dharix Platform Plans & Demo Accounts...');

  // 1. Seed Platform Plan Configs
  for (const plan of DEFAULT_PLANS) {
    await prisma.platformPlanConfig.upsert({
      where: { tier: plan.tier },
      update: {
        name: plan.name,
        tagline: plan.tagline,
        pricePkr: plan.pricePkr,
        maxStores: plan.maxStores,
        maxUsersPerStore: plan.maxUsersPerStore,
        featureFlags: plan.featureFlags,
      },
      create: plan,
    });
  }

  // 2. Bind sole Master SUPER_ADMIN to talhakhaliddhariwal@gmail.com (read password from env with local-dev fallback)
  const MASTER_SUPER_ADMIN_EMAIL = 'talhakhaliddhariwal@gmail.com';
  const superAdminInitialPassword =
    process.env.SUPER_ADMIN_INITIAL_PASSWORD || 'DharixRoot#2026!';

  // Demote & deactivate any legacy placeholder admin@dharix.com or stray SUPER_ADMIN accounts
  await prisma.user.updateMany({
    where: {
      email: { not: MASTER_SUPER_ADMIN_EMAIL },
      isSuperAdmin: true,
    },
    data: {
      isSuperAdmin: false,
      tokenVersion: { increment: 1 },
    },
  });
  await prisma.user.updateMany({
    where: { email: 'admin@dharix.com' },
    data: { isSuperAdmin: false, isActive: false },
  });

  let superAdmin = await upsertUser({
    email: MASTER_SUPER_ADMIN_EMAIL,
    name: 'Talha Khalid (Master Super Admin)',
    password: superAdminInitialPassword,
    isSuperAdmin: true,
  });
  superAdmin = await prisma.user.update({
    where: { id: superAdmin.id },
    data: {
      isSuperAdmin: true,
      isActive: true,
      emailVerified: true,
      twoFactorEnabled: true,
      twoFactorMethod: superAdmin.twoFactorMethod || 'EMAIL_OTP',
      twoFactorChannel: superAdmin.twoFactorChannel === 'NONE' ? 'EMAIL' : superAdmin.twoFactorChannel || 'EMAIL',
    },
  });
  const owner = await upsertUser({
    email: 'talhadhariwal04@gmail.com',
    legacyEmail: 'owner@dharix.com',
    name: 'Hamza Tariq (Owner)',
    password: 'Owner@123',
    isSuperAdmin: false,
    emailVerified: true,
  });
  const manager = await upsertUser({
    email: '2022ag7770@gmail.com',
    legacyEmail: 'manager@dharix.com',
    name: 'Bilal Ahmed (Manager)',
    password: 'Manager@123',
    isSuperAdmin: false,
    emailVerified: true,
  });
  const salesperson = await upsertUser({
    email: 'sls-001@staff.local',
    legacyEmail: 'sales@dharix.com',
    name: 'Usman Ali (Salesperson)',
    password: 'Sales@123',
    isSuperAdmin: false,
    emailVerified: false,
  });
  const trialOwner = await upsertUser({
    email: 'trial@dharix.com',
    name: 'Zainab Khan (Trial Owner)',
    password: 'Trial@123',
    isSuperAdmin: false,
  });
  let dharixManager = await upsertUser({
    email: 'talhadhariwal4@gmail.com',
    legacyEmail: 'account.manager@dharix.com',
    name: 'Saad Mahmood (Dharix Manager)',
    password: 'DharixMgr@123',
    isSuperAdmin: false,
    emailVerified: true,
  });
  dharixManager = await prisma.user.update({
    where: { id: dharixManager.id },
    data: {
      isDharixManager: true,
      emailVerified: true,
      twoFactorEnabled: true,
      twoFactorMethod: dharixManager.twoFactorMethod || 'EMAIL_OTP',
      twoFactorChannel:
        dharixManager.twoFactorChannel === 'NONE' ? 'EMAIL' : dharixManager.twoFactorChannel || 'EMAIL',
    },
  });

  // 3. Company 1: Dharix Demo Retail Pvt Ltd (PRO / ACTIVE, 2 city branches)
  let demoBiz = await prisma.business.findUnique({ where: { slug: 'dharix-demo-retail' } });
  if (!demoBiz) {
    demoBiz = await prisma.business.create({
      data: {
        name: 'Dharix Demo Retail Pvt Ltd',
        slug: 'dharix-demo-retail',
        email: 'talhadhariwal04@gmail.com',
        phone: '051-2894510',
        address: 'F-10 Markaz, Islamabad',
        currency: 'PKR',
        timezone: 'Asia/Karachi',
        defaultTaxRate: 0,
        maxSalespersonDiscountPercent: 5,
        requireManagerPinForReturns: true,
      },
    });
  }

  const demoRoles = await ensureRolesForBusiness(demoBiz.id);

  let demoCompany = await prisma.company.findUnique({ where: { businessId: demoBiz.id } });
  if (!demoCompany) {
    demoCompany = await prisma.company.create({
      data: {
        businessId: demoBiz.id,
        name: 'Dharix Demo Retail Pvt Ltd',
        ownerUserId: owner.id,
        planTier: 'PRO',
        subscriptionStatus: 'ACTIVE',
        trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        subscriptionExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        maxStores: 3,
        maxUsersPerStore: 5,
      },
    });
  }

  let isbStore = await prisma.store.findFirst({
    where: { companyId: demoCompany.id, name: 'Super Mart - Islamabad' },
  });
  if (!isbStore) {
    isbStore = await prisma.store.create({
      data: {
        companyId: demoCompany.id,
        name: 'Super Mart - Islamabad',
        city: 'Islamabad',
        address: 'Plot 14, F-10 Markaz, Islamabad',
        phone: '051-2894510',
        registerNumber: 'Register #1',
        isActive: true,
      },
    });
  }

  let lhrStore = await prisma.store.findFirst({
    where: { companyId: demoCompany.id, name: 'Tech Hub - Lahore' },
  });
  if (!lhrStore) {
    lhrStore = await prisma.store.create({
      data: {
        companyId: demoCompany.id,
        name: 'Tech Hub - Lahore',
        displayName: 'Tech Hub Lahore',
        tagline: 'Computers & Accessories',
        primaryColor: '#0F172A',
        accentColor: '#0284C7',
        themePreset: 'MODERN_SLATE',
        city: 'Lahore',
        address: 'Hafeez Center, Gulberg III, Lahore',
        phone: '042-35761290',
        registerNumber: 'Register #2',
        isActive: true,
      },
    });
  }

  // Ensure Super Mart has explicit Classic Navy branding & Compact 80mm Receipt Config
  await prisma.store.update({
    where: { id: isbStore.id },
    data: {
      displayName: isbStore.displayName || 'Super Mart',
      tagline: isbStore.tagline || 'Everyday Grocery & Smart Retail',
      themePreset: isbStore.themePreset || 'CLASSIC_NAVY',
      primaryColor: isbStore.primaryColor || '#11284B',
      accentColor: isbStore.accentColor || '#059669',
    },
  });
  await prisma.storeReceiptConfig.upsert({
    where: { storeId: isbStore.id },
    update: {
      templateId: 'DHARIX_DEFAULT_80MM',
      selectedTemplateId: 'DHARIX_DEFAULT_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      enableDigitalInvoiceQr: true,
      showPaymentQrCode: true,
    },
    create: {
      storeId: isbStore.id,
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
      showItemSku: true,
      showImeiSerials: true,
      showTaxBreakdownTable: true,
      showPaymentBreakdown: true,
      enableDigitalInvoiceQr: true,
      showPaymentQrCode: true,
      showInvoiceBarcode: true,
      fbrIntegrationEnabled: false,
      showFbrFiscalBlock: false,
      showPoweredByFooter: true,
      customFooterPolicy: 'Thank you for shopping at Super Mart! Exchange within 3 days with original receipt.',
      termsClausesJson: [
        'Fresh & sealed items may be exchanged within 3 days with original invoice.',
        'Scan the Digital E-Receipt QR code anytime to verify or download your invoice.',
      ],
      fontScale: 'NORMAL',
    },
  });

  // Seed 3rd Branch: "Prince Store" with ROYAL_GOLD Theme & THERMAL_DETAILED_80MM Electronics Receipt
  const princeLogoSvg =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="22" fill="#1C1917"/><rect x="4" y="4" width="88" height="88" rx="18" fill="none" stroke="#D97706" stroke-width="3"/><path d="M24 34 L34 22 L48 32 L62 22 L72 34 L67 44 L29 44 Z" fill="#F59E0B"/><text x="48" y="74" text-anchor="middle" font-family="Georgia,serif" font-size="30" font-weight="bold" fill="#FDE68A">P</text></svg>`,
    );

  let princeStore = await prisma.store.findFirst({
    where: { companyId: demoCompany.id, name: 'Prince Store' },
  });
  if (!princeStore) {
    princeStore = await prisma.store.create({
      data: {
        companyId: demoCompany.id,
        name: 'Prince Store',
        displayName: 'Prince Store',
        tagline: 'Premium Mobile & Electronics',
        logoUrl: princeLogoSvg,
        primaryColor: '#B45309',
        accentColor: '#D97706',
        themePreset: 'ROYAL_GOLD',
        showPoweredByDharix: true,
        city: 'Rawalpindi',
        address: 'Singapore Plaza, Bank Road Saddar, Rawalpindi',
        phone: '051-5569820',
        registerNumber: 'Register #3',
        isActive: true,
      },
    });
  } else {
    princeStore = await prisma.store.update({
      where: { id: princeStore.id },
      data: {
        displayName: princeStore.displayName || 'Prince Store',
        tagline: princeStore.tagline || 'Premium Mobile & Electronics',
        logoUrl: princeStore.logoUrl || princeLogoSvg,
        themePreset: princeStore.themePreset || 'ROYAL_GOLD',
        primaryColor: princeStore.primaryColor || '#B45309',
        accentColor: princeStore.accentColor || '#D97706',
      },
    });
  }

  await prisma.storeReceiptConfig.upsert({
    where: { storeId: princeStore.id },
    update: {
      templateId: 'ELECTRONICS_PRO_80MM',
      selectedTemplateId: 'ELECTRONICS_PRO_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      enableDigitalInvoiceQr: true,
      showPaymentQrCode: true,
    },
    create: {
      storeId: princeStore.id,
      templateId: 'ELECTRONICS_PRO_80MM',
      selectedTemplateId: 'ELECTRONICS_PRO_80MM',
      paperWidth: '80mm',
      paperSize: '80mm',
      invoiceTitle: 'SALES INVOICE',
      headerStyle: 'BOXED_HEADER',
      showStoreLogo: true,
      showStoreAddressAndPhone: true,
      showNtnStrn: true,
      showRegisterAndCashier: true,
      showSalesperson: true,
      showCashierAndSalesperson: true,
      showCustomerInfo: true,
      showCustomerAndKhataBalance: true,
      showItemSku: true,
      showImeiSerials: true,
      showTaxBreakdownTable: true,
      showPaymentBreakdown: true,
      enableDigitalInvoiceQr: true,
      showPaymentQrCode: true,
      showInvoiceBarcode: true,
      fbrIntegrationEnabled: false,
      showFbrFiscalBlock: false,
      showPoweredByFooter: true,
      customHeaderNote: 'PTA-Approved Mobiles · Official Brand Warranty',
      customFooterPolicy: '7-Day Warranty on Box-Packed Items. No Cash Refund without Original IMEI Receipt.',
      termsClausesJson: [
        '7-Day check warranty on box-packed devices with intact seal and original IMEI invoice.',
        'Physical damage, water damage, or unauthorized repair voids warranty immediately.',
        'Scan the Digital E-Receipt QR code to verify IMEI warranty record online.',
      ],
      fontScale: 'NORMAL',
    },
  });

  // Memberships & StoreUsers for Demo Company (STRICTLY store-level roles only — NEVER attach SUPER_ADMIN or DHARIX_MANAGER)
  await prisma.storeUser.deleteMany({
    where: { companyId: demoCompany.id, userId: { in: [superAdmin.id, dharixManager.id] } },
  });
  await prisma.businessMembership.deleteMany({
    where: { businessId: demoBiz.id, userId: { in: [superAdmin.id, dharixManager.id] } },
  });

  const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
  const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const assignments = [
    {
      user: owner,
      role: demoRoles.OWNER,
      storeRole: 'COMPANY_OWNER',
      storeStaffCode: 'OWN-001',
      storeId: null,
      pin: '1111',
      baseMonthlySalary: 0,
      commissionType: 'NONE',
      commissionRate: 0,
      commissionTargetThreshold: 0,
      bankAccountOrWallet: null,
      joiningDate: oneYearAgo,
    },
    {
      user: manager,
      role: demoRoles.STORE_MANAGER,
      storeRole: 'STORE_MANAGER',
      storeStaffCode: 'MGR-001',
      storeId: isbStore.id,
      pin: '2222',
      baseMonthlySalary: 65000,
      commissionType: 'PERCENT_OF_NET_SALE',
      commissionRate: 1.0,
      commissionTargetThreshold: 0,
      bankAccountOrWallet: 'Meezan Raast PK44MEZN0002010104512345',
      joiningDate: oneYearAgo,
    },
    {
      user: salesperson,
      role: demoRoles.CASHIER,
      storeRole: 'SALESPERSON',
      storeStaffCode: 'SLS-001',
      storeId: isbStore.id,
      pin: '3333',
      baseMonthlySalary: 35000,
      commissionType: 'PERCENT_OF_NET_SALE',
      commissionRate: 2.0,
      commissionTargetThreshold: 0,
      bankAccountOrWallet: 'EasyPaisa 0311-4455667',
      joiningDate: sixMonthsAgo,
    },
  ];

  for (const a of assignments) {
    await prisma.businessMembership.upsert({
      where: { userId_businessId: { userId: a.user.id, businessId: demoBiz.id } },
      update: { roleId: a.role.id, isActive: true },
      create: { userId: a.user.id, businessId: demoBiz.id, roleId: a.role.id, isActive: true },
    });

    await prisma.storeUser.upsert({
      where: { userId_companyId: { userId: a.user.id, companyId: demoCompany.id } },
      update: {
        role: a.storeRole,
        storeStaffCode: a.storeStaffCode,
        storeId: a.storeId,
        isActive: true,
        baseMonthlySalary: a.baseMonthlySalary,
        commissionType: a.commissionType,
        commissionRate: a.commissionRate,
        commissionTargetThreshold: a.commissionTargetThreshold,
        bankAccountOrWallet: a.bankAccountOrWallet,
        joiningDate: a.joiningDate,
        ...(a.pin ? { pinCode: hashPin(a.pin) } : {}),
      },
      create: {
        userId: a.user.id,
        companyId: demoCompany.id,
        storeId: a.storeId,
        role: a.storeRole,
        storeStaffCode: a.storeStaffCode,
        pinCode: a.pin ? hashPin(a.pin) : null,
        baseMonthlySalary: a.baseMonthlySalary,
        commissionType: a.commissionType,
        commissionRate: a.commissionRate,
        commissionTargetThreshold: a.commissionTargetThreshold,
        bankAccountOrWallet: a.bankAccountOrWallet,
        joiningDate: a.joiningDate,
        isActive: true,
      },
    });
  }

  // Assign Demo Dharix Regional/Account Manager to Dharix Demo Retail Pvt Ltd
  await prisma.managerCompanyAssignment.upsert({
    where: {
      dharixManagerUserId_companyId: {
        dharixManagerUserId: dharixManager.id,
        companyId: demoCompany.id,
      },
    },
    update: {},
    create: {
      dharixManagerUserId: dharixManager.id,
      companyId: demoCompany.id,
      assignedBySuperAdminId: superAdmin.id,
    },
  });
  await prisma.businessMembership.upsert({
    where: { userId_businessId: { userId: dharixManager.id, businessId: demoBiz.id } },
    update: { roleId: demoRoles.OWNER.id, isActive: true },
    create: { userId: dharixManager.id, businessId: demoBiz.id, roleId: demoRoles.OWNER.id, isActive: true },
  });

  await ensureTaxSlabs(demoBiz.id, demoCompany.id, isbStore.id);
  await ensureTaxSlabs(demoBiz.id, demoCompany.id, lhrStore.id);
  await ensureTaxSlabs(demoBiz.id, demoCompany.id, princeStore.id);

  // 3a. Seed 3-Level Catalog Hierarchy (Department -> Collection -> Subcategory)
  const deptIphones = await ensureDepartment(demoBiz.id, demoCompany.id, 'iPhones', 'IPHONES');
  const col17Series = await ensureCollection(demoCompany.id, deptIphones.id, '17 Series', '17-SERIES');
  const col18Series = await ensureCollection(demoCompany.id, deptIphones.id, '18 Series', '18-SERIES');
  await ensureCollection(demoCompany.id, deptIphones.id, '16 Series', '16-SERIES');
  const sub17ProMax = await ensureSubcategory(demoCompany.id, deptIphones.id, col17Series.id, 'Pro Max');
  await ensureSubcategory(demoCompany.id, deptIphones.id, col17Series.id, 'Pro');
  await ensureSubcategory(demoCompany.id, deptIphones.id, col17Series.id, 'Standard');
  await ensureSubcategory(demoCompany.id, deptIphones.id, col18Series.id, 'Pro Max');
  const sub18Pro = await ensureSubcategory(demoCompany.id, deptIphones.id, col18Series.id, 'Pro');
  await ensureSubcategory(demoCompany.id, deptIphones.id, col18Series.id, 'Standard');

  const deptAndroid = await ensureDepartment(demoBiz.id, demoCompany.id, 'Android Smartphones', 'ANDROID');
  const colGalaxyA = await ensureCollection(demoCompany.id, deptAndroid.id, 'Galaxy A Series', 'GALAXY-A');
  const colBudgetPhones = await ensureCollection(demoCompany.id, deptAndroid.id, 'Budget 4G & 5G', 'BUDGET-4G-5G');
  const sub256 = await ensureSubcategory(demoCompany.id, deptAndroid.id, colGalaxyA.id, '256GB');
  const sub64 = await ensureSubcategory(demoCompany.id, deptAndroid.id, colBudgetPhones.id, '64GB');

  const deptAccessories = await ensureDepartment(demoBiz.id, demoCompany.id, 'Accessories', 'ACCESSORIES');
  const colChargers = await ensureCollection(demoCompany.id, deptAccessories.id, 'Chargers & Power Adapters', 'CHARGERS-ADAPTERS');
  const colAudio = await ensureCollection(demoCompany.id, deptAccessories.id, 'Audio & Earbuds', 'AUDIO');
  await ensureCollection(demoCompany.id, deptAccessories.id, 'Cases & Protectors', 'CASES-PROTECTORS');
  const sub20w = await ensureSubcategory(demoCompany.id, deptAccessories.id, colChargers.id, '20W USB-C Adapters');
  const subGan = await ensureSubcategory(demoCompany.id, deptAccessories.id, colChargers.id, 'GaN Fast Chargers');
  const subTws = await ensureSubcategory(demoCompany.id, deptAccessories.id, colAudio.id, 'True Wireless Earbuds');

  const deptGrocery = await ensureDepartment(demoBiz.id, demoCompany.id, 'Grocery & FMCG', 'GROCERY');
  const colDairyTea = await ensureCollection(demoCompany.id, deptGrocery.id, 'Dairy & Tea', 'DAIRY-TEA');
  const colCooking = await ensureCollection(demoCompany.id, deptGrocery.id, 'Cooking Essentials', 'COOKING');
  const subMilk = await ensureSubcategory(demoCompany.id, deptGrocery.id, colDairyTea.id, 'Packaged Milk');
  const subTea = await ensureSubcategory(demoCompany.id, deptGrocery.id, colDairyTea.id, 'Black Tea');
  const subOil = await ensureSubcategory(demoCompany.id, deptGrocery.id, colCooking.id, 'Cooking Oil');

  const deptComputers = await ensureDepartment(demoBiz.id, demoCompany.id, 'Computers & Storage', 'COMPUTERS');
  const colLaptops = await ensureCollection(demoCompany.id, deptComputers.id, 'Business Laptops', 'LAPTOPS');
  const colStorage = await ensureCollection(demoCompany.id, deptComputers.id, 'SSDs & Storage', 'STORAGE');

  await ensureSampleProducts(demoBiz.id, demoCompany.id, princeStore.id, [
    { sku: 'PRC-IP17-PM256', barcode: '8964009001043', name: 'iPhone 17 Pro Max 256GB', costPrice: 415000, salePrice: 449999, stock: 6, unit: 'pcs', taxRate: 18, requiresSerial: true, serialLabel: 'IMEI', departmentId: deptIphones.id, collectionId: col17Series.id, subcategoryId: sub17ProMax.id },
    { sku: 'PRC-IP18-P512', barcode: '8964009001050', name: 'iPhone 18 Pro 512GB', costPrice: 465000, salePrice: 499999, stock: 4, unit: 'pcs', taxRate: 18, requiresSerial: true, serialLabel: 'IMEI', departmentId: deptIphones.id, collectionId: col18Series.id, subcategoryId: sub18Pro.id },
    { sku: 'PRC-USBC-20W', barcode: '8964009001067', name: '20W USB-C Power Adapter', costPrice: 3900, salePrice: 5500, stock: 42, unit: 'pcs', taxRate: 18, departmentId: deptAccessories.id, collectionId: colChargers.id, subcategoryId: sub20w.id },
    { sku: 'PRC-SAM-A55', barcode: '8964009001012', name: 'Samsung Galaxy A55 5G 256GB', costPrice: 108000, salePrice: 124999, stock: 10, unit: 'pcs', taxRate: 18, requiresSerial: true, serialLabel: 'IMEI', departmentId: deptAndroid.id, collectionId: colGalaxyA.id, subcategoryId: sub256.id },
    { sku: 'PRC-ANK-65W', barcode: '8964009001029', name: 'Anker GaN Prime 65W Fast Charger', costPrice: 6800, salePrice: 8900, stock: 35, unit: 'pcs', taxRate: 18, departmentId: deptAccessories.id, collectionId: colChargers.id, subcategoryId: subGan.id },
    { sku: 'PRC-AIR-PRO', barcode: '8964009001036', name: 'AirPods Pro Gen-2 USB-C', costPrice: 54000, salePrice: 62500, stock: 8, unit: 'pcs', taxRate: 18, requiresSerial: true, serialLabel: 'Serial Number', departmentId: deptAccessories.id, collectionId: colAudio.id, subcategoryId: subTws.id },
  ]);

  await ensureSampleProducts(demoBiz.id, demoCompany.id, isbStore.id, [
    { sku: 'DDR-PHN-64', barcode: '8964001001015', name: 'Smartphone 4G 64GB', costPrice: 28500, salePrice: 34999, stock: 18, unit: 'pcs', taxRate: 18, requiresSerial: true, serialLabel: 'IMEI', departmentId: deptAndroid.id, collectionId: colBudgetPhones.id, subcategoryId: sub64.id },
    { sku: 'DDR-USBC-20W', barcode: '8964001001060', name: '20W USB-C Power Adapter', costPrice: 3900, salePrice: 5500, stock: 28, unit: 'pcs', taxRate: 18, departmentId: deptAccessories.id, collectionId: colChargers.id, subcategoryId: sub20w.id },
    { sku: 'DDR-TEA-450', barcode: '8964001001022', name: 'Tapal Danedar Tea 450g', costPrice: 820, salePrice: 950, stock: 65, unit: 'pack', taxRate: 0, departmentId: deptGrocery.id, collectionId: colDairyTea.id, subcategoryId: subTea.id },
    { sku: 'DDR-OIL-1L', barcode: '8964001001039', name: 'Dalda Cooking Oil 1L', costPrice: 510, salePrice: 580, stock: 90, unit: 'ltr', taxRate: 5, departmentId: deptGrocery.id, collectionId: colCooking.id, subcategoryId: subOil.id },
    { sku: 'DDR-MLK-1L', barcode: '8964001001046', name: 'Olpers Milk 1L Eco-Pack', costPrice: 270, salePrice: 310, stock: 120, unit: 'pack', taxRate: 0, departmentId: deptGrocery.id, collectionId: colDairyTea.id, subcategoryId: subMilk.id },
    { sku: 'DDR-EAR-BT', barcode: '8964001001053', name: 'Wireless Bluetooth Earbuds Pro', costPrice: 2600, salePrice: 3800, stock: 25, unit: 'pcs', taxRate: 18, requiresSerial: true, serialLabel: 'Serial Number', departmentId: deptAccessories.id, collectionId: colAudio.id, subcategoryId: subTws.id },
  ]);

  await ensureSampleProducts(demoBiz.id, demoCompany.id, lhrStore.id, [
    { sku: 'THL-LPT-I5', barcode: '8964002002011', name: 'Core i5 Business Laptop 16GB', costPrice: 125000, salePrice: 148000, stock: 12, unit: 'pcs', taxRate: 18, requiresSerial: true, serialLabel: 'Serial Number', departmentId: deptComputers.id, collectionId: colLaptops.id },
    { sku: 'THL-PHN-128', barcode: '8964002002028', name: 'Smartphone 5G 128GB', costPrice: 48000, salePrice: 57500, stock: 15, unit: 'pcs', taxRate: 18, requiresSerial: true, serialLabel: 'IMEI', departmentId: deptAndroid.id, collectionId: colBudgetPhones.id },
    { sku: 'THL-SSD-1TB', barcode: '8964002002035', name: 'NVMe SSD 1TB Gen4', costPrice: 14500, salePrice: 18500, stock: 30, unit: 'pcs', taxRate: 15, departmentId: deptComputers.id, collectionId: colStorage.id },
  ]);

  // 3b. Seed 2 Suppliers, 1 ORDERED Purchase Order, and 1 Completed GRN with valid IMEIs
  let mobileSupplier = await prisma.supplier.findFirst({
    where: { businessId: demoBiz.id, name: 'Al-Fatah Mobile Distributors' },
  });
  if (!mobileSupplier) {
    mobileSupplier = await prisma.supplier.create({
      data: {
        businessId: demoBiz.id,
        companyId: demoCompany.id,
        name: 'Al-Fatah Mobile Distributors',
        contactPerson: 'Kamran Siddiqui',
        phone: '0300-8521470',
        email: 'orders@alfatahmobiles.pk',
        address: 'Hall Road Electronics Market, Lahore',
        ntn: '42101-7845123-1',
        ntnStrn: 'NTN 42101-7845123-1 / STRN 3277876123456',
        paymentTermsDays: 15,
        payableBalance: 42500,
        outstandingBalance: 42500,
        isActive: true,
      },
    });
  } else {
    mobileSupplier = await prisma.supplier.update({
      where: { id: mobileSupplier.id },
      data: {
        companyId: demoCompany.id,
        ntnStrn: mobileSupplier.ntnStrn || 'NTN 42101-7845123-1 / STRN 3277876123456',
        paymentTermsDays: mobileSupplier.paymentTermsDays || 15,
      },
    });
  }

  let fmcgSupplier = await prisma.supplier.findFirst({
    where: { businessId: demoBiz.id, name: 'National FMCG Wholesale Traders' },
  });
  if (!fmcgSupplier) {
    fmcgSupplier = await prisma.supplier.create({
      data: {
        businessId: demoBiz.id,
        companyId: demoCompany.id,
        name: 'National FMCG Wholesale Traders',
        contactPerson: 'Imran Qureshi',
        phone: '0321-5190842',
        email: 'supply@nationalfmcg.pk',
        address: 'I-10/3 Industrial Wholesale Mandi, Islamabad',
        ntn: '37405-9911223-9',
        ntnStrn: 'NTN 37405-9911223-9',
        paymentTermsDays: 7,
        payableBalance: 0,
        outstandingBalance: 0,
        isActive: true,
      },
    });
  } else {
    fmcgSupplier = await prisma.supplier.update({
      where: { id: fmcgSupplier.id },
      data: {
        companyId: demoCompany.id,
        ntnStrn: fmcgSupplier.ntnStrn || 'NTN 37405-9911223-9',
        paymentTermsDays: fmcgSupplier.paymentTermsDays || 7,
      },
    });
  }

  const smartphoneProduct = await prisma.product.findUnique({
    where: { businessId_sku: { businessId: demoBiz.id, sku: 'DDR-PHN-64' } },
  });
  const earbudsProduct = await prisma.product.findUnique({
    where: { businessId_sku: { businessId: demoBiz.id, sku: 'DDR-EAR-BT' } },
  });

  if (smartphoneProduct && earbudsProduct) {
    const existingPo = await prisma.purchaseOrder.findFirst({
      where: { businessId: demoBiz.id, poNumber: 'PO-2026-0001' },
    });
    if (!existingPo) {
      const poSubtotal = 10 * 28200 + 20 * 2500;
      await prisma.purchaseOrder.create({
        data: {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          supplierId: mobileSupplier.id,
          orderNumber: 'PO-2026-0001',
          poNumber: 'PO-2026-0001',
          status: 'ORDERED',
          orderDate: new Date(),
          expectedDeliveryDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
          subtotal: poSubtotal,
          taxAmount: 0,
          shippingCost: 1500,
          totalAmount: poSubtotal + 1500,
          notes: 'Monthly flagship smartphone & earbuds replenishment for Islamabad branch',
          createdByUserId: owner.id,
          items: {
            create: [
              {
                productId: smartphoneProduct.id,
                quantity: 10,
                orderedQty: 10,
                receivedQty: 0,
                unitCost: 28200,
                lineTotal: 282000,
              },
              {
                productId: earbudsProduct.id,
                quantity: 20,
                orderedQty: 20,
                receivedQty: 0,
                unitCost: 2500,
                lineTotal: 50000,
              },
            ],
          },
        },
      });
    }

    const existingGrn = await prisma.goodsReceivedNote.findFirst({
      where: { businessId: demoBiz.id, grnNumber: 'GRN-2026-0001' },
    });
    if (!existingGrn) {
      const seedImeis = [
        '358582915802891',
        '358582915802892',
        '358582915802893',
        '358582915802894',
        '358582915802895',
      ];
      const grnTotal = 5 * 28500; // 142,500
      const createdGrn = await prisma.goodsReceivedNote.create({
        data: {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          supplierId: mobileSupplier.id,
          grnNumber: 'GRN-2026-0001',
          supplierInvoiceRef: 'AFMD-INV-8841',
          receivedByUserId: owner.id,
          receivedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
          totalReceivedCost: grnTotal,
          paymentStatus: 'PARTIAL',
          amountPaid: 100000,
          notes: 'Opening consignment of 5 PTA-approved Smartphone 4G 64GB units (Rs. 100,000 paid via Bank, Rs. 42,500 credit)',
          items: {
            create: [
              {
                productId: smartphoneProduct.id,
                quantityReceived: seedImeis.length,
                unitCost: 28500,
                sellingPriceUpdate: 34999,
                capturedSerials: seedImeis,
              },
            ],
          },
        },
      });

      for (const serialNumber of seedImeis) {
        const exists = await prisma.productSerial.findUnique({
          where: { businessId_serialNumber: { businessId: demoBiz.id, serialNumber } },
        });
        if (!exists) {
          await prisma.productSerial.create({
            data: {
              businessId: demoBiz.id,
              companyId: demoCompany.id,
              storeId: isbStore.id,
              productId: smartphoneProduct.id,
              grnId: createdGrn.id,
              supplierId: mobileSupplier.id,
              serialNumber,
              status: 'IN_STOCK',
              warrantyMonths: 12,
              notes: 'Received via GRN-2026-0001',
            },
          });
        } else {
          await prisma.productSerial.update({
            where: { id: exists.id },
            data: {
              companyId: demoCompany.id,
              storeId: isbStore.id,
              grnId: createdGrn.id,
              supplierId: mobileSupplier.id,
            },
          });
        }
      }

      const existingLedger = await prisma.supplierLedgerEntry.findFirst({
        where: { businessId: demoBiz.id, supplierId: mobileSupplier.id, referenceId: createdGrn.id },
      });
      if (!existingLedger) {
        await prisma.supplierLedgerEntry.create({
          data: {
            businessId: demoBiz.id,
            supplierId: mobileSupplier.id,
            type: 'GRN',
            referenceId: createdGrn.id,
            amount: 42500,
            balanceAfter: 42500,
            notes: 'GRN-2026-0001 — Total Rs. 142,500, Paid Rs. 100,000, Payable Rs. 42,500',
          },
        });
      }
    } else {
      const existingLedger = await prisma.supplierLedgerEntry.findFirst({
        where: { businessId: demoBiz.id, supplierId: mobileSupplier.id, referenceId: existingGrn.id },
      });
      if (!existingLedger) {
        await prisma.supplierLedgerEntry.create({
          data: {
            businessId: demoBiz.id,
            supplierId: mobileSupplier.id,
            type: 'GRN',
            referenceId: existingGrn.id,
            amount: 42500,
            balanceAfter: 42500,
            notes: 'GRN-2026-0001 — Total Rs. 142,500, Paid Rs. 100,000, Payable Rs. 42,500',
          },
        });
      }
    }
  }

  // 3c. Seed Khata Customer: Tariq Mehmood (03001234567) with Rs. 10,000 limit & Rs. 3,200 balance + historical ledger
  let tariq = await prisma.customer.findFirst({
    where: { businessId: demoBiz.id, phone: '03001234567' },
  });
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
  const twelveDaysAgo = new Date(Date.now() - 12 * 24 * 60 * 60 * 1000);

  if (!tariq) {
    tariq = await prisma.customer.create({
      data: {
        businessId: demoBiz.id,
        companyId: demoCompany.id,
        storeId: isbStore.id,
        name: 'Tariq Mehmood',
        phone: '03001234567',
        whatsappNumber: '03001234567',
        email: 'tariq.mehmood@example.pk',
        address: 'House 22, Street 9, F-10/3, Islamabad',
        customerType: 'KHATA',
        creditLimit: 10000,
        outstandingBalance: 3200,
        currentBalance: 3200,
        lastPaymentDate: threeDaysAgo,
        notes: 'Regular monthly neighborhood Khata customer — prefers EasyPaisa & WhatsApp receipts.',
        isActive: true,
      },
    });
  } else {
    tariq = await prisma.customer.update({
      where: { id: tariq.id },
      data: {
        companyId: demoCompany.id,
        storeId: isbStore.id,
        whatsappNumber: tariq.whatsappNumber || '03001234567',
        customerType: 'KHATA',
        creditLimit: 10000,
        currentBalance: tariq.outstandingBalance,
        lastPaymentDate: tariq.lastPaymentDate || threeDaysAgo,
      },
    });
  }

  const existingTariqLedger = await prisma.customerLedgerEntry.count({
    where: { businessId: demoBiz.id, customerId: tariq.id },
  });
  if (existingTariqLedger === 0) {
    await prisma.customerLedgerEntry.createMany({
      data: [
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          customerId: tariq.id,
          type: 'invoice',
          entryType: 'CREDIT_SALE',
          referenceNumber: 'INV-2026-0812',
          amount: 4500,
          debitAmount: 4500,
          creditAmount: 0,
          balanceAfter: 4500,
          runningBalance: 4500,
          recordedByUserId: owner.id,
          notes: 'Monthly grocery & tea credit purchase (Super Mart - Islamabad)',
          createdAt: twelveDaysAgo,
        },
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          customerId: tariq.id,
          type: 'invoice',
          entryType: 'PARTIAL_SALE_BALANCE',
          referenceNumber: 'INV-2026-0894',
          amount: 1700,
          debitAmount: 1700,
          creditAmount: 0,
          balanceAfter: 6200,
          runningBalance: 6200,
          recordedByUserId: manager.id,
          notes: 'Split checkout — Rs. 1,000 paid cash, Rs. 1,700 posted to Khata',
          createdAt: sixDaysAgo,
        },
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          customerId: tariq.id,
          type: 'payment',
          entryType: 'PAYMENT_RECEIVED',
          referenceNumber: 'PAY-2026-0001',
          amount: 3000,
          debitAmount: 0,
          creditAmount: 3000,
          balanceAfter: 3200,
          runningBalance: 3200,
          paymentMethod: 'EASYPAISA',
          recordedByUserId: manager.id,
          notes: 'Partial Khata payment received via EasyPaisa (TXN #EP-88412)',
          createdAt: threeDaysAgo,
        },
      ],
    });
  }

  const existingSana = await prisma.customer.findFirst({
    where: { businessId: demoBiz.id, phone: '03215544332' },
  });
  if (!existingSana) {
    await prisma.customer.create({
      data: {
        businessId: demoBiz.id,
        companyId: demoCompany.id,
        storeId: isbStore.id,
        name: 'Sanaullah Traders',
        phone: '03215544332',
        whatsappNumber: '03215544332',
        address: 'Blue Area, Islamabad',
        customerType: 'REGULAR',
        creditLimit: 25000,
        outstandingBalance: 0,
        currentBalance: 0,
        notes: 'Corporate office pantry account (settled)',
        isActive: true,
      },
    });
  }

  // 3d. Seed Default Expense Categories & Sample Monthly Operating Expenses
  const defaultExpenseCats = [
    'Store Rent',
    'Electricity & Utilities (WAPDA/IESCO)',
    'Internet & Phone',
    'Staff Salaries & Wages',
    'Packaging & Thermal Rolls',
    'Freight & Delivery',
    'Maintenance & Repairs',
    'Marketing & Ads',
    'Miscellaneous',
  ];
  const catMap = {};
  for (const catName of defaultExpenseCats) {
    const cat = await prisma.expenseCategory.upsert({
      where: { businessId_name: { businessId: demoBiz.id, name: catName } },
      update: { companyId: demoCompany.id, isActive: true },
      create: {
        businessId: demoBiz.id,
        companyId: demoCompany.id,
        name: catName,
        isSystem: true,
        isActive: true,
      },
    });
    catMap[catName] = cat.id;
  }

  const existingDemoExpenses = await prisma.expense.count({
    where: { businessId: demoBiz.id, isActive: true },
  });
  if (existingDemoExpenses === 0) {
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 2);
    const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
    const yesterday = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);

    await prisma.expense.createMany({
      data: [
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          categoryId: catMap['Store Rent'],
          category: 'Store Rent',
          title: 'F-10 Markaz Shop Monthly Rent',
          description: 'F-10 Markaz Shop Monthly Rent',
          amount: 45000,
          taxAmount: 0,
          paymentMethod: 'BANK_RAAST',
          vendorName: 'Al-Noor Plaza Management',
          referenceNumber: 'RENT-DEC-2026',
          expenseDate: startOfMonth,
          isRecurringMonthly: true,
          recordedByUserId: owner.id,
          notes: 'Paid via Meezan Bank Raast transfer',
        },
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          categoryId: catMap['Electricity & Utilities (WAPDA/IESCO)'],
          category: 'Electricity & Utilities (WAPDA/IESCO)',
          title: 'IESCO Commercial Electricity Bill',
          description: 'IESCO Commercial Electricity Bill',
          amount: 14800,
          taxAmount: 2250,
          paymentMethod: 'EASYPAISA',
          vendorName: 'IESCO Islamabad',
          referenceNumber: 'IESCO-449102',
          expenseDate: fiveDaysAgo,
          isRecurringMonthly: true,
          recordedByUserId: manager.id,
          notes: 'Includes Rs. 2,250 claimable input GST on commercial meter',
        },
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          categoryId: catMap['Packaging & Thermal Rolls'],
          category: 'Packaging & Thermal Rolls',
          title: '80mm Thermal Paper Rolls (Box of 50) & Carry Bags',
          description: '80mm Thermal Paper Rolls (Box of 50) & Carry Bags',
          amount: 3200,
          taxAmount: 480,
          paymentMethod: 'CASH_DRAWER',
          vendorName: 'Raja Paper & Packaging',
          referenceNumber: 'INV-RPP-192',
          expenseDate: yesterday,
          isRecurringMonthly: false,
          recordedByUserId: manager.id,
          notes: 'Paid from Register #1 cash drawer',
        },
      ],
    });
  }

  // 3e. Seed 12 days of StaffAttendance logs & sample CommissionLedger entries for sales@dharix.com
  const existingSalesAttCount = await prisma.staffAttendance.count({
    where: { businessId: demoBiz.id, staffUserId: salesperson.id },
  });
  if (existingSalesAttCount === 0) {
    const nowPkt = new Date();
    const year = nowPkt.getFullYear();
    const monthIdx = nowPkt.getMonth(); // 0-based
    const currentDay = nowPkt.getDate();
    const startDay = Math.max(1, currentDay - 12);
    const statuses = [
      'PRESENT', 'PRESENT', 'PRESENT', 'LATE', 'PRESENT', 'PRESENT',
      'PRESENT', 'HALF_DAY', 'PRESENT', 'PRESENT', 'PRESENT', 'PRESENT',
    ];
    for (let i = 0; i < 12; i++) {
      const dayNum = startDay + i;
      const d = new Date(year, monthIdx, dayNum);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const st = statuses[i] || 'PRESENT';
      const inHour = st === 'LATE' ? 11 : 10;
      const inMin = st === 'LATE' ? 15 : 0;
      const workedMins = st === 'HALF_DAY' ? 270 : st === 'LATE' ? 465 : 540;
      const clockInAt = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), inHour - 5, inMin, 0));
      const clockOutAt = new Date(clockInAt.getTime() + workedMins * 60000);

      await prisma.staffAttendance.upsert({
        where: {
          businessId_staffUserId_attendanceDate: {
            businessId: demoBiz.id,
            staffUserId: salesperson.id,
            attendanceDate: dateStr,
          },
        },
        update: {},
        create: {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          staffUserId: salesperson.id,
          attendanceDate: dateStr,
          clockInAt,
          clockOutAt,
          totalWorkedMinutes: workedMins,
          status: st,
          clockInMethod: 'POS_PIN',
          notes: st === 'LATE' ? 'Arrived 15 mins late (traffic)' : st === 'HALF_DAY' ? 'Approved half-day leave' : 'Regular counter shift',
        },
      });
    }
    // Also seed 5 attendance logs for manager@dharix.com
    for (let i = 0; i < 5; i++) {
      const dayNum = Math.max(1, currentDay - 5) + i;
      const d = new Date(year, monthIdx, dayNum);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const clockInAt = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 4, 45, 0));
      const clockOutAt = new Date(clockInAt.getTime() + 570 * 60000);
      await prisma.staffAttendance.upsert({
        where: {
          businessId_staffUserId_attendanceDate: {
            businessId: demoBiz.id,
            staffUserId: manager.id,
            attendanceDate: dateStr,
          },
        },
        update: {},
        create: {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          staffUserId: manager.id,
          attendanceDate: dateStr,
          clockInAt,
          clockOutAt,
          totalWorkedMinutes: 570,
          status: 'PRESENT',
          clockInMethod: 'POS_PIN',
          notes: 'Branch manager shift',
        },
      });
    }
  }

  const existingCommCount = await prisma.commissionLedger.count({
    where: { businessId: demoBiz.id, staffUserId: salesperson.id },
  });
  if (existingCommCount === 0) {
    const fourDaysAgo = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000);
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const oneDayAgo = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);
    await prisma.commissionLedger.createMany({
      data: [
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          staffUserId: salesperson.id,
          entryType: 'EARNED_ON_SALE',
          netSaleBasis: 35000,
          commissionAmount: 700,
          notes: '2% commission on Smartphone 4G 64GB counter sale',
          createdAt: fourDaysAgo,
        },
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          staffUserId: salesperson.id,
          entryType: 'EARNED_ON_SALE',
          netSaleBasis: 27000,
          commissionAmount: 540,
          notes: '2% commission on accessories & grocery floor sales',
          createdAt: twoDaysAgo,
        },
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          staffUserId: salesperson.id,
          entryType: 'CLAWBACK_ON_RETURN',
          netSaleBasis: -7000,
          commissionAmount: -140,
          notes: 'Proportional commission clawback on customer return',
          createdAt: oneDayAgo,
        },
        {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          storeId: isbStore.id,
          staffUserId: manager.id,
          entryType: 'EARNED_ON_SALE',
          netSaleBasis: 45000,
          commissionAmount: 450,
          notes: '1% branch manager commission on bulk counter invoice',
          createdAt: twoDaysAgo,
        },
      ],
    });
  }

  // 4. Company 2: Active 3-Day Free Trial Store for trial@dharix.com
  let trialBiz = await prisma.business.findUnique({ where: { slug: 'lahore-fresh-trial' } });
  if (!trialBiz) {
    trialBiz = await prisma.business.create({
      data: {
        name: 'Lahore Fresh Trial Mart',
        slug: 'lahore-fresh-trial',
        email: 'trial@dharix.com',
        phone: '042-35190011',
        address: 'Model Town Link Road, Lahore',
        currency: 'PKR',
        timezone: 'Asia/Karachi',
        defaultTaxRate: 0,
      },
    });
  }

  const trialRoles = await ensureRolesForBusiness(trialBiz.id);
  const trialEndsAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

  let trialCompany = await prisma.company.findUnique({ where: { businessId: trialBiz.id } });
  if (!trialCompany) {
    trialCompany = await prisma.company.create({
      data: {
        businessId: trialBiz.id,
        name: 'Lahore Fresh Trial Mart',
        ownerUserId: trialOwner.id,
        planTier: 'TRIAL',
        subscriptionStatus: 'TRIALING',
        trialEndsAt,
        maxStores: 1,
        maxUsersPerStore: 2,
      },
    });
  }

  let trialStore = await prisma.store.findFirst({ where: { companyId: trialCompany.id } });
  if (!trialStore) {
    trialStore = await prisma.store.create({
      data: {
        companyId: trialCompany.id,
        name: 'Lahore Fresh — Model Town',
        city: 'Lahore',
        address: 'Model Town Link Road, Lahore',
        phone: '042-35190011',
        registerNumber: 'Register #1',
        isActive: true,
      },
    });
  }

  await prisma.businessMembership.upsert({
    where: { userId_businessId: { userId: trialOwner.id, businessId: trialBiz.id } },
    update: { roleId: trialRoles.OWNER.id, isActive: true },
    create: { userId: trialOwner.id, businessId: trialBiz.id, roleId: trialRoles.OWNER.id, isActive: true },
  });

  await prisma.storeUser.upsert({
    where: { userId_companyId: { userId: trialOwner.id, companyId: trialCompany.id } },
    update: { role: 'COMPANY_OWNER', storeId: null, pinCode: hashPin('1111'), isActive: true },
    create: {
      userId: trialOwner.id,
      companyId: trialCompany.id,
      storeId: null,
      role: 'COMPANY_OWNER',
      pinCode: hashPin('1111'),
      isActive: true,
    },
  });

  await ensureTaxSlabs(trialBiz.id, trialCompany.id, trialStore.id);
  await ensureSampleProducts(trialBiz.id, trialCompany.id, trialStore.id, [
    { sku: 'LFT-RICE-5KG', barcode: '8964003003018', name: 'Super Kernel Basmati Rice 5kg', costPrice: 1450, salePrice: 1750, stock: 40, unit: 'bag', taxRate: 0 },
    { sku: 'LFT-SUGAR-1KG', barcode: '8964003003025', name: 'White Sugar 1kg Pack', costPrice: 135, salePrice: 160, stock: 100, unit: 'kg', taxRate: 0 },
  ]);

  // 5. Seed PlatformPaymentSettings, Plan Annual Pricing/Features & Sample Subscription Payment Requests
  await prisma.platformPaymentSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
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
        'Transfer the exact subscription amount via JazzCash, EasyPaisa, or Raast IBAN and upload a clear receipt screenshot showing the Transaction ID (TID). Verification takes 10–30 minutes.',
    },
  });

  const planEnrichments = [
    {
      tier: 'TRIAL',
      displayName: '3-Day Free Trial',
      monthlyPricePkr: 0,
      annualPricePkr: 0,
      featuresList: [
        '1 Store / Branch & up to 2 Staff Accounts',
        'Core POS Barcode Checkout & 80mm Thermal Receipts',
        'Basic Inventory & Customer Khata Ledger',
        'Offline POS Queue & Today Sales CSV Preview',
      ],
    },
    {
      tier: 'BASIC',
      displayName: 'Basic Retail',
      monthlyPricePkr: 2500,
      annualPricePkr: 25000,
      featuresList: [
        '1 Store / Branch · Up to 2 Staff Accounts',
        'Full POS, Returns, Exchanges & IMEI Serial Tracking',
        'Customer Khata Ledger & WhatsApp Receipt Sharing',
        'Suppliers PO/GRN, Expenses, P&L, Payroll & Data Exports',
      ],
    },
    {
      tier: 'PRO',
      displayName: 'Pro Multi-Branch',
      monthlyPricePkr: 5500,
      annualPricePkr: 55000,
      featuresList: [
        'Up to 3 City Branches · Up to 5 Staff / Branch',
        'Multi-Branch Switcher & Consolidated Owner P&L',
        'FBR POS Fiscalization & GST Annex-C Reports',
        'Salesperson Commissions, Attendance & Monthly Payroll',
      ],
    },
    {
      tier: 'ENTERPRISE',
      displayName: 'Enterprise Chain',
      monthlyPricePkr: 12000,
      annualPricePkr: 120000,
      featuresList: [
        'Unlimited City Branches & Unlimited Staff Seats',
        'Custom FBR IMS Integration & Dedicated Onboarding',
        'On-Demand Tenant Backups & Full Archive Exports',
        'Priority WhatsApp & Phone Support across Pakistan',
      ],
    },
  ];

  for (const p of planEnrichments) {
    await prisma.platformPlanConfig.updateMany({
      where: { tier: p.tier },
      data: {
        displayName: p.displayName,
        pricePkr: p.monthlyPricePkr,
        monthlyPricePkr: p.monthlyPricePkr,
        annualPricePkr: p.annualPricePkr,
        featuresList: p.featuresList,
      },
    });
  }

  // Ensure demoCompany has a valid currentPeriodEndsAt (30 days out)
  const thirtyDaysOut = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await prisma.company.update({
    where: { id: demoCompany.id },
    data: {
      currentPeriodEndsAt: demoCompany.currentPeriodEndsAt || thirtyDaysOut,
      subscriptionExpiresAt: demoCompany.subscriptionExpiresAt || thirtyDaysOut,
    },
  });

  // Seed 1 APPROVED invoice for Dharix Demo Retail Pvt Ltd & 1 PENDING_VERIFICATION submission from Trial Mart
  const demoReceiptSvg =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="260" viewBox="0 0 420 260"><rect width="420" height="260" rx="16" fill="#0f172a"/><rect x="16" y="16" width="388" height="228" rx="12" fill="#ffffff"/><text x="210" y="54" text-anchor="middle" font-family="Arial,sans-serif" font-size="16" font-weight="bold" fill="#059669">JAZZCASH TRANSFER SUCCESSFUL</text><text x="210" y="92" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" font-weight="bold" fill="#0f172a">Rs. 2,500</text><text x="40" y="135" font-family="monospace" font-size="13" fill="#475569">TID: JC-9823410774</text><text x="40" y="160" font-family="monospace" font-size="13" fill="#475569">To : Dharix Technologies (0301-8854210)</text><text x="40" y="185" font-family="monospace" font-size="13" fill="#475569">From: Lahore Fresh Mart (0322-4411890)</text><text x="40" y="215" font-family="monospace" font-size="12" fill="#059669">Ref: SUB-2026-0002 · Basic Monthly</text></svg>`,
    );

  const existingSub1 = await prisma.subscriptionPaymentRequest.findUnique({ where: { invoiceNumber: 'SUB-2026-0001' } });
  if (!existingSub1) {
    await prisma.subscriptionPaymentRequest.create({
      data: {
        invoiceNumber: 'SUB-2026-0001',
        companyId: demoCompany.id,
        submittedByUserId: owner.id,
        targetPlanTier: 'PRO',
        billingCycle: 'MONTHLY',
        amountPkr: 5500,
        paymentMethod: 'RAAST_BANK_TRANSFER',
        senderAccountName: 'Dharix Demo Retail Pvt Ltd',
        senderPhoneOrAccount: 'PK88MEZN0002010109988776',
        transactionId: 'RAAST-20261201-88412',
        status: 'APPROVED',
        reviewedByAdminId: superAdmin.id,
        reviewedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        periodStartsAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        periodEndsAt: thirtyDaysOut,
        notes: 'Monthly Pro Multi-Branch subscription settled via Raast IBAN',
      },
    });
  }

  const existingSub2 = await prisma.subscriptionPaymentRequest.findUnique({ where: { invoiceNumber: 'SUB-2026-0002' } });
  if (!existingSub2) {
    await prisma.subscriptionPaymentRequest.create({
      data: {
        invoiceNumber: 'SUB-2026-0002',
        companyId: trialCompany.id,
        submittedByUserId: trialOwner.id,
        targetPlanTier: 'BASIC',
        billingCycle: 'MONTHLY',
        amountPkr: 2500,
        paymentMethod: 'JAZZCASH',
        senderAccountName: 'Bilal Ahmed (Lahore Fresh)',
        senderPhoneOrAccount: '0322-4411890',
        transactionId: 'JC-9823410774',
        receiptImageUrl: demoReceiptSvg,
        status: 'PENDING_VERIFICATION',
        notes: 'Upgrading from 3-day free trial to Basic Monthly plan',
      },
    });
  }

  // Seed 1 sample IN_TRANSIT Stock Transfer (TRF-2026-0001): Super Mart - Islamabad -> Prince Store
  const existingTransfer = await prisma.stockTransfer.findUnique({
    where: { transferNumber: 'TRF-2026-0001' },
  });
  if (!existingTransfer) {
    const srcPhone = await prisma.product.findUnique({
      where: { businessId_sku: { businessId: demoBiz.id, sku: 'DDR-PHN-64' } },
    });
    const srcAdapter = await prisma.product.findUnique({
      where: { businessId_sku: { businessId: demoBiz.id, sku: 'DDR-USBC-20W' } },
    });
    const dstAdapter = await prisma.product.findUnique({
      where: { businessId_sku: { businessId: demoBiz.id, sku: 'PRC-USBC-20W' } },
    });

    if (srcPhone && srcAdapter) {
      const trfImeis = ['358901245678901', '358901245678902'];
      const totalVal = 2 * Number(srcPhone.costPrice) + 10 * Number(srcAdapter.costPrice);

      const transfer = await prisma.stockTransfer.create({
        data: {
          businessId: demoBiz.id,
          companyId: demoCompany.id,
          transferNumber: 'TRF-2026-0001',
          fromStoreId: isbStore.id,
          toStoreId: princeStore.id,
          status: 'IN_TRANSIT',
          courierOrDriverName: 'TCS Express / Rider Kamran',
          trackingOrVehicleRef: 'TCS-PK-9928410',
          dispatchedByUserId: owner.id,
          dispatchedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
          totalCostValuation: totalVal,
          notes: 'Weekly restock shipment from Super Mart Islamabad to Prince Store Rawalpindi',
          items: {
            create: [
              {
                productId: srcPhone.id,
                dispatchedQty: 2,
                receivedQty: 0,
                missingOrDamagedQty: 0,
                unitCost: srcPhone.costPrice,
                dispatchedSerials: trfImeis,
                receivedSerials: [],
              },
              {
                productId: srcAdapter.id,
                destinationProductId: dstAdapter?.id ?? null,
                dispatchedQty: 10,
                receivedQty: 0,
                missingOrDamagedQty: 0,
                unitCost: srcAdapter.costPrice,
                dispatchedSerials: [],
                receivedSerials: [],
              },
            ],
          },
        },
      });

      // Lock the 2 IMEIs as IN_TRANSIT
      for (const sn of trfImeis) {
        await prisma.productSerial.upsert({
          where: { businessId_serialNumber: { businessId: demoBiz.id, serialNumber: sn } },
          update: {
            status: 'IN_TRANSIT',
            activeTransferId: transfer.id,
            storeId: isbStore.id,
            companyId: demoCompany.id,
          },
          create: {
            businessId: demoBiz.id,
            companyId: demoCompany.id,
            storeId: isbStore.id,
            productId: srcPhone.id,
            serialNumber: sn,
            status: 'IN_TRANSIT',
            activeTransferId: transfer.id,
            warrantyMonths: 12,
          },
        });
      }

      // Update destination branch inTransitInQty for the adapter if it already exists on Prince Store
      if (dstAdapter) {
        await prisma.inventoryItem.updateMany({
          where: { businessId: demoBiz.id, productId: dstAdapter.id },
          data: { inTransitInQty: { increment: 10 } },
        });
      }
    }
  }

  // Seed Loyalty Program Config, Promo Coupons, Customer Loyalty Points, and Gift Cards
  for (const comp of [demoCompany, trialCompany]) {
    await prisma.loyaltyProgramConfig.upsert({
      where: { companyId: comp.id },
      update: {},
      create: {
        companyId: comp.id,
        isEnabled: true,
        earnSpendUnitPkr: 100,
        earnPointsPerUnit: 1,
        redeemPointValuePkr: 1,
        minPointsToRedeem: 50,
        maxRedeemPercentOfBill: 50,
        excludeTaxFromPointsCalc: true,
        allowPointsOnKhataCredit: false,
        silverTierPoints: 500,
        goldTierPoints: 2000,
      },
    });
  }

  // 2 Active Promo Coupons for Demo Company
  const oneYearOut = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  await prisma.promoCoupon.upsert({
    where: { companyId_code: { companyId: demoCompany.id, code: 'WELCOME10' } },
    update: {
      isActive: true,
      validUntil: oneYearOut,
    },
    create: {
      companyId: demoCompany.id,
      code: 'WELCOME10',
      title: 'Welcome 10% Storewide Discount (Up to Rs. 1,500)',
      discountType: 'PERCENTAGE',
      discountValue: 10,
      minCartSubtotalPkr: 500,
      maxDiscountCapPkr: 1500,
      validFrom: new Date(Date.now() - 24 * 60 * 60 * 1000),
      validUntil: oneYearOut,
      totalUsageLimit: 500,
      perCustomerLimit: 5,
      isActive: true,
    },
  });

  await prisma.promoCoupon.upsert({
    where: { companyId_code: { companyId: demoCompany.id, code: 'ACC500' } },
    update: {
      isActive: true,
      applicableDepartmentId: deptAccessories.id,
      validUntil: oneYearOut,
    },
    create: {
      companyId: demoCompany.id,
      code: 'ACC500',
      title: 'Flat Rs. 500 Off Accessories Department',
      discountType: 'FIXED_AMOUNT',
      discountValue: 500,
      minCartSubtotalPkr: 1500,
      maxDiscountCapPkr: 500,
      applicableDepartmentId: deptAccessories.id,
      validFrom: new Date(Date.now() - 24 * 60 * 60 * 1000),
      validUntil: oneYearOut,
      totalUsageLimit: 250,
      perCustomerLimit: 3,
      isActive: true,
    },
  });

  // Seed 450 loyalty points on Tariq Mehmood (03001234567)
  let tariqCustomer = await prisma.customer.findFirst({
    where: {
      businessId: demoBiz.id,
      OR: [{ phone: { contains: '3001234567' } }, { name: { contains: 'Tariq Mehmood', mode: 'insensitive' } }],
    },
  });
  if (!tariqCustomer) {
    tariqCustomer = await prisma.customer.create({
      data: {
        businessId: demoBiz.id,
        companyId: demoCompany.id,
        storeId: isbStore.id,
        name: 'Tariq Mehmood',
        phone: '03001234567',
        whatsappNumber: '03001234567',
        customerType: 'KHATA',
        creditLimit: 25000,
        outstandingBalance: 3200,
        currentBalance: 3200,
        loyaltyPointsBalance: 450,
        lifetimePointsEarned: 450,
        loyaltyTier: 'BRONZE',
        isActive: true,
      },
    });
  }
  const existingTariqLoyaltyCount = await prisma.loyaltyLedgerEntry.count({
    where: { customerId: tariqCustomer.id },
  });
  if (existingTariqLoyaltyCount === 0) {
    await prisma.customer.update({
      where: { id: tariqCustomer.id },
      data: {
        phone: tariqCustomer.phone || '03001234567',
        loyaltyPointsBalance: 450,
        lifetimePointsEarned: 450,
        loyaltyTier: 'BRONZE',
      },
    });
    await prisma.loyaltyLedgerEntry.create({
      data: {
        companyId: demoCompany.id,
        storeId: isbStore.id,
        customerId: tariqCustomer.id,
        entryType: 'EARNED_ON_SALE',
        pointsDelta: 450,
        balanceAfter: 450,
        notes: 'Accumulated loyalty reward points from prior retail purchases',
      },
    });
  }

  // Seed 2 Active Store Gift Cards (GC-1000-2026: Rs. 2,500 & GC-5000-2026: Rs. 5,000)
  const seededGiftCards = [
    {
      cardCode: 'GC-1000-2026',
      initialBalancePkr: 2500,
      recipientName: 'Sana Ullah',
      recipientPhone: '0301-4422119',
      storeId: isbStore.id,
    },
    {
      cardCode: 'GC-5000-2026',
      initialBalancePkr: 5000,
      recipientName: 'Ayesha Khan',
      recipientPhone: '0321-8899441',
      storeId: princeStore.id,
    },
  ];
  for (const gc of seededGiftCards) {
    const existingGc = await prisma.giftCard.findUnique({
      where: { companyId_cardCode: { companyId: demoCompany.id, cardCode: gc.cardCode } },
    });
    if (!existingGc) {
      await prisma.giftCard.create({
        data: {
          companyId: demoCompany.id,
          issuedStoreId: gc.storeId,
          cardCode: gc.cardCode,
          initialBalancePkr: gc.initialBalancePkr,
          currentBalancePkr: gc.initialBalancePkr,
          recipientName: gc.recipientName,
          recipientPhone: gc.recipientPhone,
          expiresAt: oneYearOut,
          status: 'ACTIVE',
          issuedByUserId: owner.id,
          transactions: {
            create: {
              storeId: gc.storeId,
              type: 'ISSUED',
              paymentMethod: 'CASH',
              amountPkr: gc.initialBalancePkr,
              balanceAfterPkr: gc.initialBalancePkr,
              notes: 'Demo store gift voucher issued',
            },
          },
        },
      });
    }
  }

  // Seed NotificationPreferences & 3 Realistic Unread SystemNotifications
  for (const st of [isbStore, lhrStore, princeStore]) {
    await prisma.notificationPreference.upsert({
      where: { companyId_storeId: { companyId: demoCompany.id, storeId: st.id } },
      update: {},
      create: {
        companyId: demoCompany.id,
        storeId: st.id,
        ownerWhatsAppNumber: '923001122334',
        ownerAlertEmail: 'talhadhariwal04@gmail.com',
        dailyClosingAutoTriggerOnZReport: true,
        dailyClosingScheduledTime: '22:00',
        includeStaffCommissionsInClosing: true,
        lowStockAlertEnabled: true,
        lowStockNotifyFrequency: 'INSTANT_ON_SALE',
        trialExpiryRemindersEnabled: true,
      },
    });
  }

  if (trialStore) {
    await prisma.notificationPreference.upsert({
      where: { companyId_storeId: { companyId: trialCompany.id, storeId: trialStore.id } },
      update: {},
      create: {
        companyId: trialCompany.id,
        storeId: trialStore.id,
        ownerWhatsAppNumber: '923224411890',
        ownerAlertEmail: 'trial@dharix.com',
        dailyClosingAutoTriggerOnZReport: true,
        dailyClosingScheduledTime: '22:00',
        includeStaffCommissionsInClosing: true,
        lowStockAlertEnabled: true,
        lowStockNotifyFrequency: 'INSTANT_ON_SALE',
        trialExpiryRemindersEnabled: true,
      },
    });
  }

  // Ensure one flagship product is cleanly below branch threshold for immediate Low-Stock testing
  const lowStockPhone = await prisma.product.findUnique({
    where: { businessId_sku: { businessId: demoBiz.id, sku: 'PRC-IP18-P512' } },
  });
  if (lowStockPhone) {
    await prisma.inventoryItem.updateMany({
      where: { businessId: demoBiz.id, productId: lowStockPhone.id },
      data: { lowStockThreshold: 5, preferredReorderQty: 6 },
    });
  }

  const existingDemoNotifCount = await prisma.systemNotification.count({
    where: { companyId: demoCompany.id },
  });
  if (existingDemoNotifCount === 0) {
    const closingWaText = [
      `📊 *DHARIX DAILY CLOSING SUMMARY*`,
      `🏪 Store: Super Mart - Islamabad (Register #1)`,
      `📅 Date: ${new Date().toLocaleDateString()} · Closed By: Bilal Ahmed (MGR-001)`,
      `────────────────────`,
      `🧾 Invoices: 18 | Returns: 1`,
      `💰 Gross Sales: Rs. 184,500`,
      `✅ Net Sales: Rs. 176,200`,
      `💵 Cash in Drawer: Expected Rs. 92,400 | Counted Rs. 92,400 (Variance Rs. 0)`,
      `📱 Digital & Card: EasyPaisa Rs. 34,800 · JazzCash Rs. 18,500 · Card/Bank Rs. 22,000`,
      `📒 Khata Credit: Issued Rs. 8,500 | Collected Rs. 12,000`,
      `💸 Cash Drawer Expenses: Rs. 2,150`,
      `📈 Est. Gross Profit: Rs. 31,940`,
      `⭐ Top Item: Smartphone 4G 64GB (4 pcs)`,
    ].join('\n');

    await prisma.systemNotification.create({
      data: {
        companyId: demoCompany.id,
        storeId: isbStore.id,
        targetRole: 'COMPANY_OWNER',
        category: 'DAILY_CLOSING_SUMMARY',
        severity: 'INFO',
        title: 'Daily Closing Summary — Super Mart - Islamabad (Rs. 176,200 Net)',
        messageBody:
          'Shift closed by MGR-001 with Rs. 0 cash variance across 18 invoices. Expected cash Rs. 92,400, Digital Rs. 75,300, Est. Gross Profit Rs. 31,940.',
        formattedWhatsAppText: closingWaText,
        actionUrl: '/reports',
        metadataJson: {
          storeName: 'Super Mart - Islamabad',
          netSales: 176200,
          cashVariance: 0,
          estimatedGrossProfit: 31940,
        },
        dedupeKey: 'seed-daily-closing-1',
        isRead: false,
        deliveryChannelStatus: 'WHATSAPP_READY',
      },
    });

    const lowStockWaText = [
      `⚠️ *LOW-STOCK REORDER ALERT*`,
      `🏪 Branch: Prince Store (Rawalpindi)`,
      `📦 Item: iPhone 18 Pro 512GB (SKU: PRC-IP18-P512)`,
      `📉 On Hand: 4 pcs (Reorder Threshold: 5 pcs)`,
      `🛒 Suggested Reorder Qty: 6 pcs`,
      `Please approve a Draft Purchase Order in Dharix Inventory.`,
    ].join('\n');

    await prisma.systemNotification.create({
      data: {
        companyId: demoCompany.id,
        storeId: princeStore.id,
        targetRole: 'STORE_MANAGER',
        category: 'LOW_STOCK_ALERT',
        severity: 'WARNING',
        title: 'Low Stock: iPhone 18 Pro 512GB (4 left ≤ threshold 5)',
        messageBody:
          'Prince Store stock for iPhone 18 Pro 512GB dropped to 4 pcs (threshold: 5 pcs). Recommended reorder quantity: 6 pcs.',
        formattedWhatsAppText: lowStockWaText,
        actionUrl: '/inventory?filter=low-stock',
        metadataJson: {
          productId: lowStockPhone?.id ?? null,
          sku: 'PRC-IP18-P512',
          onHand: 4,
          lowStockThreshold: 5,
          preferredReorderQty: 6,
        },
        dedupeKey: 'seed-low-stock-ip18',
        isRead: false,
        deliveryChannelStatus: 'WHATSAPP_READY',
      },
    });
  }

  const existingTrialNotifCount = await prisma.systemNotification.count({
    where: { companyId: trialCompany.id, category: 'TRIAL_EXPIRY_REMINDER' },
  });
  if (existingTrialNotifCount === 0) {
    const trialWaText = [
      `⏳ *DHARIX 3-DAY FREE TRIAL REMINDER*`,
      `🏢 Business: ${trialCompany.name}`,
      `⚠️ Your 3-Day Free Trial ends in less than 24 hours.`,
      `Upgrade via JazzCash, EasyPaisa, or Raast Bank Transfer under /subscription to keep your POS counters uninterrupted.`,
    ].join('\n');

    await prisma.systemNotification.create({
      data: {
        companyId: trialCompany.id,
        storeId: null,
        targetRole: 'COMPANY_OWNER',
        category: 'TRIAL_EXPIRY_REMINDER',
        severity: 'WARNING',
        title: '3-Day Free Trial Ending Soon — Upgrade to Keep POS Active',
        messageBody:
          'Your 3-Day Free Trial ends in less than 24 hours — upgrade via JazzCash, EasyPaisa, or Raast to keep your counter running.',
        formattedWhatsAppText: trialWaText,
        actionUrl: '/subscription',
        metadataJson: {
          planTier: 'TRIAL',
          milestone: 'UNDER_24H',
        },
        dedupeKey: 'seed-trial-reminder-24h',
        isRead: false,
        deliveryChannelStatus: 'WHATSAPP_READY',
      },
    });
  }

  // Backfill publicReceiptToken on existing sales for Digital E-Receipt QR verification
  const salesWithoutToken = await prisma.sale.findMany({
    where: { publicReceiptToken: null },
    select: { id: true },
  });
  for (const s of salesWithoutToken) {
    await prisma.sale.update({
      where: { id: s.id },
      data: { publicReceiptToken: crypto.randomBytes(12).toString('hex') },
    });
  }

  // =========================================================================
  // 14. THREE FREE DEMO STORE ACCOUNTS (WITH CLEARABLE isSampleData PRODUCTS)
  // =========================================================================
  async function seedFreeDemoStore({
    slug,
    businessName,
    planTier,
    maxStores,
    maxUsersPerStore,
    ownerEmail,
    ownerName,
    ownerStaffId,
    managerAccount,
    city,
    address,
    phone,
    registerNumber,
    tagline,
    themePreset,
    primaryColor,
    accentColor,
    receiptTemplateId,
    departmentsDef,
    supplierDef,
    customerDef,
    couponDef,
  }) {
    const owner = await upsertUser({
      email: ownerEmail,
      name: ownerName,
      password: 'Demo@123',
      isSuperAdmin: false,
    });
    await prisma.user.update({
      where: { id: owner.id },
      data: { emailVerified: true },
    });

    let biz = await prisma.business.findUnique({ where: { slug } });
    if (!biz) {
      biz = await prisma.business.create({
        data: {
          name: businessName,
          slug,
          currency: 'PKR',
          phone,
          address,
          defaultTaxRate: 0,
          maxSalespersonDiscountPercent: 5,
          requireManagerPinForReturns: true,
        },
      });
    }

    const roles = await ensureRolesForBusiness(biz.id);

    let comp = await prisma.company.findUnique({ where: { businessId: biz.id } });
    if (!comp) {
      comp = await prisma.company.create({
        data: {
          businessId: biz.id,
          name: businessName,
          ownerUserId: owner.id,
          planTier,
          subscriptionStatus: 'ACTIVE',
          trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          maxStores,
          maxUsersPerStore,
        },
      });
    } else {
      comp = await prisma.company.update({
        where: { id: comp.id },
        data: { planTier, subscriptionStatus: 'ACTIVE', maxStores, maxUsersPerStore },
      });
    }

    let store = await prisma.store.findFirst({ where: { companyId: comp.id, name: businessName } });
    if (!store) {
      store = await prisma.store.create({
        data: {
          companyId: comp.id,
          name: businessName,
          displayName: businessName,
          tagline,
          city,
          address,
          phone,
          registerNumber,
          themePreset,
          primaryColor,
          accentColor,
          showPoweredByDharix: true,
          isActive: true,
        },
      });
    } else {
      store = await prisma.store.update({
        where: { id: store.id },
        data: { displayName: businessName, tagline, themePreset, primaryColor, accentColor, registerNumber },
      });
    }

    await prisma.storeReceiptConfig.upsert({
      where: { storeId: store.id },
      update: {
        templateId: receiptTemplateId,
        selectedTemplateId: receiptTemplateId,
        paperWidth: '80mm',
        paperSize: '80mm',
      },
      create: {
        storeId: store.id,
        templateId: receiptTemplateId,
        selectedTemplateId: receiptTemplateId,
        paperWidth: '80mm',
        paperSize: '80mm',
        invoiceTitle: receiptTemplateId === 'ELECTRONICS_PRO_80MM' ? 'SALES & WARRANTY INVOICE' : 'SALES RECEIPT',
        showStoreLogo: true,
        showStoreAddressAndPhone: true,
        showCustomerInfo: true,
        showCustomerAndKhataBalance: true,
        showItemSku: true,
        showImeiSerials: receiptTemplateId === 'ELECTRONICS_PRO_80MM',
        showCashierAndSalesperson: true,
        enableDigitalInvoiceQr: true,
        customFooterPolicy: `Thank you for shopping at ${businessName}!`,
      },
    });

    await prisma.businessMembership.upsert({
      where: { userId_businessId: { userId: owner.id, businessId: biz.id } },
      update: { roleId: roles.OWNER.id, isActive: true },
      create: { userId: owner.id, businessId: biz.id, roleId: roles.OWNER.id, isActive: true },
    });

    const existingOwnerSu = await prisma.storeUser.findFirst({
      where: { userId: owner.id, companyId: comp.id },
    });
    if (!existingOwnerSu) {
      await prisma.storeUser.create({
        data: {
          userId: owner.id,
          companyId: comp.id,
          storeId: store.id,
          role: 'COMPANY_OWNER',
          storeStaffCode: ownerStaffId,
          pinCode: hashPin('1111'),
          isActive: true,
        },
      });
    } else if (!existingOwnerSu.storeStaffCode) {
      await prisma.storeUser.update({
        where: { id: existingOwnerSu.id },
        data: { storeStaffCode: ownerStaffId, pinCode: existingOwnerSu.pinCode || hashPin('1111') },
      });
    }

    if (managerAccount) {
      const mgr = await upsertUser({
        email: managerAccount.email,
        name: managerAccount.name,
        password: 'Demo@123',
        isSuperAdmin: false,
      });
      await prisma.user.update({ where: { id: mgr.id }, data: { emailVerified: true } });
      await prisma.businessMembership.upsert({
        where: { userId_businessId: { userId: mgr.id, businessId: biz.id } },
        update: { roleId: roles.STORE_MANAGER.id, isActive: true },
        create: { userId: mgr.id, businessId: biz.id, roleId: roles.STORE_MANAGER.id, isActive: true },
      });
      const existingMgrSu = await prisma.storeUser.findFirst({
        where: { userId: mgr.id, companyId: comp.id },
      });
      if (!existingMgrSu) {
        await prisma.storeUser.create({
          data: {
            userId: mgr.id,
            companyId: comp.id,
            storeId: store.id,
            role: 'STORE_MANAGER',
            storeStaffCode: managerAccount.staffId,
            pinCode: hashPin('2222'),
            isActive: true,
          },
        });
      }
    }

    await ensureTaxSlabs(biz.id, comp.id, store.id);

    const flatItems = [];
    for (const d of departmentsDef) {
      const dept = await ensureDepartment(biz.id, comp.id, d.name, d.code);
      for (const c of d.collections) {
        const col = await ensureCollection(comp.id, dept.id, c.name, c.code);
        for (const item of c.items) {
          let subId = null;
          if (item.subcategory) {
            const sub = await ensureSubcategory(comp.id, dept.id, col.id, item.subcategory);
            subId = sub.id;
          }
          flatItems.push({
            ...item,
            departmentId: dept.id,
            collectionId: col.id,
            subcategoryId: subId,
          });
        }
      }
    }
    await ensureSampleProducts(biz.id, comp.id, store.id, flatItems);

    if (supplierDef) {
      const existingSup = await prisma.supplier.findFirst({
        where: { businessId: biz.id, name: supplierDef.name },
      });
      if (!existingSup) {
        await prisma.supplier.create({
          data: {
            businessId: biz.id,
            companyId: comp.id,
            name: supplierDef.name,
            companyName: supplierDef.companyName || supplierDef.name,
            contactPerson: supplierDef.contactPerson || 'Sales Desk',
            phone: supplierDef.phone,
            address: supplierDef.address,
            paymentTermsDays: supplierDef.paymentTermsDays ?? 15,
            payableBalance: supplierDef.openingBalance ?? 0,
            outstandingBalance: supplierDef.openingBalance ?? 0,
            isActive: true,
          },
        });
      }
    }

    if (customerDef) {
      const existingCust = await prisma.customer.findFirst({
        where: { businessId: biz.id, phone: customerDef.phone },
      });
      if (!existingCust) {
        await prisma.customer.create({
          data: {
            businessId: biz.id,
            companyId: comp.id,
            storeId: store.id,
            name: customerDef.name,
            phone: customerDef.phone,
            whatsappNumber: customerDef.phone,
            customerType: customerDef.customerType || 'KHATA',
            creditLimit: customerDef.creditLimit ?? 15000,
            outstandingBalance: customerDef.balance ?? 0,
            currentBalance: customerDef.balance ?? 0,
            loyaltyPointsBalance: customerDef.loyaltyPoints ?? 0,
            lifetimePointsEarned: customerDef.loyaltyPoints ?? 0,
            isActive: true,
          },
        });
      }
    }

    if (couponDef) {
      const existingCpn = await prisma.promoCoupon.findUnique({
        where: { companyId_code: { companyId: comp.id, code: couponDef.code } },
      });
      if (!existingCpn) {
        await prisma.promoCoupon.create({
          data: {
            companyId: comp.id,
            code: couponDef.code,
            title: couponDef.title,
            discountType: couponDef.discountType,
            discountValue: couponDef.discountValue,
            minCartSubtotalPkr: couponDef.minCartSubtotalPkr ?? 0,
            maxDiscountCapPkr: couponDef.maxDiscountCapPkr ?? null,
            totalUsageLimit: 500,
            perCustomerLimit: 5,
            isActive: true,
          },
        });
      }
    }

    // Ensure an active RegisterShift exists so demo stores can check out right away
    const openShift = await prisma.registerShift.findFirst({
      where: { businessId: biz.id, storeId: store.id, status: 'OPEN' },
    });
    if (!openShift) {
      await prisma.registerShift.create({
        data: {
          businessId: biz.id,
          companyId: comp.id,
          storeId: store.id,
          registerNumber,
          openedByUserId: owner.id,
          openingFloat: 5000,
          expectedCash: 5000,
          status: 'OPEN',
          notes: 'Seeded demo shift ready for checkout testing',
        },
      });
    }
  }

  // Demo A — Simple Shop (SIMPLE_SHOP / Express Register)
  await seedFreeDemoStore({
    slug: 'al-madina-karyana-store',
    businessName: 'Al-Madina General & Karyana Store',
    planTier: 'SIMPLE_SHOP',
    maxStores: 1,
    maxUsersPerStore: 2,
    ownerEmail: 'karyana@dharix.com',
    ownerName: 'Haji Muhammad Ramzan',
    ownerStaffId: 'KRY-001',
    city: 'Lahore',
    address: 'Shop #14, Main Bazaar, Ichhra, Lahore',
    phone: '+92-300-4411220',
    registerNumber: 'Register #1',
    tagline: 'Daily Grocery & Karyana Essentials',
    themePreset: 'EMERALD_MART',
    primaryColor: '#065F46',
    accentColor: '#10B981',
    receiptTemplateId: 'DHARIX_DEFAULT_80MM',
    departmentsDef: [
      {
        name: 'Karyana & Staples',
        code: 'KRY',
        collections: [
          {
            name: 'Daily Essentials',
            code: 'ESS',
            items: [
              { sku: 'KRY-SUG-1KG', barcode: '8961001000018', name: 'White Sugar 1kg Pack', costPrice: 135, salePrice: 155, stock: 80, stockAlertLevel: 15, unit: 'kg' },
              { sku: 'KRY-OIL-1L', barcode: '8961001000025', name: 'Dalda Cooking Oil 1L Pouch', costPrice: 480, salePrice: 530, stock: 60, stockAlertLevel: 12, unit: 'pack' },
              { sku: 'KRY-TEA-900', barcode: '8961001000032', name: 'Tapal Danedar Tea 900g', costPrice: 1380, salePrice: 1550, stock: 40, stockAlertLevel: 8, unit: 'pack' },
              { sku: 'KRY-ATT-10K', barcode: '8961001000049', name: 'Chakki Flour (Atta) 10kg Bag', costPrice: 1250, salePrice: 1420, stock: 35, stockAlertLevel: 10, unit: 'bag' },
              { sku: 'KRY-GHE-1KG', barcode: '8961001000070', name: 'Dalda Banaspati Ghee 1kg', costPrice: 495, salePrice: 550, stock: 45, stockAlertLevel: 10, unit: 'pack' },
            ],
          },
        ],
      },
      {
        name: 'Household & Drinks',
        code: 'HHD',
        collections: [
          {
            name: 'Everyday Needs',
            code: 'EVR',
            items: [
              { sku: 'KRY-SOP-LUX', barcode: '8961001000056', name: 'Lux Bath Soap 125g', costPrice: 115, salePrice: 140, stock: 90, stockAlertLevel: 15, unit: 'pcs' },
              { sku: 'KRY-COK-15L', barcode: '8961001000063', name: 'Coca-Cola 1.5L Bottle', costPrice: 195, salePrice: 230, stock: 75, stockAlertLevel: 15, unit: 'bottle' },
              { sku: 'KRY-MLK-1L', barcode: '8961001000087', name: 'Olpers Full Cream Milk 1L', costPrice: 275, salePrice: 310, stock: 65, stockAlertLevel: 12, unit: 'pack' },
            ],
          },
        ],
      },
    ],
    supplierDef: {
      name: 'Lahore Wholesale Mandi',
      contactPerson: 'Mian Yousaf',
      phone: '0300-8451234',
      address: 'Akbari Mandi, Lahore',
      paymentTermsDays: 7,
      openingBalance: 18500,
    },
    customerDef: {
      name: 'Haji Akram (Regular Khata)',
      phone: '03004411223',
      customerType: 'KHATA',
      creditLimit: 15000,
      balance: 1250,
    },
  });

  // Demo B — Mobile & Electronics Store (PRO tier)
  await seedFreeDemoStore({
    slug: 'techzone-mobile-gallery',
    businessName: 'TechZone Mobile Gallery',
    planTier: 'PRO',
    maxStores: 3,
    maxUsersPerStore: 5,
    ownerEmail: 'techzone@dharix.com',
    ownerName: 'Faisal Mehmood',
    ownerStaffId: 'TZN-001',
    managerAccount: {
      email: 'techzone.mgr@dharix.com',
      name: 'Waqas Siddiqui',
      staffId: 'TZN-MGR',
    },
    city: 'Islamabad',
    address: 'Shop #22, Ground Floor, Singapore Plaza, Saddar / Blue Area, Islamabad',
    phone: '+92-321-5566770',
    registerNumber: 'Counter #1',
    tagline: 'PTA-Approved Smartphones, IMEI Warranty & Accessories',
    themePreset: 'ROYAL_GOLD',
    primaryColor: '#1E1B18',
    accentColor: '#D97706',
    receiptTemplateId: 'ELECTRONICS_PRO_80MM',
    departmentsDef: [
      {
        name: 'Smartphones',
        code: 'MOB',
        collections: [
          {
            name: 'Apple iPhone',
            code: 'APL',
            items: [
              {
                sku: 'TZN-IP16PM-256',
                barcode: '8962001000017',
                name: 'iPhone 16 Pro Max 256GB (PTA Approved)',
                description: 'Desert Titanium · 12 Months Official Warranty · Trade-In Eligible',
                costPrice: 410000,
                salePrice: 445000,
                stock: 3,
                stockAlertLevel: 2,
                taxRate: 18,
                requiresSerial: true,
                serialLabel: 'IMEI',
                warrantyMonths: 12,
                warrantyNote: '12 Months Official Apple + PTA Approved',
                serials: ['356712890145001', '356712890145002', '356712890145003'],
                subcategory: 'Pro Max',
              },
            ],
          },
          {
            name: 'Samsung & Android',
            code: 'AND',
            items: [
              {
                sku: 'TZN-S25U-256',
                barcode: '8962001000024',
                name: 'Samsung Galaxy S25 Ultra 256GB',
                description: 'Titanium Black · 12 Months Official Samsung Pakistan Warranty',
                costPrice: 345000,
                salePrice: 379999,
                stock: 3,
                stockAlertLevel: 2,
                taxRate: 18,
                requiresSerial: true,
                serialLabel: 'IMEI',
                warrantyMonths: 12,
                warrantyNote: '12 Months Official Samsung Warranty',
                serials: ['358901234567101', '358901234567102', '358901234567103'],
                subcategory: 'Flagship',
              },
              {
                sku: 'TZN-X14TP-512',
                barcode: '8962001000031',
                name: 'Xiaomi 14T Pro 512GB (12GB RAM)',
                description: 'Leica Optics · 120W HyperCharge · 12 Months Warranty',
                costPrice: 168000,
                salePrice: 189999,
                stock: 2,
                stockAlertLevel: 2,
                taxRate: 18,
                requiresSerial: true,
                serialLabel: 'IMEI',
                warrantyMonths: 12,
                warrantyNote: '12 Months SmartLink Warranty',
                serials: ['867412098765201', '867412098765202'],
                subcategory: 'Mid-Flagship',
              },
            ],
          },
        ],
      },
      {
        name: 'Audio & Accessories',
        code: 'ACC',
        collections: [
          {
            name: 'Earbuds & Chargers',
            code: 'CHG',
            items: [
              {
                sku: 'TZN-APD-P2',
                barcode: '8962001000055',
                name: 'AirPods Pro 2nd Gen (USB-C)',
                description: 'Active Noise Cancellation · 12 Months Warranty',
                costPrice: 58000,
                salePrice: 66500,
                stock: 2,
                stockAlertLevel: 2,
                taxRate: 18,
                requiresSerial: true,
                serialLabel: 'Serial No',
                warrantyMonths: 12,
                warrantyNote: '12 Months Apple Warranty',
                serials: ['H9X2T4K8Q101', 'H9X2T4K8Q102'],
                subcategory: 'Earbuds',
              },
              {
                sku: 'TZN-CHG-20W',
                barcode: '8962001000048',
                name: 'Apple 20W USB-C Power Adapter',
                costPrice: 3800,
                salePrice: 5500,
                stock: 40,
                stockAlertLevel: 10,
                taxRate: 18,
                subcategory: 'Chargers',
              },
            ],
          },
          {
            name: 'Cases & Protectors',
            code: 'CAS',
            items: [
              {
                sku: 'TZN-CAS-MAG',
                barcode: '8962001000062',
                name: 'MagSafe Silicone Case (Assorted)',
                costPrice: 950,
                salePrice: 1850,
                stock: 60,
                stockAlertLevel: 12,
                taxRate: 0,
                subcategory: 'Cases',
              },
              {
                sku: 'TZN-GLS-9D',
                barcode: '8962001000079',
                name: '9D Full-Glue Tempered Glass Protector',
                costPrice: 220,
                salePrice: 650,
                stock: 120,
                stockAlertLevel: 20,
                taxRate: 0,
                subcategory: 'Screen Protectors',
              },
            ],
          },
        ],
      },
    ],
    supplierDef: {
      name: 'Airlink & TechDistro Pakistan',
      contactPerson: 'Salman Qureshi',
      phone: '0321-9001122',
      address: 'Hall Road & Blue Area Distribution Hub',
      paymentTermsDays: 14,
      openingBalance: 145000,
    },
    customerDef: {
      name: 'Kashif Raza (VIP Customer)',
      phone: '03215566778',
      customerType: 'KHATA',
      creditLimit: 100000,
      balance: 8500,
      loyaltyPoints: 320,
    },
    couponDef: {
      code: 'TECH500',
      title: 'Rs. 500 Off Accessories & Smartphones',
      discountType: 'FIXED_AMOUNT',
      discountValue: 500,
      minCartSubtotalPkr: 3000,
    },
  });

  // Demo C — Super Mart / Mini-Department (BASIC tier)
  await seedFreeDemoStore({
    slug: 'metro-fresh-mini-mart',
    businessName: 'Metro Fresh Mini Mart',
    planTier: 'BASIC',
    maxStores: 1,
    maxUsersPerStore: 2,
    ownerEmail: 'metrofresh@dharix.com',
    ownerName: 'Imran Shahzad',
    ownerStaffId: 'MFM-001',
    city: 'Karachi',
    address: 'Plot 18-C, Khayaban-e-Shahbaz, DHA Phase 6, Karachi',
    phone: '+92-333-9988770',
    registerNumber: 'Lane #1',
    tagline: 'Fresh Grocery, Bakery, Beverages & Personal Care',
    themePreset: 'CLASSIC_NAVY',
    primaryColor: '#0B1E3B',
    accentColor: '#1D4ED8',
    receiptTemplateId: 'DHARIX_DEFAULT_80MM',
    departmentsDef: [
      {
        name: 'Grocery',
        code: 'GRC',
        collections: [
          {
            name: 'Rice & Spices',
            code: 'RCS',
            items: [
              { sku: 'MFM-RIC-5KG', barcode: '8963001000016', name: 'Guard Super Basmati Rice 5kg', costPrice: 1680, salePrice: 1920, stock: 30, stockAlertLevel: 8, taxRate: 0 },
              { sku: 'MFM-MAS-BIR', barcode: '8963001000023', name: 'National Sindhi Biryani Masala 50g', costPrice: 105, salePrice: 130, stock: 6, stockAlertLevel: 10, taxRate: 18 },
            ],
          },
        ],
      },
      {
        name: 'Bakery',
        code: 'BKR',
        collections: [
          {
            name: 'Fresh Breads & Pastries',
            code: 'BRD',
            items: [
              { sku: 'MFM-BRD-DWN', barcode: '8963001000030', name: 'Dawn Milky Large Bread', costPrice: 195, salePrice: 230, stock: 24, stockAlertLevel: 8, taxRate: 0 },
              { sku: 'MFM-CRS-4PK', barcode: '8963001000047', name: 'Fresh Butter Croissants (4-Pack)', costPrice: 340, salePrice: 450, stock: 15, stockAlertLevel: 5, taxRate: 5 },
            ],
          },
        ],
      },
      {
        name: 'Beverages',
        code: 'BEV',
        collections: [
          {
            name: 'Juices & Soft Drinks',
            code: 'JSD',
            items: [
              { sku: 'MFM-JUC-MNG', barcode: '8963001000054', name: 'Nestle Fruita Vitals Mango 1L', costPrice: 245, salePrice: 290, stock: 42, stockAlertLevel: 12, taxRate: 18 },
              { sku: 'MFM-PEP-225', barcode: '8963001000061', name: 'Pepsi 2.25L Family Bottle', costPrice: 230, salePrice: 270, stock: 50, stockAlertLevel: 12, taxRate: 18 },
            ],
          },
        ],
      },
      {
        name: 'Personal Care',
        code: 'PRC',
        collections: [
          {
            name: 'Hair & Oral Care',
            code: 'HOC',
            items: [
              { sku: 'MFM-SHP-HNS', barcode: '8963001000078', name: 'Head & Shoulders Shampoo 360ml', costPrice: 780, salePrice: 950, stock: 4, stockAlertLevel: 8, taxRate: 18 },
              { sku: 'MFM-TPS-CLG', barcode: '8963001000085', name: 'Colgate MaxFresh Toothpaste 100g', costPrice: 240, salePrice: 310, stock: 35, stockAlertLevel: 10, taxRate: 18 },
            ],
          },
        ],
      },
    ],
    supplierDef: {
      name: 'National FMCG Distributors',
      contactPerson: 'Kamran Sheikh',
      phone: '0333-2211445',
      address: 'SITE Industrial Area, Karachi',
      paymentTermsDays: 15,
      openingBalance: 42000,
    },
    customerDef: {
      name: 'Sadia Imran (Member)',
      phone: '03339988776',
      customerType: 'REGULAR',
      creditLimit: 20000,
      balance: 0,
      loyaltyPoints: 180,
    },
  });

  console.log('Seed completed successfully!');
  console.log('  Master Super Admin : talhakhaliddhariwal@gmail.com (password from SUPER_ADMIN_INITIAL_PASSWORD env or dev default)');
  console.log('  Dharix Manager     : talhadhariwal4@gmail.com  / DharixMgr@123 (Email 2FA Mandatory)');
  console.log('  Owner              : talhadhariwal04@gmail.com / Owner@123     (OWN-001, PIN: 1111)');
  console.log('  Manager            : 2022ag7770@gmail.com      / Manager@123   (MGR-001, PIN: 2222)');
  console.log('  Salesperson        : sales@dharix.com      / Sales@123   (SLS-001)');
  console.log('  Trial Owner        : trial@dharix.com      / Trial@123   (3-Day Trial)');
  console.log('  Demo A Simple Shop : karyana@dharix.com    / Demo@123    (KRY-001, Al-Madina General & Karyana Store)');
  console.log('  Demo B Mobile Shop : techzone@dharix.com   / Demo@123    (TZN-001, TechZone Mobile Gallery)');
  console.log('  Demo C Super Mart  : metrofresh@dharix.com / Demo@123    (MFM-001, Metro Fresh Mini Mart)');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
