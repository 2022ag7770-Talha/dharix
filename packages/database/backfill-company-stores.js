/**
 * Safe, idempotent backfill script for Company -> Store -> StoreUser hierarchy.
 * Ensures every existing Business (including Demo Admin's "Super Mart") has an active
 * Company, primary Store, StoreUser memberships, and scoped Product/Inventory/Sale/Customer/Expense rows.
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

function mapLegacyRoleToStoreRole(roleName) {
  const normalized = String(roleName || '').toLowerCase();
  if (normalized === 'owner' || normalized === 'admin') return 'COMPANY_OWNER';
  if (normalized.includes('manager')) return 'STORE_MANAGER';
  return 'SALESPERSON';
}

async function main() {
  const businesses = await prisma.business.findMany({
    include: {
      memberships: {
        where: { isActive: true },
        include: { role: true, user: true },
        orderBy: { createdAt: 'asc' },
      },
      company: {
        include: { stores: true },
      },
    },
  });

  console.log(`Found ${businesses.length} business(es) to backfill...`);

  for (const biz of businesses) {
    const ownerMembership =
      biz.memberships.find((m) => ['owner', 'admin'].includes(m.role.name.toLowerCase())) ||
      biz.memberships[0];

    if (!ownerMembership) {
      console.log(`Skipping business "${biz.name}" (no active memberships).`);
      continue;
    }

    const isDemoBusiness =
      biz.slug === 'super-mart' ||
      biz.name.toLowerCase().includes('super mart') ||
      ownerMembership.user.email === 'admin' ||
      ownerMembership.user.email === 'admin@dharix.pk';

    let company = biz.company;
    if (!company) {
      const trialEndsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      company = await prisma.company.create({
        data: {
          businessId: biz.id,
          name: biz.name,
          ownerUserId: ownerMembership.userId,
          planTier: isDemoBusiness ? 'PRO' : 'BASIC',
          subscriptionStatus: 'ACTIVE',
          trialEndsAt,
          maxStores: isDemoBusiness ? 3 : 1,
          maxUsersPerStore: isDemoBusiness ? 5 : 2,
        },
        include: { stores: true },
      });
      console.log(`Created Company "${company.name}" (${company.planTier} / ${company.subscriptionStatus})`);
    } else if (isDemoBusiness && company.subscriptionStatus !== 'ACTIVE') {
      company = await prisma.company.update({
        where: { id: company.id },
        data: {
          planTier: 'PRO',
          subscriptionStatus: 'ACTIVE',
          maxStores: 3,
          maxUsersPerStore: 5,
        },
        include: { stores: true },
      });
    }

    // Ensure primary store exists
    let primaryStore = company.stores[0];
    if (!primaryStore) {
      primaryStore = await prisma.store.create({
        data: {
          companyId: company.id,
          name: biz.name,
          city: 'Lahore',
          address: biz.address || 'Main Commercial Market, Gulberg, Lahore',
          phone: biz.phone || '042-31234567',
          registerNumber: 'Register #1',
          isActive: true,
        },
      });
      console.log(`Created primary Store "${primaryStore.name}" (${primaryStore.city})`);
    }

    // For Demo Super Mart (PRO plan), also seed a 2nd branch so branch switching can be verified immediately
    if (isDemoBusiness) {
      const existingStores = await prisma.store.findMany({ where: { companyId: company.id, isActive: true } });
      if (existingStores.length < 2) {
        const secondBranch = await prisma.store.create({
          data: {
            companyId: company.id,
            name: `${biz.name} — F-10 Branch`,
            city: 'Islamabad',
            address: 'F-10 Markaz, Islamabad',
            phone: '051-2123456',
            registerNumber: 'Register #2',
            isActive: true,
          },
        });
        console.log(`Created secondary demo Store "${secondBranch.name}" (${secondBranch.city})`);
      }
    }

    // Backfill StoreUser rows for every BusinessMembership
    for (const m of biz.memberships) {
      const storeRole = mapLegacyRoleToStoreRole(m.role.name);
      await prisma.storeUser.upsert({
        where: {
          userId_companyId: {
            userId: m.userId,
            companyId: company.id,
          },
        },
        create: {
          userId: m.userId,
          companyId: company.id,
          storeId: storeRole === 'COMPANY_OWNER' ? null : primaryStore.id,
          role: storeRole,
          isActive: m.isActive,
        },
        update: {
          isActive: m.isActive,
        },
      });
    }

    // Backfill companyId and storeId on existing Products, Inventory, Sales, Customers, Expenses
    await prisma.product.updateMany({
      where: { businessId: biz.id, OR: [{ companyId: null }, { storeId: null }] },
      data: { companyId: company.id, storeId: primaryStore.id },
    });

    await prisma.inventoryItem.updateMany({
      where: { businessId: biz.id, OR: [{ companyId: null }, { storeId: null }] },
      data: { companyId: company.id, storeId: primaryStore.id },
    });

    await prisma.customer.updateMany({
      where: { businessId: biz.id, OR: [{ companyId: null }, { storeId: null }] },
      data: { companyId: company.id, storeId: primaryStore.id },
    });

    await prisma.sale.updateMany({
      where: { businessId: biz.id, OR: [{ companyId: null }, { storeId: null }] },
      data: { companyId: company.id, storeId: primaryStore.id },
    });

    await prisma.expense.updateMany({
      where: { businessId: biz.id, OR: [{ companyId: null }, { storeId: null }] },
      data: { companyId: company.id, storeId: primaryStore.id },
    });

    // Ensure at least one default TaxRule exists for the primary store
    const existingRule = await prisma.taxRule.findFirst({
      where: { businessId: biz.id, companyId: company.id },
    });
    if (!existingRule) {
      await prisma.taxRule.create({
        data: {
          businessId: biz.id,
          companyId: company.id,
          storeId: primaryStore.id,
          name: 'Standard Pakistan GST',
          rate: biz.defaultTaxRate ?? 18,
          pctCode: '00000000',
          isDefault: true,
          isActive: true,
        },
      });
    }
  }

  console.log('Backfill complete!');
}

main()
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
