import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { CustomersService } from '../src/modules/customers/customers.module';

function createPrismaMock() {
  return {
    customer: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    customerLedgerEntry: { findMany: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(),
  } as never;
}

describe('CustomersService ledger boundaries', () => {
  it('updates a tenant customer balance with Decimal arithmetic and creates an entry atomically', async () => {
    const prisma = createPrismaMock() as { customer: { findFirst: ReturnType<typeof vi.fn> }; $transaction: ReturnType<typeof vi.fn> };
    const transaction = { customer: { update: vi.fn() }, customerLedgerEntry: { create: vi.fn().mockResolvedValue({ id: 'entry-1' }) } };
    prisma.customer.findFirst.mockResolvedValue({ id: 'customer-a', businessId: 'business-a', outstandingBalance: new Prisma.Decimal('10.10') });
    prisma.$transaction.mockImplementation((callback: (client: typeof transaction) => unknown) => callback(transaction));
    const result = await new CustomersService(prisma as never).createLedgerEntry('business-a', { customerId: 'customer-a', type: 'payment', amount: 0.1 });
    expect(result).toEqual({ id: 'entry-1' });
    expect(transaction.customer.update).toHaveBeenCalledWith({ where: { id: 'customer-a' }, data: { outstandingBalance: new Prisma.Decimal('10.00') } });
  });

  it('rejects a customer from another tenant inside the atomic transaction', async () => {
    const prisma = createPrismaMock() as { customer: { findFirst: ReturnType<typeof vi.fn> }; $transaction: ReturnType<typeof vi.fn> };
    const transaction = { customer: { findFirst: vi.fn().mockResolvedValue(null), update: vi.fn() }, customerLedgerEntry: { create: vi.fn() } };
    prisma.$transaction.mockImplementation((callback: (client: typeof transaction) => unknown) => callback(transaction));
    await expect(new CustomersService(prisma as never).createLedgerEntry('business-a', { customerId: 'customer-b', type: 'credit', amount: 5 })).rejects.toThrow('Customer not found');
    expect(transaction.customer.update).not.toHaveBeenCalled();
    expect(transaction.customerLedgerEntry.create).not.toHaveBeenCalled();
  });

  it('does not commit a balance update when the ledger transaction fails', async () => {
    const prisma = createPrismaMock() as { customer: { findFirst: ReturnType<typeof vi.fn> }; $transaction: ReturnType<typeof vi.fn> };
    prisma.customer.findFirst.mockResolvedValue({ id: 'customer-a', businessId: 'business-a', outstandingBalance: new Prisma.Decimal('10.00') });
    prisma.$transaction.mockRejectedValue(new Error('write failed'));
    await expect(new CustomersService(prisma as never).createLedgerEntry('business-a', { customerId: 'customer-a', type: 'credit', amount: 5 })).rejects.toThrow('write failed');
  });
});
