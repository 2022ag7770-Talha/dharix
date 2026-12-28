'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  MessageCircle,
  Printer,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/contexts/auth-context';
import { useOffline } from '@/contexts/offline-context';
import {
  resources,
  type Customer,
  type KhataPaymentVoucherResult,
} from '@/lib/resources';
import { generateClientTransactionId, generateOfflineReceiptNumber } from '@/lib/sync';
import {
  buildKhataPaymentWhatsAppMessage,
  buildWhatsAppUrl,
  loadWhatsAppSettings,
} from '@/lib/whatsapp';

type KhataCollectModalProps = {
  isOpen: boolean;
  onClose: () => void;
  initialCustomer?: Customer | null;
  customersList?: Customer[];
  activeShiftId?: string | null;
  storeName?: string;
  storePhone?: string | null;
  scopeId?: string | null;
};

type PayMethod = 'CASH' | 'BANK_RAAST' | 'EASYPAISA' | 'JAZZCASH' | 'CARD';

export function KhataCollectModal({
  isOpen,
  onClose,
  initialCustomer,
  customersList = [],
  activeShiftId,
  storeName = 'DHARIX RETAIL',
  storePhone,
  scopeId,
}: KhataCollectModalProps) {
  const { user } = useAuth();
  const { isOnline, enqueue } = useOffline();
  const queryClient = useQueryClient();
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PayMethod>('CASH');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [voucher, setVoucher] = useState<KhataPaymentVoucherResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setVoucher(null);
    setFormError(null);
    setReferenceNumber('');
    setNotes('');
    setPaymentMethod('CASH');
    setCopied(false);

    if (initialCustomer) {
      setSelectedCustomerId(initialCustomer.id);
      const bal = Number(initialCustomer.currentBalance ?? initialCustomer.outstandingBalance ?? 0);
      setAmount(bal > 0 ? String(bal) : '');
    } else {
      const firstDebtor =
        customersList.find((c) => Number(c.currentBalance ?? c.outstandingBalance ?? 0) > 0) ??
        customersList[0];
      setSelectedCustomerId(firstDebtor?.id ?? '');
      const bal = firstDebtor
        ? Number(firstDebtor.currentBalance ?? firstDebtor.outstandingBalance ?? 0)
        : 0;
      setAmount(bal > 0 ? String(bal) : '');
    }
  }, [isOpen, initialCustomer, customersList]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const activeCustomer =
    initialCustomer && initialCustomer.id === selectedCustomerId
      ? initialCustomer
      : customersList.find((c) => c.id === selectedCustomerId) ?? initialCustomer ?? null;

  const currentDue = activeCustomer
    ? Number(activeCustomer.currentBalance ?? activeCustomer.outstandingBalance ?? 0)
    : 0;
  const numericAmount = Math.max(0, Number(amount || 0));
  const previewRemaining = Math.round((currentDue - numericAmount) * 100) / 100;

  const collectMutation = useMutation({
    mutationFn: async () => {
      if (!activeCustomer) throw new Error('Select a customer first');
      const payload = {
        customerId: activeCustomer.id,
        amount: numericAmount,
        paymentMethod,
        referenceNumber: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        shiftId: paymentMethod === 'CASH' && activeShiftId ? activeShiftId : undefined,
      };
      if (!isOnline) {
        const clientTransactionId = generateClientTransactionId();
        const offlineReceiptNumber = generateOfflineReceiptNumber('PAY');
        await enqueue({
          operationId: `khata-pay-${clientTransactionId}`,
          clientTransactionId,
          offlineReceiptNumber,
          businessId: user?.activeBusinessId ?? 'default',
          entityType: 'KhataPayment',
          entityId: activeCustomer.id,
          operation: 'create',
          payload,
        });
        const remainingBalance = Math.round((currentDue - numericAmount) * 100) / 100;
        return {
          voucherNumber: offlineReceiptNumber,
          entry: {
            id: clientTransactionId,
            entryType: 'PAYMENT_RECEIVED',
            referenceNumber: offlineReceiptNumber,
            debitAmount: 0,
            creditAmount: numericAmount,
            runningBalance: remainingBalance,
            paymentMethod,
            notes: notes.trim() || 'Queued offline — will sync automatically',
            createdAt: new Date().toISOString(),
          },
          customer: {
            id: activeCustomer.id,
            name: activeCustomer.name,
            phone: activeCustomer.phone,
            whatsappNumber: activeCustomer.whatsappNumber ?? activeCustomer.phone,
          },
          previousBalance: currentDue,
          amountPaid: numericAmount,
          remainingBalance,
          paymentMethod,
          recordedAt: new Date().toISOString(),
        } as unknown as KhataPaymentVoucherResult;
      }
      return resources.collectKhataPayment(activeCustomer.id, {
        amount: numericAmount,
        paymentMethod,
        referenceNumber: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        shiftId: paymentMethod === 'CASH' && activeShiftId ? activeShiftId : undefined,
      });
    },
    onSuccess: (res) => {
      setVoucher(res);
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['pos-customers'] });
      queryClient.invalidateQueries({ queryKey: ['khata-summary'] });
      queryClient.invalidateQueries({ queryKey: ['customer-ledger'] });
      queryClient.invalidateQueries({ queryKey: ['customer-ledger-entries'] });
      queryClient.invalidateQueries({ queryKey: ['current-register-shift'] });
      queryClient.invalidateQueries({ queryKey: ['pos-today-summary'] });
    },
    onError: (err: { response?: { data?: { message?: string | string[] } }; message?: string }) => {
      const msg = err?.response?.data?.message;
      setFormError(Array.isArray(msg) ? msg.join(', ') : msg || err?.message || 'Could not record payment.');
    },
  });

  const handlePrintVoucher = () => {
    if (!voucher) return;
    const existingStyle = document.getElementById('dharix-label-page-style');
    if (existingStyle) existingStyle.remove();
    const styleEl = document.createElement('style');
    styleEl.id = 'dharix-label-page-style';
    styleEl.textContent = `@media print { @page { size: 80mm auto; margin: 0mm; } }`;
    document.head.appendChild(styleEl);
    document.body.classList.add('dharix-printing-labels');

    const cleanup = () => {
      document.body.classList.remove('dharix-printing-labels');
      const el = document.getElementById('dharix-label-page-style');
      if (el) el.remove();
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => window.print(), 60);
    setTimeout(cleanup, 60000);
  };

  if (!isOpen) return null;

  const waMessage = voucher
    ? buildKhataPaymentWhatsAppMessage({
        storeName,
        storePhone,
        voucherNumber: voucher.voucherNumber,
        customerName: voucher.customer.name,
        dateStr: new Date(voucher.paidAt).toLocaleString(),
        previousBalance: voucher.previousBalance,
        amountPaid: voucher.amountPaid,
        remainingBalance: voucher.remainingBalance,
        paymentMethod: voucher.paymentMethod,
        settings: loadWhatsAppSettings(scopeId),
      })
    : '';

  const printPortal =
    mounted && voucher
      ? createPortal(
          <div id="dharix-label-print-sheet" className="hidden" aria-hidden="true">
            <div
              className="bg-white text-black font-mono text-[13px] leading-snug"
              style={{ width: '76mm', padding: '4mm', margin: '0 auto' }}
            >
              <div className="text-center border-b border-dashed border-black pb-2 mb-2">
                <p className="text-sm font-black uppercase">{storeName}</p>
                {storePhone && <p className="text-xs">Tel: {storePhone}</p>}
                <p className="text-xs font-black tracking-wider mt-1">KHATA PAYMENT RECEIPT</p>
              </div>
              <div className="space-y-1 border-b border-dashed border-black pb-2 mb-2 text-xs">
                <div className="flex justify-between">
                  <span>Voucher #:</span>
                  <span className="font-bold">{voucher.voucherNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span>{new Date(voucher.paidAt).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span className="font-bold">{voucher.customer.name}</span>
                </div>
                {voucher.customer.phone && (
                  <div className="flex justify-between">
                    <span>Phone:</span>
                    <span>{voucher.customer.phone}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Method:</span>
                  <span className="font-bold uppercase">{voucher.paymentMethod.replace('_', ' / ')}</span>
                </div>
              </div>
              <div className="space-y-1 border-b border-dashed border-black pb-2 mb-2 text-[13px]">
                <div className="flex justify-between">
                  <span>Previous Balance:</span>
                  <span>Rs. {voucher.previousBalance.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-black text-xs">
                  <span>Paid Today:</span>
                  <span>Rs. {voucher.amountPaid.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-black text-xs border-t border-black pt-1 mt-1">
                  <span>Remaining Balance:</span>
                  <span>Rs. {voucher.remainingBalance.toLocaleString()}</span>
                </div>
              </div>
              <p className="text-center text-xs mt-2">Thank you for your payment!</p>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {printPortal}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs print:hidden"
        onClick={onClose}
      >
        <div
          className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/30">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CreditCard className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-foreground">
                  {voucher ? 'Khata Payment Collected' : 'Receive Khata Payment'}
                </h3>
                <p className="text-[13px] text-muted-foreground">
                  {voucher ? `Voucher ${voucher.voucherNumber}` : 'Record partial or full customer udhaar settlement'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {voucher ? (
            <div className="p-5 space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-400 font-bold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Rs. {voucher.amountPaid.toLocaleString()} collected from {voucher.customer.name}
                  {voucher.shiftLinked ? ' · Added to Register Cash Drawer' : ''}
                </span>
              </div>

              {/* Thermal Voucher Preview */}
              <div className="rounded-xl border border-dashed border-border bg-background p-4 font-mono text-xs space-y-2">
                <div className="text-center border-b border-dashed border-border pb-2">
                  <p className="font-black uppercase text-foreground">{storeName}</p>
                  <p className="text-xs font-bold text-muted-foreground">KHATA PAYMENT RECEIPT</p>
                </div>
                <div className="flex justify-between text-[13px]">
                  <span className="text-muted-foreground">Voucher #:</span>
                  <span className="font-bold text-foreground">{voucher.voucherNumber}</span>
                </div>
                <div className="flex justify-between text-[13px]">
                  <span className="text-muted-foreground">Previous Balance:</span>
                  <span className="text-foreground">Rs. {voucher.previousBalance.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs font-black text-emerald-600 dark:text-emerald-400">
                  <span>Paid Today ({voucher.paymentMethod.replace('_', ' ')}):</span>
                  <span>-Rs. {voucher.amountPaid.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-sm font-black border-t border-border pt-2 text-foreground">
                  <span>Remaining Balance:</span>
                  <span>Rs. {voucher.remainingBalance.toLocaleString()}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handlePrintVoucher}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print 80mm Voucher</span>
                </button>
                <a
                  href={buildWhatsAppUrl(voucher.customer.whatsappNumber || voucher.customer.phone, waMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>WhatsApp Receipt</span>
                </a>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(waMessage);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 text-[13px] font-bold text-muted-foreground hover:text-foreground"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied WhatsApp text' : 'Copy confirmation text'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-border px-4 py-1.5 text-xs font-bold text-foreground hover:bg-muted"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                collectMutation.mutate();
              }}
              className="p-5 space-y-4"
            >
              {formError && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                  {formError}
                </div>
              )}

              {/* Customer Selector (when opened without fixed initialCustomer) */}
              {!initialCustomer ? (
                <div>
                  <label className="mb-1 block text-xs font-bold text-muted-foreground">Select Khata Customer *</label>
                  <select
                    required
                    value={selectedCustomerId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedCustomerId(nextId);
                      const matched = customersList.find((c) => c.id === nextId);
                      const bal = matched ? Number(matched.currentBalance ?? matched.outstandingBalance ?? 0) : 0;
                      setAmount(bal > 0 ? String(bal) : '');
                    }}
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                  >
                    <option value="">Choose customer...</option>
                    {customersList.map((c) => {
                      const bal = Number(c.currentBalance ?? c.outstandingBalance ?? 0);
                      return (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.phone ? `(${c.phone})` : ''} — Due: Rs. {bal.toLocaleString()}
                        </option>
                      );
                    })}
                  </select>
                </div>
              ) : (
                <div className="rounded-xl border border-border bg-muted/30 p-3 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-black text-foreground">{activeCustomer?.name}</p>
                    <p className="text-[13px] text-muted-foreground">{activeCustomer?.phone || 'No phone'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold uppercase text-muted-foreground">Current Net Due</p>
                    <p className="text-base font-black font-mono text-destructive">
                      Rs. {currentDue.toLocaleString()}
                    </p>
                  </div>
                </div>
              )}

              {/* Amount + Quick-Fill Pills */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-bold text-muted-foreground">Amount Received (Rs.) *</label>
                  {currentDue > 0 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setAmount(String(currentDue))}
                        className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary hover:bg-primary/20"
                      >
                        Full Due
                      </button>
                      <button
                        type="button"
                        onClick={() => setAmount(String(Math.round(currentDue / 2)))}
                        className="rounded-md border border-border bg-background px-2 py-0.5 text-xs font-bold text-foreground hover:bg-muted"
                      >
                        50%
                      </button>
                    </div>
                  )}
                </div>
                <input
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={amount}
                  onWheel={(e) => (e.target as HTMLInputElement).blur()}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Enter amount collected..."
                  className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm font-black font-mono text-foreground"
                />
                {numericAmount > 0 && (
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    Remaining balance after payment:{' '}
                    <strong className={previewRemaining > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'}>
                      Rs. {previewRemaining.toLocaleString()}
                      {previewRemaining < 0 ? ' (Advance Credit)' : previewRemaining === 0 ? ' (Settled)' : ''}
                    </strong>
                  </p>
                )}
              </div>

              {/* Payment Method Pills */}
              <div>
                <label className="mb-1.5 block text-xs font-bold text-muted-foreground">Payment Channel</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'CASH', label: 'Cash' },
                      { id: 'BANK_RAAST', label: 'Bank/Raast' },
                      { id: 'EASYPAISA', label: 'EasyPaisa' },
                      { id: 'JAZZCASH', label: 'JazzCash' },
                    ] as Array<{ id: PayMethod; label: string }>
                  ).map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setPaymentMethod(ch.id)}
                      className={`h-8 rounded-lg border text-[13px] font-bold transition-colors ${
                        paymentMethod === ch.id
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
                {paymentMethod === 'CASH' && (
                  <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                    Cash payments automatically link to the active Register Shift cash drawer (Z-Report).
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[13px] font-bold text-muted-foreground">Ref / TXN ID</label>
                  <input
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="Optional TXN / slip #"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[13px] font-bold text-muted-foreground">Notes</label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Monthly installment"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={collectMutation.isPending || !activeCustomer || numericAmount <= 0}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45"
                >
                  {collectMutation.isPending ? 'Recording...' : 'Confirm Collection'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
