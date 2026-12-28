'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PackagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { resources, type Product } from '@/lib/resources';

interface QuickAddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (product: Product) => void;
}

export function QuickAddProductModal({ isOpen, onClose, onCreated }: QuickAddProductModalProps) {
  const queryClient = useQueryClient();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [openingStock, setOpeningStock] = useState('100');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setTimeout(() => nameRef.current?.focus(), 60);
    }
  }, [isOpen]);

  const mutation = useMutation({
    mutationFn: () =>
      resources.quickAddProduct({
        name: name.trim(),
        salePrice: Number(salePrice),
        openingStock: openingStock.trim() === '' ? 100 : Math.max(0, Math.floor(Number(openingStock))),
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setName('');
      setSalePrice('');
      setOpeningStock('100');
      setError(null);
      onCreated(created);
      onClose();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
      setError(Array.isArray(msg) ? msg[0] : msg || 'Could not create item. Please verify name and price.');
    },
  });

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Item Name is required.');
      return;
    }
    const priceNum = Number(salePrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError('Retail Price (Rs.) must be greater than 0.');
      return;
    }
    mutation.mutate();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-blue-950/70 text-[#1D4ED8] dark:text-blue-300">
              <PackagePlus className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Quick Add Item</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Saves to General catalog &amp; adds straight to the active bill.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick add modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-bold text-[#DC2626] dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="quick-add-name" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Item Name <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="quick-add-name"
              ref={nameRef}
              required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sugar 1kg, Fresh Naan, Mineral Water"
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="quick-add-price" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Retail Price (Rs.) <span className="text-[#DC2626]">*</span>
              </label>
              <input
                id="quick-add-price"
                required
                type="number"
                step="0.01"
                min="0.01"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                placeholder="e.g. 160"
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono font-bold tabular-nums text-slate-900 dark:text-white focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label htmlFor="quick-add-stock" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Opening Stock (opt)
              </label>
              <input
                id="quick-add-stock"
                type="number"
                min="0"
                step="1"
                value={openingStock}
                onChange={(e) => setOpeningStock(e.target.value)}
                placeholder="100"
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-5 text-sm font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
            >
              <PackagePlus className="h-4 w-4" />
              <span>{mutation.isPending ? 'Adding...' : 'Save & Add to Bill'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
