const { PrismaClient } = require('./');
const prisma = new PrismaClient();

async function main() {
  const business = await prisma.business.findFirst();
  if (!business) {
    console.error('No business found');
    return;
  }

  let cat = await prisma.category.findFirst({ where: { businessId: business.id } });
  if (!cat) {
    cat = await prisma.category.create({
      data: {
        businessId: business.id,
        name: 'General Store & Electronics',
        slug: 'general-electronics',
        description: 'Retail items and electronics',
      },
    });
  }

  const productsData = [
    {
      sku: 'SF16422607X00462A0',
      barcode: 'SF16422607X00462A0',
      name: 'Wireless Bluetooth Headset (SF-164)',
      costPrice: 1200,
      salePrice: 1650,
      stockQuantity: 45,
      unit: 'pcs',
    },
    {
      sku: '358582915802891',
      barcode: '358582915802891',
      name: 'Smartphone 4G 64GB (IMEI-2891)',
      costPrice: 22000,
      salePrice: 26500,
      stockQuantity: 18,
      unit: 'pcs',
    },
    {
      sku: 'OIL-DALDA-1L',
      barcode: '8964000123456',
      name: 'Dalda Cooking Oil 1 Litre',
      costPrice: 520,
      salePrice: 580,
      stockQuantity: 120,
      unit: 'pouch',
    },
    {
      sku: 'TEA-TAPAL-450G',
      barcode: '8964000654321',
      name: 'Tapal Danedar Tea 450g',
      costPrice: 620,
      salePrice: 690,
      stockQuantity: 80,
      unit: 'pack',
    },
    {
      sku: 'MILK-OLPERS-1L',
      barcode: '8964000987654',
      name: 'Olpers Milk 1 Litre Eco-pack',
      costPrice: 280,
      salePrice: 310,
      stockQuantity: 150,
      unit: 'pack',
    },
  ];

  for (const p of productsData) {
    const existing = await prisma.product.findUnique({
      where: { businessId_sku: { businessId: business.id, sku: p.sku } },
    });
    if (!existing) {
      const created = await prisma.product.create({
        data: {
          businessId: business.id,
          categoryId: cat.id,
          sku: p.sku,
          barcode: p.barcode,
          name: p.name,
          costPrice: p.costPrice,
          salePrice: p.salePrice,
          stockQuantity: p.stockQuantity,
          unit: p.unit,
        },
      });
      await prisma.inventoryItem.create({
        data: {
          businessId: business.id,
          productId: created.id,
          onHand: p.stockQuantity,
          available: p.stockQuantity,
        },
      });
      console.log('Created product:', p.name, 'with SKU:', p.sku);
    } else {
      console.log('Product already exists:', p.name);
    }
  }

  // Also ensure there is a sample customer for khata testing
  const customer = await prisma.customer.findFirst({ where: { businessId: business.id } });
  if (!customer) {
    await prisma.customer.create({
      data: {
        businessId: business.id,
        name: 'Tariq Mehmood (Khata Customer)',
        phone: '03001234567',
        email: 'tariq@gmail.com',
        address: 'Main Market, Shop #12',
        creditLimit: 50000,
        outstandingBalance: 3200,
      },
    });
    console.log('Created sample customer: Tariq Mehmood');
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
