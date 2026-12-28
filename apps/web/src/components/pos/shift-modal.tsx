'use client';

import { Banknote, CheckCircle2, Lock, Printer, ReceiptText, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  blockInvalidNumberKey,
  preventWheelChange,
  sanitizePositiveNumberInput,
} from '@/lib/numeric-input';
import { resources, type RegisterShiftRecord } from '@/lib/resources';

type OpenShiftModalProps = {
  isOpen: boolean;
  suggestedOpeningFloat: number;
  registerNumber?: string;
  onOpened: (shift: RegisterShiftRecord) => void;
  onDismissForDemo?: () => void;
};

export function OpenShiftModal({
  isOpen,
  suggestedOpeningFloat,
  registerNumber = 'Register #1',
  onOpened,
  onDismissForDemo,
}: OpenShiftModalProps) {
  const [openingFloat, setOpeningFloat] = useState(String(suggestedOpeningFloat ?? 0));
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setOpeningFloat(String(suggestedOpeningFloat ?? 0));
      setNotes('');
      setError(null);
    }
  }, [isOpen, suggestedOpeningFloat]);

  if (!isOpen) return null;

  const submitOpen = async (floatValue: number, noteText?: string) => {
    setIsSubmitting(true);
    setError(null);
    try {
      const shift = await resources.openRegisterShift({
        openingFloat: Math.max(0, floatValue),
        registerNumber,
        notes: noteText || undefined,
      });
      onOpened(shift);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      setError(apiErr?.response?.data?.message || apiErr?.message || 'Could not open register shift.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Banknote className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Open Register Shift</h3>
              <p className="text-[13px] text-muted-foreground">
                Count and confirm your opening cash drawer float for {registerNumber} before ringing sales.
              </p>
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitOpen(Number(openingFloat || 0), notes.trim());
          }}
          className="space-y-3"
        >
          <label className="block text-xs font-bold text-foreground">
            Opening Cash Float (Rs.)
            <input
              type="text"
              inputMode="decimal"
              autoFocus
              value={openingFloat}
              onKeyDown={(e) => blockInvalidNumberKey(e, true)}
              onWheel={preventWheelChange}
              onChange={(e) => setOpeningFloat(sanitizePositiveNumberInput(e.target.value))}
              className="mt-1 block w-full h-11 rounded-xl border border-border bg-background px-3 text-base font-black font-mono"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            {[0, 2000, 5000, 10000].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setOpeningFloat(String(amt))}
                className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-[13px] font-bold text-muted-foreground hover:border-primary hover:text-primary"
              >
                Rs. {amt.toLocaleString()}
              </button>
            ))}
          </div>

          <label className="block text-xs font-semibold text-foreground">
            Shift Notes (optional)
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Morning counter handover"
              className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
            />
          </label>

          {error && (
            <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
              {error}
            </p>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
            >
              {isSubmitting ? 'Opening Shift...' : `Open Shift with Rs. ${Number(openingFloat || 0).toLocaleString()} Float`}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                if (onDismissForDemo) {
                  submitOpen(0, 'Demo Quick-Open').catch(() => onDismissForDemo());
                } else {
                  submitOpen(0, 'Demo Quick-Open');
                }
              }}
              className="w-full h-9 rounded-xl border border-border bg-background text-[13px] font-bold text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              Skip / Demo Quick-Open (Rs. 0 Float)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

type CloseShiftModalProps = {
  isOpen: boolean;
  shift: RegisterShiftRecord | null;
  blindShiftClose: boolean;
  isManagerOrOwner: boolean;
  onClose: () => void;
  onShiftClosed: (closedShift: RegisterShiftRecord) => void;
};

