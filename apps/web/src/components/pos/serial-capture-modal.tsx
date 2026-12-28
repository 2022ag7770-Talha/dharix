'use client';

import { Barcode, Check, Plus, Smartphone, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Product } from '@/lib/resources';

type SerialCaptureModalProps = {
  isOpen: boolean;
  product: Product | null;
  requiredQuantity: number;
  initialSerials: string[];
  onClose: () => void;
  onConfirm: (serials: string[]) => void;
};

export function SerialCaptureModal({
  isOpen,
  product,
  requiredQuantity,
  initialSerials,
  onClose,
  onConfirm,
}: SerialCaptureModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [serials, setSerials] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && product) {
      setSerials(initialSerials.slice(0, requiredQuantity));
      setDraft('');
      setError(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen, product, requiredQuantity, initialSerials]);

  if (!isOpen || !product) return null;

  const serialLabel = product.serialLabel || 'IMEI / Serial Number';
  const stockSerials = (product.serials ?? []).filter((s) => s.status === 'IN_STOCK');

  const addSerialValue = (rawValue: string) => {
    const clean = rawValue.trim();
    if (!clean) return;
    if (serials.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setError(`${serialLabel} "${clean}" is already added.`);
      return;
    }
    if (serials.length >= requiredQuantity) {
      setError(`Already captured ${requiredQuantity}/${requiredQuantity} required ${serialLabel}(s).`);
      return;
    }
    const next = [...serials, clean];
    setSerials(next);
    setDraft('');
    setError(null);
    if (next.length === requiredQuantity) {
      // Auto-confirm when single-unit fast scan completes
      if (requiredQuantity === 1) {
        onConfirm(next);
      }
    } else {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  };

  const toggleStockSerial = (sn: string) => {
    setError(null);
    if (serials.includes(sn)) {
      setSerials((prev) => prev.filter((item) => item !== sn));
      return;
    }
    if (serials.length >= requiredQuantity) {
      setError(`Remove an existing ${serialLabel} before selecting another.`);
      return;
    }
    setSerials((prev) => [...prev, sn]);
  };

  const handleConfirm = () => {
    // If user typed a value into draft without hitting Enter yet, include it automatically
    let finalList = [...serials];
    if (draft.trim() && finalList.length < requiredQuantity) {
      const clean = draft.trim();
      if (!finalList.some((s) => s.toLowerCase() === clean.toLowerCase())) {
        finalList = [...finalList, clean];
      }
    }

    if (finalList.length !== requiredQuantity) {
      setError(`Please capture all ${requiredQuantity} unique ${serialLabel}(s) (${finalList.length}/${requiredQuantity} entered).`);
      inputRef.current?.focus();
      return;
    }
    onConfirm(finalList);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
              <Smartphone className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-foreground">Scan / Enter {serialLabel}</h3>
              <p className="truncate text-[13px] text-muted-foreground">
                {product.name} · Require {requiredQuantity} unique {serialLabel}
                {requiredQuantity > 1 ? 's' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close serial capture modal"
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Scanner / Manual Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addSerialValue(draft);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setError(null);
                }}
                placeholder={`Scan barcode or type ${serialLabel} & press Enter...`}
                className="w-full h-10 rounded-xl border border-border bg-background pl-9 pr-3 font-mono text-xs focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none"
              />
              <Barcode className="h-4 w-4 text-muted-foreground absolute left-3 top-3" />
            </div>
            <button
              type="submit"
              disabled={!draft.trim() || serials.length >= requiredQuantity}
              className="h-10 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-bold disabled:opacity-40 inline-flex items-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </form>

          {/* Pre-stocked IN_STOCK quick-select chips */}
          {stockSerials.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                In-Stock Registered {serialLabel}s (Click to Pick)
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {stockSerials.map((s) => {
                  const selected = serials.includes(s.serialNumber);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleStockSerial(s.serialNumber)}
                      className={`px-2 py-1 rounded-lg border font-mono text-[13px] transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-600 text-white font-bold'
                          : 'border-border bg-muted/40 text-foreground hover:border-blue-500'
                      }`}
                    >
                      {s.serialNumber}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Captured Serials List */}
          <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
            <div className="flex items-center justify-between text-[13px] font-bold">
              <span className="text-foreground">Captured {serialLabel}s</span>
              <span
                className={
                  serials.length === requiredQuantity
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }
              >
                {serials.length} / {requiredQuantity}
              </span>
            </div>
            {serials.length === 0 ? (
              <p className="text-[13px] text-muted-foreground py-1">
                No {serialLabel} scanned yet. Ad-hoc barcode scan or manual typing is supported.
              </p>
            ) : (
              <div className="space-y-1">
                {serials.map((sn, idx) => (
                  <div
                    key={`${sn}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
                  >
                    <span className="font-bold text-foreground">
                      #{idx + 1}: {sn}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSerials((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${sn}`}
                      className="text-destructive hover:bg-destructive/10 p-1 rounded"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-10 rounded-xl border border-border bg-background text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="flex-1 h-10 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 inline-flex items-center justify-center gap-1.5"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Save {serialLabel}s</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
