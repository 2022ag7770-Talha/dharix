'use client';

import { BookOpen, Phone, User, UserPlus, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { useOffline } from '@/contexts/offline-context';
import {
  blockInvalidNumberKey,
  preventWheelChange,
  sanitizePositiveNumberInput,
} from '@/lib/numeric-input';
import { offlineDb } from '@/lib/offline-db';
import { resources, type Customer } from '@/lib/resources';

type NewCustomerModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (customer: Customer, queuedOffline?: boolean) => void;
};

export function NewCustomerModal({ isOpen, onClose, onCreated }: NewCustomerModalProps) {
  const { user } = useAuth();
  const { isOnline, enqueue } = useOffline();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [customerType, setCustomerType] = useState<'WALK_IN' | 'KHATA'>('WALK_IN');
  const [creditLimit, setCreditLimit] = useState('25000');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setName('');
    setPhone('');
    setCustomerType('WALK_IN');
    setCreditLimit('25000');
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();

    if (cleanName.length < 2) {
      setError('Please enter the customer full name.');
      return;
    }
    if (!cleanPhone) {
      setError('Phone number is required.');
      return;
    }

    setError(null);
    setIsSubmitting(true);

    const payload = {
      name: cleanName,
      phone: cleanPhone,
      creditLimit: customerType === 'KHATA' && Number(creditLimit) > 0 ? Number(creditLimit) : undefined,
    };

    try {
      if (isOnline) {
        const created = await resources.createCustomer(payload);
        onCreated(created, false);
        resetAndClose();
        return;
      }

      // Offline fallback: store locally in Dexie and enqueue background sync operation
      const tempId = `offline-cust-${Date.now()}`;
      const businessId = user?.activeBusinessId ?? 'default';

      await offlineDb.customers.put({
        id: tempId,
        businessId,
        name: cleanName,
        phone: cleanPhone,
        creditLimit: payload.creditLimit,
        outstandingBalance: 0,
        isActive: true,
        updatedAt: new Date(),
      });

      await enqueue({
        operationId: `cust-create-${tempId}`,
        businessId,
        entityType: 'CustomerCreate',
        entityId: tempId,
        operation: 'create',
        payload: { ...payload, tempCustomerId: tempId },
      });

      onCreated(
        {
          id: tempId,
          name: cleanName,
          phone: cleanPhone,
          creditLimit: payload.creditLimit ?? null,
          outstandingBalance: 0,
          isActive: true,
        },
        true,
      );
      resetAndClose();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string }; status?: number }; message?: string };
      // If network dropped right as user submitted, queue gracefully offline
      if (!apiErr?.response) {
        const tempId = `offline-cust-${Date.now()}`;
        const businessId = user?.activeBusinessId ?? 'default';
        await offlineDb.customers.put({
          id: tempId,
          businessId,
          name: cleanName,
          phone: cleanPhone,
          creditLimit: payload.creditLimit,
          outstandingBalance: 0,
          isActive: true,
          updatedAt: new Date(),
        });
        await enqueue({
          operationId: `cust-create-${tempId}`,
          businessId,
          entityType: 'customers',
          entityId: tempId,
          operation: 'create',
          payload,
        });
        onCreated(
          {
            id: tempId,
            name: cleanName,
            phone: cleanPhone,
            creditLimit: payload.creditLimit ?? null,
            outstandingBalance: 0,
            isActive: true,
          },
          true,
        );
        resetAndClose();
        return;
      }
      setError(apiErr?.response?.data?.message || apiErr?.message || 'Could not save customer.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <UserPlus className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Quick Add Customer</h3>
              <p className="text-[13px] text-muted-foreground">Auto-selected for your active POS cart</p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close modal"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isOnline && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[13px] font-semibold text-amber-700 dark:text-amber-300">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Offline mode — customer will be queued and synced automatically when online.</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-foreground" htmlFor="posNewCustomerName">
              Full Name *
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                id="posNewCustomerName"
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Usman Tariq"
                className="w-full h-9 rounded-xl border border-border bg-background pl-9 pr-3 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground" htmlFor="posNewCustomerPhone">
              Phone Number * (Unique per Company)
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                id="posNewCustomerPhone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 0300-1234567"
                className="w-full h-9 rounded-xl border border-border bg-background pl-9 pr-3 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-foreground">Customer Type</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCustomerType('WALK_IN')}
                className={`h-9 rounded-xl border text-xs font-bold transition-all ${
                  customerType === 'WALK_IN'
                    ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                Walk-in / Regular
              </button>
              <button
                type="button"
                onClick={() => setCustomerType('KHATA')}
                className={`h-9 rounded-xl border text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 ${
                  customerType === 'KHATA'
                    ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Credit Khata</span>
              </button>
            </div>
          </div>

          {customerType === 'KHATA' && (
            <div>
              <label className="mb-1 block font-semibold text-foreground" htmlFor="posNewCustomerCreditLimit">
                Khata Credit Limit (Rs.)
              </label>
              <input
                id="posNewCustomerCreditLimit"
                type="text"
                inputMode="decimal"
                value={creditLimit}
                onKeyDown={(e) => blockInvalidNumberKey(e, true)}
                onWheel={preventWheelChange}
                onChange={(e) => setCreditLimit(sanitizePositiveNumberInput(e.target.value))}
                placeholder="25000"
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
              />
              <p className="mt-0.5 text-xs text-muted-foreground">
                Maximum udhaar credit balance permitted at checkout.
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <button
              type="button"
              onClick={resetAndClose}
              className="h-9 rounded-xl border border-border px-3.5 text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : 'Save & Select Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