export function CloseShiftModal({
  isOpen,
  shift,
  blindShiftClose,
  isManagerOrOwner,
  onClose,
  onShiftClosed,
}: CloseShiftModalProps) {
  const [countedCash, setCountedCash] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closedReport, setClosedReport] = useState<RegisterShiftRecord | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCountedCash('');
      setNotes('');
      setError(null);
      setClosedReport(null);
    }
  }, [isOpen]);

  if (!isOpen || (!shift && !closedReport)) return null;

  const isBlindForCurrentUser = blindShiftClose && !isManagerOrOwner;
  const expectedCash = shift?.expectedCash ?? null;
  const parsedCounted = countedCash !== '' ? Number(countedCash) : null;
  const liveVariance =
    !isBlindForCurrentUser && expectedCash !== null && parsedCounted !== null
      ? Math.round((parsedCounted - expectedCash) * 100) / 100
      : null;

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shift) return;
    if (countedCash === '' || Number(countedCash) < 0) {
      setError('Enter the actual counted cash in drawer (Rs.).');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const result = await resources.closeRegisterShift(shift.id, {
        countedCash: Number(countedCash),
        notes: notes.trim() || undefined,
      });
      setClosedReport(result);
      onShiftClosed(result);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
      setError(apiErr?.response?.data?.message || apiErr?.message || 'Could not close register shift.');
    } finally {
      setIsSubmitting(false);
    }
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
        {closedReport ? (
          /* 80mm / 58mm Thermal Z-Report Summary Slip Ready to Print */
          <div className="space-y-4 font-mono text-xs">
            <div className="flex items-center justify-between border-b border-border pb-2 print:hidden">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-sans font-bold text-sm">
                <CheckCircle2 className="h-4 w-4" />
                <span>Shift Closed — Z-Report Ready</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-dashed border-border bg-background p-4 space-y-3">
              <div className="text-center border-b border-dashed border-border pb-2.5 space-y-0.5">
                <p className="text-sm font-black uppercase tracking-wider">Z-REPORT · SHIFT CLOSE</p>
                <p className="text-[13px] text-muted-foreground">
                  {closedReport.store?.name ?? 'Store Counter'} · {closedReport.registerNumber}
                </p>
                <p className="text-xs text-muted-foreground">
                  {closedReport.closedAt ? new Date(closedReport.closedAt).toLocaleString() : new Date().toLocaleString()}
                </p>
              </div>

              <div className="space-y-1 text-[13px] border-b border-dashed border-border pb-2.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Opened By:</span>
                  <span className="font-bold">{closedReport.openedBy?.name ?? 'Staff'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Closed By:</span>
                  <span className="font-bold">{closedReport.closedBy?.name ?? 'Staff'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Invoices / Refunds:</span>
                  <span className="font-bold">
                    {closedReport.invoiceCount ?? 0} / {closedReport.refundCount ?? 0}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span>Opening Float:</span>
                  <span>Rs. {Number(closedReport.openingFloat || 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>+ Cash Sales:</span>
                  <span>Rs. {Number(closedReport.cashSalesTotal || 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-amber-600 dark:text-amber-400">
                  <span>- Cash Refunds:</span>
                  <span>Rs. {Number(closedReport.cashRefundsTotal || 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold border-t border-border pt-1.5">
                  <span>Expected Cash:</span>
                  <span>Rs. {Number(closedReport.expectedCash || 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>Actual Counted:</span>
                  <span>Rs. {Number(closedReport.countedCash || 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-sm font-black border-t border-dashed border-border pt-1.5">
                  <span>Variance:</span>
                  <span
                    className={
                      (closedReport.cashVariance ?? 0) === 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : (closedReport.cashVariance ?? 0) > 0
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-destructive'
                    }
                  >
                    {(closedReport.cashVariance ?? 0) > 0
                      ? `+Rs. ${Number(closedReport.cashVariance).toLocaleString()} OVER`
                      : (closedReport.cashVariance ?? 0) < 0
                        ? `-Rs. ${Math.abs(Number(closedReport.cashVariance)).toLocaleString()} SHORT`
                        : 'Rs. 0 BALANCED'}
                  </span>
                </div>
              </div>

              {closedReport.paymentBreakdown && (
                <div className="border-t border-dashed border-border pt-2 space-y-1 text-xs text-muted-foreground">
                  <p className="font-bold text-foreground uppercase">All Payment Methods</p>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                    <span>Cash: Rs. {closedReport.paymentBreakdown.cash.toLocaleString()}</span>
                    <span>Card: Rs. {closedReport.paymentBreakdown.card.toLocaleString()}</span>
                    <span>Bank/Raast: Rs. {closedReport.paymentBreakdown.bank.toLocaleString()}</span>
                    <span>EasyPaisa: Rs. {closedReport.paymentBreakdown.easypaisa.toLocaleString()}</span>
                    <span>JazzCash: Rs. {closedReport.paymentBreakdown.jazzcash.toLocaleString()}</span>
                    <span>Khata: Rs. {closedReport.paymentBreakdown.credit.toLocaleString()}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 font-sans print:hidden">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-9 rounded-xl border border-border bg-background text-xs font-bold text-muted-foreground hover:text-foreground"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 h-9 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print 80mm Z-Report</span>
              </button>
            </div>
          </div>
        ) : (
          /* Shift Cash Reconciliation Entry Form */
          <>
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <ReceiptText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">Close Shift &amp; Z-Report</h3>
                  <p className="text-[13px] text-muted-foreground">
                    {shift?.registerNumber} · Opened {shift ? new Date(shift.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isBlindForCurrentUser ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Blind Cash Drawer Count Active</p>
                  <p className="text-[13px] opacity-90">
                    Expected cash is hidden until you submit your actual drawer count. Managers will review variance on the Z-Report.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Opening Float</span>
                  <span className="font-mono font-semibold">Rs. {Number(shift?.openingFloat || 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>+ Cash Sales Collected</span>
                  <span className="font-mono font-bold">+Rs. {Number(shift?.cashSalesTotal || 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-amber-600 dark:text-amber-400">
                  <span>- Cash Refunds</span>
                  <span className="font-mono font-bold">-Rs. {Number(shift?.cashRefundsTotal || 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-sm font-black">
                  <span className="text-foreground">Expected Cash in Drawer</span>
                  <span className="font-mono text-primary">Rs. {Number(expectedCash || 0).toLocaleString()}</span>
                </div>
              </div>
            )}

            <form onSubmit={handleCloseShift} className="space-y-3">
              <label className="block text-xs font-bold text-foreground">
                Actual Counted Cash in Drawer (Rs.)
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  autoFocus
                  value={countedCash}
                  onKeyDown={(e) => blockInvalidNumberKey(e, true)}
                  onWheel={preventWheelChange}
                  onChange={(e) => setCountedCash(sanitizePositiveNumberInput(e.target.value))}
                  placeholder="Enter physical cash counted..."
                  className="mt-1 block w-full h-11 rounded-xl border border-border bg-background px-3 text-base font-black font-mono"
                />
              </label>

              {liveVariance !== null && (
                <div
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                    liveVariance === 0
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : liveVariance > 0
                        ? 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400'
                        : 'border-destructive/30 bg-destructive/10 text-destructive'
                  }`}
                >
                  <span>Calculated Variance</span>
                  <span className="font-mono">
                    {liveVariance > 0
                      ? `+Rs. ${liveVariance.toLocaleString()} (Over)`
                      : liveVariance < 0
                        ? `-Rs. ${Math.abs(liveVariance).toLocaleString()} (Short)`
                        : 'Rs. 0 (Exact Match)'}
                  </span>
                </div>
              )}

              <label className="block text-xs font-semibold text-foreground">
                Closing Notes (optional)
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any cash drop or variance explanation..."
                  className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </label>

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
                  type="submit"
                  disabled={isSubmitting || countedCash === ''}
                  className="flex-1 h-10 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
                >
                  {isSubmitting ? 'Closing Shift...' : 'Close Shift & Generate Z-Report'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
