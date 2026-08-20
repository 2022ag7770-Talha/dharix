import { PrismaClient } from '@prisma/client';
import { DEFAULT_SYSTEM_ROLES } from '../src/common/constants/app.constants';

const prisma = new PrismaClient();

async function main() {
  const business = await prisma.business.create({
    data: {
      name: 'Dharix Demo Business',
      slug: 'dharx-demo',
      email: 'demo@dharx.io',
      currency: 'PKR',
      timezone: 'Asia/Karachi',
    },
  });

  for (const roleData of Object.values(DEFAULT_SYSTEM_ROLES)) {
    await prisma.role.create({
      data: {
        name: roleData.name,
        description: roleData.description,
        businessId: business.id,
        isSystem: true,
        permissions: roleData.permissions,
      },
    });
  }

  const ownerRole = await prisma.role.findFirst({
    where: { businessId: business.id, name: 'Owner' },
  });

  if (ownerRole) {
    await prisma.user.create({
      data: {
        email: 'owner@dharx.io',
        name: 'Demo Owner',
        passwordHash: 'change-me-in-production',
        businessId: business.id,
        roleId: ownerRole.id,
      },
    });
  }

  console.log('Seed completed successfully');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => await prisma.$disconnect());
