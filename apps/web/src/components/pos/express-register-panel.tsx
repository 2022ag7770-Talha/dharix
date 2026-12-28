'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  Delete,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import type { Customer, Product } from '@/lib/resources';
import { cn } from '@/lib/utils';

type RegisterLine = {
  id: string;
  productId?: string;
  label: string;
  unitPrice: number;
  quantity: number;
};

type RegisterPaymentMethod = 'cash' | 'easypaisa' | 'jazzcash' | 'credit';

const QUICK_LABELS = ['General Item', 'Bakery Item', 'Dairy / Milk', 'Grocery Pack', 'Beverage', 'Snacks'];

interface ExpressRegisterPanelProps {
  products: Product[];
  customers: Customer[];
  activeShiftId?: string;
  onOpenQuickAdd: (onCreated: (product: Product) => void) => void;
}

export function ExpressRegisterPanel({
  products,
  customers,
  activeShiftId,
  onOpenQuickAdd,
}: ExpressRegisterPanelProps) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [amountDisplay, setAmountDisplay] = useState('');
  const [itemLabel, setItemLabel] = useState('General Item');
  const [lines, setLines] = useState<RegisterLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<RegisterPaymentMethod>('cash');
  const [customerId, setCustomerId] = useState('');
  const [cashReceived, setCashReceived] = useState('');
  const [error, setError] = useState<string | null>(null);

  const appendKey = (key: string) => {
    setError(null);
    if (key === 'C') {
      setAmountDisplay('');
      return;
    }
    if (key === 'BACK') {
      setAmountDisplay((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '.') {
      setAmountDisplay((prev) => (prev.includes('.') ? prev : prev === '' ? '0.' : `${prev}.`));
      return;
    }
    setAmountDisplay((prev) => {
      if (prev.length >= 9) return prev;
      if (prev === '0' && key !== '.') return key === '00' ? '0' : key;
      return `${prev}${key}`;
    });
  };

  const addCustomAmountToBill = () => {
    const val = Number(amountDisplay);
    if (!Number.isFinite(val) || val <= 0) {
      setError('Enter a valid amount (Rs.) on the keypad first.');
      return;
    }
    const cleanPrice = Math.round(val * 100) / 100;
    const cleanLabel = itemLabel.trim() || 'General Item';
    setLines((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: cleanLabel,
        unitPrice: cleanPrice,
        quantity: 1,
      },
    ]);
    setAmountDisplay('');
    setError(null);
  };

  const addCatalogProductToBill = (product: Product) => {
    setError(null);
    const price = Math.round(Number(product.salePrice) * 100) / 100;
    setLines((prev) => {
      const existing = prev.find((l) => l.productId === product.id);
      if (existing) {
        return prev.map((l) =>
          l.productId === product.id ? { ...l, quantity: l.quantity + 1 } : l,
        );
      }
      return [
        ...prev,
        {
          id: `prod-${product.id}`,
          productId: product.id,
          label: product.name,
          unitPrice: price,
          quantity: 1,
        },
      ];
    });
  };

  const updateLineQty = (id: string, delta: number) => {
    setLines((prev) =>
      prev
        .map((l) => (l.id === id ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0),
    );
  };

  const removeLine = (id: string) => {
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  // Exact integer paisa math to avoid floating point rounding drift
  const netTotalPaisa = useMemo(
    () =>
      lines.reduce(
        (sum, l) => sum + Math.round(l.unitPrice * 100) * l.quantity,
        0,
      ),
    [lines],
  );
  const netTotal = netTotalPaisa / 100;

  const effectiveTendered =
    paymentMethod === 'credit'
      ? 0
      : cashReceived.trim() !== ''
        ? Math.max(0, Number(cashReceived) || 0)
        : netTotal;
  const changeDue = Math.max(0, Math.round((effectiveTendered - netTotal) * 100) / 100);

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      if (lines.length === 0) throw new Error('Add at least one item to the bill.');
      if (paymentMethod === 'credit' && !customerId) {
        throw new Error('Select a Customer for Khata Udhaar payment.');
      }

      const payload = {
        items: lines.map((l) =>
          l.productId
            ? { productId: l.productId, quantity: l.quantity }
            : { customLabel: l.label, customUnitPrice: l.unitPrice, quantity: l.quantity },
        ),
        customerId: customerId || undefined,
        paymentMethod,
        amountPaid: paymentMethod === 'credit' ? 0 : effectiveTendered,
        discount: 0,
        taxRate: 0,
        shiftId: activeShiftId || undefined,
      };

      const res = await api.post('/sales', payload);
      return res.data as { id: string; saleNumber: string };
    },
    onSuccess: (created) => {
      setLines([]);
      setAmountDisplay('');
      setCashReceived('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
      void queryClient.invalidateQueries({ queryKey: ['today-sales'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
      void queryClient.invalidateQueries({ queryKey: ['current-shift'] });
      if (created?.id) {
        router.push(`/sales/${created.id}/receipt`);
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string | string[] } }; message?: string })?.response?.data
        ?.message;
      setError(Array.isArray(msg) ? msg[0] : msg || (err instanceof Error ? err.message : 'Checkout failed'));
    },
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT: Express Counter Cash Register Keypad + Quick Products */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-blue-950/70 text-[#1D4ED8] dark:text-blue-300">
                <Calculator className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-white">
                  Express Cash Register Keypad
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Punch in Rs. amount directly or tap a catalog item below
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenQuickAdd(addCatalogProductToBill)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3.5 text-xs font-bold text-white shadow-sm hover:brightness-110"
            >
              <PackagePlus className="h-4 w-4" />
              <span>+ Quick Add Item</span>
            </button>
          </div>

          {/* Digital Register Readout + Label */}
          <div className="rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Amount (PKR)
              </span>
              <span className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-[#0B1E3B] dark:text-white">
                Rs. {amountDisplay || '0'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <input
                type="text"
                value={itemLabel}
                onChange={(e) => setItemLabel(e.target.value)}
                placeholder="Item label (e.g. Bakery Item)"
                className="h-8 flex-1 min-w-[140px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-900 dark:text-white"
              />
              <div className="flex flex-wrap gap-1">
                {QUICK_LABELS.map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setItemLabel(lbl)}
                    className={cn(
                      'rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors',
                      itemLabel === lbl
                        ? 'bg-[#1D4ED8] text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Large Tactile Numeric Keypad */}
          <div className="grid grid-cols-4 gap-2">
            {['7', '8', '9', 'C', '4', '5', '6', 'BACK', '1', '2', '3', 'ADD', '0', '00', '.'].map((key) => {
              if (key === 'ADD') {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={addCustomAmountToBill}
                    className="row-span-2 flex flex-col items-center justify-center gap-1 rounded-2xl bg-gradient-to-b from-[#0B1E3B] to-[#1D4ED8] text-white font-black text-xs sm:text-sm shadow-md hover:brightness-110 active:scale-[0.98] transition-all"
                  >
                    <Plus className="h-5 w-5" />
                    <span>Add to Bill</span>
                  </button>
                );
              }
              if (key === 'C') {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => appendKey('C')}
                    className="h-11 xl:h-12 rounded-2xl border border-red-200 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 text-[#DC2626] dark:text-red-300 font-black text-base hover:bg-red-100 dark:hover:bg-red-950/70 active:scale-95 transition-all"
                  >
                    C
                  </button>
                );
              }
              if (key === 'BACK') {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => appendKey('BACK')}
                    aria-label="Backspace"
                    className="h-11 xl:h-12 flex items-center justify-center rounded-2xl border border-amber-200 dark:border-amber-900 bg-[#FFFBEB] dark:bg-amber-950/40 text-[#D97706] dark:text-amber-300 font-bold hover:bg-amber-100 active:scale-95 transition-all"
                  >
                    <Delete className="h-5 w-5" />
                  </button>
                );
              }
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => appendKey(key)}
                  className="h-11 xl:h-12 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white font-black text-lg font-mono hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
                >
                  {key}
                </button>
              );
            })}
          </div>
        </div>

        {/* Fast Tap Existing Products Strip */}
        {products.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Quick-Tap Store Items ({products.length})
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-1">
              {products.slice(0, 18).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addCatalogProductToBill(p)}
                  className="flex flex-col items-start rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-2 text-left hover:border-[#1D4ED8] hover:bg-[#EFF6FF] dark:hover:bg-blue-950/40 transition-colors"
                >
                  <span className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">{p.name}</span>
                  <span className="text-xs font-mono font-bold text-[#1D4ED8] dark:text-blue-300 tabular-nums mt-0.5">
                    Rs. {Number(p.salePrice).toLocaleString()}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT: Live Itemized Register Slip & Checkout */}
      <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col space-y-3">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
          <div>
            <h2 className="text-sm font-black text-slate-900 dark:text-white">Current Register Slip</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">{lines.length} line(s)</p>
          </div>
          {lines.length > 0 && (
            <button
              type="button"
              onClick={() => setLines([])}
              className="text-xs font-bold text-[#DC2626] hover:underline"
            >
              Clear Slip
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-3.5 py-2 text-xs font-bold text-[#DC2626] dark:text-red-300">
            {error}
          </div>
        )}

        {/* Itemized Lines */}
        <div className="min-h-[96px] max-h-[175px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
          {lines.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Punch an amount on the keypad and press <strong>+ Add to Bill</strong>, or tap a product.
            </div>
          ) : (
            lines.map((line) => (
              <div key={line.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{line.label}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                    Rs. {line.unitPrice.toLocaleString()} × {line.quantity}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateLineQty(line.id, -1)}
                    className="h-7 w-7 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-6 text-center text-xs font-bold font-mono">{line.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateLineQty(line.id, 1)}
                    className="h-7 w-7 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-20 text-right text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white">
                    Rs. {(Math.round(line.unitPrice * 100) * line.quantity / 100).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeLine(line.id)}
                    className="p-1 text-slate-400 hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Big Readable Net Total */}
        <div className="rounded-2xl bg-[#0B1E3B] text-white p-4 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-blue-200">Net Total (PKR)</span>
          <span className="text-2xl sm:text-3xl font-black font-mono tabular-nums">
            Rs. {netTotal.toLocaleString()}
          </span>
        </div>

        {/* Quick Payment Methods */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              { id: 'cash', label: '💵 Cash' },
              { id: 'easypaisa', label: '📱 EasyPaisa' },
              { id: 'jazzcash', label: '📱 JazzCash' },
              { id: 'credit', label: '📒 Khata' },
            ] as const
          ).map((pm) => (
            <button
              key={pm.id}
              type="button"
              onClick={() => setPaymentMethod(pm.id)}
              className={cn(
                'h-10 rounded-xl border text-xs font-bold transition-all',
                paymentMethod === pm.id
                  ? 'border-[#1D4ED8] bg-[#EFF6FF] dark:bg-blue-950/70 text-[#1D4ED8] dark:text-blue-300 ring-1 ring-[#1D4ED8]'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300',
              )}
            >
              {pm.label}
            </button>
          ))}
        </div>

        {/* Customer selector (Required for Khata, optional for Cash) */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
            Customer {paymentMethod === 'credit' ? '(Required for Khata)' : '(Optional)'}
          </label>
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white"
          >
            <option value="">Walk-in Cash Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.phone ? `(${c.phone})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Cash Received & Change Due */}
        {paymentMethod !== 'credit' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Cash Received (Rs.)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                placeholder={String(netTotal)}
                className="h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white"
              />
            </div>
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-[#ECFDF5] dark:bg-emerald-950/40 px-3 py-2 flex flex-col justify-center">
              <span className="text-xs font-bold uppercase text-[#059669] dark:text-emerald-300">Change Due</span>
              <span className="text-base font-black font-mono tabular-nums text-[#059669] dark:text-emerald-300">
                Rs. {changeDue.toLocaleString()}
              </span>
            </div>
          </div>
        )}

        {/* Complete & Print Slip CTA */}
        <button
          type="button"
          disabled={lines.length === 0 || checkoutMutation.isPending}
          onClick={() => checkoutMutation.mutate()}
          className="w-full h-12 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] text-white font-black text-sm shadow-md hover:brightness-110 active:scale-[0.99] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-all"
        >
          <Printer className="h-4 w-4" />
          <span>{checkoutMutation.isPending ? 'Processing Bill...' : 'Complete & Print Slip'}</span>
        </button>
      </div>
    </div>
  );
}
