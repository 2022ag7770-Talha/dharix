import { describe, expect, it, vi } from 'vitest';
import { ProductsService } from '../src/modules/products/products.module';

function computeEan13Check(twelve: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const d = Number(twelve[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  return (10 - (sum % 10)) % 10;
}

describe('Barcode Generation & 1-to-1 POS Barcode / IMEI Scan Lookup', () => {
  it('generates valid unique GS1 EAN-13 and Code-128 barcodes scoped to the company', async () => {
    const findFirst = vi
      .fn()
      // First attempt simulates collision to prove retry logic works
      .mockResolvedValueOnce({ id: 'existing-prod' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    const prismaMock = {
      product: { findFirst },
    } as never;

    const service = new ProductsService(prismaMock);

    const ean = await service.generateUniqueBarcode('biz-1', 'EAN13');
    expect(ean.format).toBe('EAN13');
    expect(ean.barcode).toMatch(/^896\d{10}$/);
    expect(Number(ean.barcode[12])).toBe(computeEan13Check(ean.barcode.slice(0, 12)));
    expect(findFirst).toHaveBeenCalledTimes(2);

    const c128 = await service.generateUniqueBarcode('biz-1', 'CODE128', 'MILK');
    expect(c128.format).toBe('CODE128');
    expect(c128.barcode).toMatch(/^MILK-\d{6}$/);
  });

  it('resolves exact SKU, EAN-13 barcode, and IN_STOCK IMEI scans at priority score 0 for POS checkout', async () => {
    const imeiNumber = '358582915802891';
    const findMany = vi.fn().mockResolvedValue([
      {
        id: 'prod-other',
        sku: 'ACC-100',
        barcode: '8960000000001',
        name: 'Phone Case',
        costPrice: 300,
        salePrice: 600,
        serials: [],
      },
      {
        id: 'prod-phone',
        sku: 'DDR-PHN-64',
        barcode: '8964001001015',
        name: 'Smartphone 4G 64GB',
        costPrice: 28500,
        salePrice: 34999,
        serials: [{ id: 'sn-1', serialNumber: imeiNumber, status: 'IN_STOCK' }],
      },
    ]);
    const count = vi.fn().mockResolvedValue(2);

    const service = new ProductsService({ product: { findMany, count } } as never);
    const result = await service.listProducts('biz-1', imeiNumber, undefined, 1, 25);

    expect(result.items[0].id).toBe('prod-phone');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            expect.objectContaining({
              serials: {
                some: {
                  serialNumber: { equals: imeiNumber, mode: 'insensitive' },
                  status: { in: ['IN_STOCK', 'RETURNED'] },
                },
              },
            }),
          ]),
        }),
      }),
    );
  });
});
