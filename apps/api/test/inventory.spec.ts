import { describe, expect, it, vi } from 'vitest';
import { InventoryService } from '../src/modules/inventory/inventory.module';

function createPrismaMock() {
  return { inventoryItem: { findUnique: vi.fn() }, $transaction: vi.fn() } as never;
}

describe('InventoryService movement boundaries', () => {
  it('increases stock and records the movement in one transaction', async () => {
    const prisma = createPrismaMock() as { inventoryItem: { findUnique: ReturnType<typeof vi.fn> }; $transaction: ReturnType<typeof vi.fn> };
    const transaction = { inventoryItem: { update: vi.fn().mockResolvedValue({ id: 'inventory-a', onHand: 15, available: 15 }) }, inventoryMovement: { create: vi.fn() }, product: { update: vi.fn() } };
    prisma.inventoryItem.findUnique.mockResolvedValue({ id: 'inventory-a', businessId: 'business-a', onHand: 10, product: { id: 'product-a' } });
    prisma.$transaction.mockImplementation((callback: (client: typeof transaction) => unknown) => callback(transaction));
    await new InventoryService(prisma as never).createMovement('business-a', { productId: 'product-a', type: 'INCREASE', quantity: 5 });
    expect(transaction.inventoryItem.update).toHaveBeenCalledWith({ where: { id: 'inventory-a' }, data: { onHand: 15, available: 15 } });
    expect(transaction.inventoryMovement.create).toHaveBeenCalled();
    expect(transaction.product.update).toHaveBeenCalledWith({ where: { id: 'product-a' }, data: { stockQuantity: 15 } });
  });

  it('rejects a decrease that would make stock negative inside the transaction without writing updates', async () => {
    const prisma = createPrismaMock() as { inventoryItem: { findUnique: ReturnType<typeof vi.fn> }; $transaction: ReturnType<typeof vi.fn> };
    const transaction = {
      inventoryItem: {
        findUnique: vi.fn().mockResolvedValue({ id: 'inventory-a', businessId: 'business-a', onHand: 2, product: { id: 'product-a' } }),
        update: vi.fn(),
      },
      inventoryMovement: { create: vi.fn() },
      product: { update: vi.fn() },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof transaction) => unknown) => callback(transaction));
    await expect(new InventoryService(prisma as never).createMovement('business-a', { productId: 'product-a', type: 'DECREASE', quantity: 3 })).rejects.toThrow('Insufficient stock');
    expect(transaction.inventoryItem.update).not.toHaveBeenCalled();
    expect(transaction.inventoryMovement.create).not.toHaveBeenCalled();
  });

  it('rejects a product from another tenant through the composite inventory lookup inside the transaction', async () => {
    const prisma = createPrismaMock() as { inventoryItem: { findUnique: ReturnType<typeof vi.fn> }; $transaction: ReturnType<typeof vi.fn> };
    const transaction = {
      inventoryItem: {
        findUnique: vi.fn().mockResolvedValue(null),
        update: vi.fn(),
      },
      inventoryMovement: { create: vi.fn() },
      product: { update: vi.fn() },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof transaction) => unknown) => callback(transaction));
    await expect(new InventoryService(prisma as never).createMovement('business-a', { productId: 'product-b', type: 'INCREASE', quantity: 1 })).rejects.toThrow('Inventory record not found');
    expect(transaction.inventoryItem.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { businessId_productId: { businessId: 'business-a', productId: 'product-b' } } }));
    expect(transaction.inventoryItem.update).not.toHaveBeenCalled();
  });

  it('propagates transaction failure without returning a partial update', async () => {
    const prisma = createPrismaMock() as { inventoryItem: { findUnique: ReturnType<typeof vi.fn> }; $transaction: ReturnType<typeof vi.fn> };
    prisma.inventoryItem.findUnique.mockResolvedValue({ id: 'inventory-a', businessId: 'business-a', onHand: 2, product: { id: 'product-a' } });
    prisma.$transaction.mockRejectedValue(new Error('write failed'));
    await expect(new InventoryService(prisma as never).createMovement('business-a', { productId: 'product-a', type: 'INCREASE', quantity: 1 })).rejects.toThrow('write failed');
  });
});
