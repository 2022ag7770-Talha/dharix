const { PrismaClient } = require('./');
const argon2 = require('../../node_modules/.pnpm/argon2@0.31.2/node_modules/argon2');

const prisma = new PrismaClient();

async function main() {
  const business = await prisma.business.findFirst();
  if (!business) {
    console.error('No business found');
    return;
  }

  // Find or create Owner role
  let ownerRole = await prisma.role.findFirst({
    where: { businessId: business.id, name: 'Owner' },
  });

  if (!ownerRole) {
    ownerRole = await prisma.role.create({
      data: {
        businessId: business.id,
        name: 'Owner',
        description: 'Store Owner with full administrative permissions',
        isSystem: true,
        permissions: {
          dashboard: true,
          pos: true,
          products: true,
          customers: true,
          inventory: true,
          expenses: true,
          reports: true,
          settings: true,
          users: true,
          subscription: true,
        },
      },
    });
  }

  // Hash password using Argon2 with the secret from .env
  const secret = Buffer.from(process.env.ARGON2_SECRET || 'dharix-local-dev-argon2-secret-key-32chars');
  const passwordHash = await argon2.hash('admin', { secret });

  // Create or update demo admin user: admin@dharix.pk
  let adminUser = await prisma.user.findFirst({
    where: { email: 'admin@dharix.pk' },
  });

  if (!adminUser) {
    adminUser = await prisma.user.create({
      data: {
        email: 'admin@dharix.pk',
        name: 'Demo Admin (Store Owner)',
        passwordHash,
        isActive: true,
      },
    });
  } else {
    adminUser = await prisma.user.update({
      where: { id: adminUser.id },
      data: {
        passwordHash,
        isActive: true,
      },
    });
  }

  // Also handle plain 'admin' username in case
  let plainAdmin = await prisma.user.findFirst({
    where: { email: 'admin' },
  });
  if (!plainAdmin) {
    plainAdmin = await prisma.user.create({
      data: {
        email: 'admin',
        name: 'Store Admin',
        passwordHash,
        isActive: true,
      },
    });
  } else {
    await prisma.user.update({
      where: { id: plainAdmin.id },
      data: { passwordHash, isActive: true },
    });
  }

  // Ensure membership for admin@dharix.pk
  const existingMembership = await prisma.businessMembership.findFirst({
    where: { businessId: business.id, userId: adminUser.id },
  });

  if (!existingMembership) {
    await prisma.businessMembership.create({
      data: {
        businessId: business.id,
        userId: adminUser.id,
        roleId: ownerRole.id,
        isActive: true,
      },
    });
  }

  // Ensure membership for plain 'admin'
  const existingPlainMembership = await prisma.businessMembership.findFirst({
    where: { businessId: business.id, userId: plainAdmin.id },
  });

  if (!existingPlainMembership) {
    await prisma.businessMembership.create({
      data: {
        businessId: business.id,
        userId: plainAdmin.id,
        roleId: ownerRole.id,
        isActive: true,
      },
    });
  }

  console.log('Demo account successfully created/updated:');
  console.log('Username / Email: admin OR admin@dharix.pk');
  console.log('Password: admin');
  console.log('Assigned to business:', business.name);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
