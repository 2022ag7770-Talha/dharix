'use client';

import { Delete, KeyRound, ShieldAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { resources, type VerifyPinResult } from '@/lib/resources';

type ManagerPinModalProps = {
  isOpen: boolean;
  title?: string;
  reason: string;
  action: 'POS_DISCOUNT_OVERRIDE' | 'POS_RETURN_OVERRIDE' | string;
  metadata?: Record<string, unknown>;
  onClose: () => void;
  onApproved: (result: VerifyPinResult, enteredPin: string) => void;
};

export function ManagerPinModal({
  isOpen,
  title = 'Manager Authorization Required',
  reason,
  action,
  metadata,
  onClose,
  onApproved,
}: ManagerPinModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setError(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDigit = (digit: string) => {
    setError(null);
    setPin((prev) => (prev.length < 4 ? `${prev}${digit}` : prev));
  };

  const handleBackspace = () => {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (pin.length !== 4) {
      setError('Enter a 4-digit Manager PIN.');
      return;
    }

    setIsVerifying(true);
    setError(null);
    try {
      const result = await resources.verifyManagerPin({
        pin,
        action,
        reason,
        metadata,
      });
      onApproved(result, pin);
      setPin('');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      setError(apiErr?.response?.data?.message || apiErr?.message || 'Invalid 4-digit Manager PIN.');
      setPin('');
      setTimeout(() => inputRef.current?.focus(), 40);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">{title}</h3>
              <p className="text-[13px] text-muted-foreground">{reason}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manager PIN modal"
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleVerify} className="space-y-3">
          <div>
            <label className="block text-[13px] font-bold text-muted-foreground text-center mb-1.5">
              Enter Store Manager / Owner 4-Digit PIN
            </label>
            <input
              ref={inputRef}
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                setError(null);
                setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
              }}
              placeholder="• • • •"
              className="w-full h-12 rounded-xl border border-border bg-background px-4 text-center font-mono text-xl font-black tracking-[0.5em] focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none"
            />
          </div>

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigit(digit)}
                className="h-10 rounded-xl border border-border bg-muted/40 text-sm font-black text-foreground hover:bg-muted active:scale-95 transition-all"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setPin('');
                setError(null);
              }}
              className="h-10 rounded-xl border border-border bg-muted/20 text-[13px] font-bold text-muted-foreground hover:text-foreground active:scale-95 transition-all"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="h-10 rounded-xl border border-border bg-muted/40 text-sm font-black text-foreground hover:bg-muted active:scale-95 transition-all"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Backspace"
              className="h-10 rounded-xl border border-border bg-muted/20 text-muted-foreground hover:text-foreground active:scale-95 transition-all flex items-center justify-center"
            >
              <Delete className="h-4 w-4" />
            </button>
          </div>

          {error && (
            <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-center text-xs font-semibold text-destructive">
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
              type="submit"
              disabled={isVerifying || pin.length !== 4}
              className="flex-1 h-10 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{isVerifying ? 'Verifying...' : 'Authorize'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
