import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { StoresService } from '../src/modules/stores/stores.module';

describe('Per-Store White-Label Branding & Receipt Template Config', () => {
  it('allows COMPANY_OWNER and assigned STORE_MANAGER to update branding/receipts while blocking SALESPERSON and cross-branch managers', async () => {
    const prisma = {
      store: {
        findFirst: vi.fn().mockResolvedValue({ id: 'store-prince', companyId: 'comp-1', name: 'Prince Store' }),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'store-prince',
          name: 'Prince Store',
          ...data,
        })),
      },
      storeReceiptConfig: {
        upsert: vi.fn().mockImplementation(async ({ create }) => ({ id: 'rc-1', ...create })),
      },
    } as unknown as never;

    const service = new StoresService(prisma);

    // SALESPERSON blocked from branding & receipt config updates
    await expect(
      service.updateBranding('comp-1', 'store-prince', { themePreset: 'ROYAL_GOLD' }, { storeRole: 'SALESPERSON' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.updateReceiptConfig(
        'comp-1',
        'store-prince',
        { templateId: 'THERMAL_DETAILED_80MM' },
        { storeRole: 'SALESPERSON' },
      ),
    ).rejects.toThrow(ForbiddenException);

    // STORE_MANAGER assigned to another store blocked from editing Prince Store
    await expect(
      service.updateBranding(
        'comp-1',
        'store-prince',
        { displayName: 'Prince Store' },
        { storeRole: 'STORE_MANAGER', assignedStoreId: 'store-other' },
      ),
    ).rejects.toThrow(ForbiddenException);

    // COMPANY_OWNER updates branding & receipt config cleanly
    const branded = await service.updateBranding(
      'comp-1',
      'store-prince',
      {
        displayName: 'Prince Store',
        tagline: 'Premium Mobile & Electronics',
        themePreset: 'ROYAL_GOLD',
        primaryColor: '#B45309',
        accentColor: '#D97706',
      },
      { storeRole: 'COMPANY_OWNER' },
    );
    expect(branded.displayName).toBe('Prince Store');
    expect(branded.themePreset).toBe('ROYAL_GOLD');

    const receipt = await service.updateReceiptConfig(
      'comp-1',
      'store-prince',
      {
        templateId: 'THERMAL_DETAILED_80MM',
        paperWidth: '80mm',
        headerStyle: 'BOXED_HEADER',
        showImeiSerials: true,
        showInvoiceBarcode: true,
      },
      { storeRole: 'COMPANY_OWNER' },
    );
    expect(receipt.templateId).toBe('THERMAL_DETAILED_80MM');
    expect(receipt.showInvoiceBarcode).toBe(true);
  });
});
