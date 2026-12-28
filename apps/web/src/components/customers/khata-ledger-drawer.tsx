'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  MessageCircle,
  Phone,
  Printer,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { useAuth } from '@/contexts/auth-context';
import { resources, type Customer } from '@/lib/resources';
import {
  buildKhataReminderWhatsAppMessage,
  buildWhatsAppUrl,
  loadWhatsAppSettings,
} from '@/lib/whatsapp';

type KhataLedgerDrawerProps = {
  customer: Customer | null;
  onClose: () => void;
  onCollectPayment: (customer: Customer) => void;
  storeName?: string;
  storePhone?: string | null;
  storeAddress?: string | null;
  scopeId?: string | null;
};

type LedgerRange = 'this_month' | 'last_30_days' | 'all';

export function KhataLedgerDrawer({
  customer,
  onClose,
  onCollectPayment,
  storeName = 'DHARIX RETAIL',
  storePhone,
  storeAddress,
  scopeId,
}: KhataLedgerDrawerProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSalesperson = user?.storeRole === 'SALESPERSON';
  const [drawerTab, setDrawerTab] = useState<'khata' | 'loyalty'>('khata');
  const [range, setRange] = useState<LedgerRange>('all');
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustFeedback, setAdjustFeedback] = useState<string | null>(null);
  const [statementFormat, setStatementFormat] = useState<'a4' | 'thermal'>('a4');
  const [showReminderPanel, setShowReminderPanel] = useState(false);
  const [reminderLang, setReminderLang] = useState<'bilingual' | 'english'>('bilingual');
  const [copiedReminder, setCopiedReminder] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!customer) return undefined;
    setShowReminderPanel(false);
    setReminderLang(loadWhatsAppSettings(scopeId).defaultReminderLang);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [customer, scopeId, onClose]);

  const ledgerQuery = useQuery({
    queryKey: ['customer-ledger-entries', customer?.id, range],
    queryFn: () => resources.ledger(customer!.id, 1, range),
    enabled: Boolean(customer?.id),
  });

  const loyaltyQuery = useQuery({
    queryKey: ['customer-loyalty-detail', customer?.id],
    queryFn: () => resources.customerLoyalty(customer!.id),
    enabled: Boolean(customer?.id),
  });

  const adjustPointsMutation = useMutation({
    mutationFn: () =>
      resources.adjustCustomerLoyalty(customer!.id, {
        pointsDelta: Number(adjustDelta),
        notes: adjustNote.trim() || 'Manager points adjustment',
      }),
    onSuccess: () => {
      setAdjustDelta('');
      setAdjustNote('');
      setAdjustFeedback('Loyalty points updated.');
      queryClient.invalidateQueries({ queryKey: ['customer-loyalty-detail', customer?.id] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['loyalty-summary'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setAdjustFeedback(msg || 'Failed to adjust points.');
    },
  });

  if (!customer) return null;

  const balance = Number(customer.currentBalance ?? customer.outstandingBalance ?? 0);
  const creditLimit =
    customer.creditLimit !== null && customer.creditLimit !== undefined ? Number(customer.creditLimit) : 0;
  const isOverLimit = creditLimit > 0 && balance > creditLimit;
  const limitPct = creditLimit > 0 ? Math.min(100, Math.max(0, Math.round((balance / creditLimit) * 100))) : 0;

  const entries = ledgerQuery.data?.items ?? [];
  const lastActivityDate = entries[0]?.createdAt
    ? new Date(entries[0].createdAt).toLocaleDateString()
    : customer.lastPaymentDate
      ? new Date(customer.lastPaymentDate).toLocaleDateString()
      : null;

  const reminderMessage = buildKhataReminderWhatsAppMessage({
    storeName,
    storePhone,
    customerName: customer.name,
    currentBalance: balance,
    lastActivityDate,
    language: reminderLang,
    settings: loadWhatsAppSettings(scopeId),
  });

  const handlePrintStatement = (mode: 'a4' | 'thermal') => {
    setStatementFormat(mode);
    const existingStyle = document.getElementById('dharix-label-page-style');
    if (existingStyle) existingStyle.remove();
    const styleEl = document.createElement('style');
    styleEl.id = 'dharix-label-page-style';
    styleEl.textContent =
      mode === 'thermal'
        ? `@media print { @page { size: 80mm auto; margin: 0mm; } }`
        : `@media print { @page { size: A4 portrait; margin: 12mm; } }`;
    document.head.appendChild(styleEl);
    document.body.classList.add('dharix-printing-labels');

    const cleanup = () => {
      document.body.classList.remove('dharix-printing-labels');
      const el = document.getElementById('dharix-label-page-style');
      if (el) el.remove();
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => window.print(), 80);
    setTimeout(cleanup, 60000);
  };

  const entryBadge = (entryType?: string, type?: string) => {
    const code = (entryType || type || '').toUpperCase();
    if (code.includes('PAYMENT')) {
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20';
    }
    if (code.includes('RETURN')) {
      return 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20';
    }
    if (code.includes('PARTIAL')) {
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20';
    }
    return 'bg-destructive/10 text-destructive border-destructive/20';
  };

  const printPortal = mounted
    ? createPortal(
        <div id="dharix-label-print-sheet" className="hidden" aria-hidden="true">
          {statementFormat === 'thermal' ? (
            <div
              className="bg-white text-black font-mono text-xs leading-snug"
              style={{ width: '76mm', padding: '3mm', margin: '0 auto' }}
            >
              <div className="text-center border-b border-dashed border-black pb-2 mb-2">
                <p className="text-xs font-black uppercase">{storeName}</p>
                {storePhone && <p>Tel: {storePhone}</p>}
                <p className="font-black mt-1">KHATA MINI-STATEMENT</p>
              </div>
              <div className="space-y-0.5 border-b border-dashed border-black pb-2 mb-2">
                <p className="font-bold">Customer: {customer.name}</p>
                {customer.phone && <p>Phone: {customer.phone}</p>}
                <p>Printed: {new Date().toLocaleString()}</p>
              </div>
              <div className="space-y-1.5 border-b border-dashed border-black pb-2 mb-2">
                {entries.slice(0, 20).map((e) => (
                  <div key={e.id} className="border-b border-dotted border-slate-300 pb-1">
                    <div className="flex justify-between">
                      <span>{new Date(e.createdAt).toLocaleDateString()}</span>
                      <span className="font-bold">{e.referenceNumber || e.entryType}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>
                        {(e.debitAmount ?? 0) > 0
                          ? `+Dr Rs.${(e.debitAmount ?? 0).toLocaleString()}`
                          : `-Cr Rs.${(e.creditAmount ?? 0).toLocaleString()}`}
                      </span>
                      <span className="font-bold">Bal: Rs.{Number(e.runningBalance ?? e.balanceAfter).toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-xs font-black">
                <span>NET DUE BALANCE:</span>
                <span>Rs. {balance.toLocaleString()}</span>
              </div>
            </div>
          ) : (
            <div className="bg-white text-black p-6 space-y-5 text-xs" style={{ width: '100%' }}>
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
                <div>
                  <h1 className="text-xl font-black uppercase">{storeName}</h1>
                  {storeAddress && <p className="text-slate-600">{storeAddress}</p>}
                  {storePhone && <p className="text-slate-600">Tel: {storePhone}</p>}
                </div>
                <div className="text-right">
                  <h2 className="text-base font-black uppercase tracking-wider">Customer Khata Statement</h2>
                  <p className="text-slate-600 mt-0.5">Generated: {new Date().toLocaleString()}</p>
                  <p className="text-slate-600">Period: {range.replace(/_/g, ' ').toUpperCase()}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-300 p-3">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-600">Account Holder</p>
                  <p className="text-sm font-black">{customer.name}</p>
                  {customer.phone && <p>Phone / WhatsApp: {customer.phone}</p>}
                  {customer.address && <p className="text-slate-600">{customer.address}</p>}
                </div>
                <div className="text-right space-y-1">
                  <p>
                    Opening Balance:{' '}
                    <strong className="font-mono">
                      Rs. {Number(ledgerQuery.data?.openingBalanceForPeriod ?? 0).toLocaleString()}
                    </strong>
                  </p>
                  <p>
                    Total Debits (+Due):{' '}
                    <strong className="font-mono">
                      Rs. {Number(ledgerQuery.data?.periodDebits ?? 0).toLocaleString()}
                    </strong>
                  </p>
                  <p>
                    Total Credits (-Paid):{' '}
                    <strong className="font-mono">
                      Rs. {Number(ledgerQuery.data?.periodCredits ?? 0).toLocaleString()}
                    </strong>
                  </p>
                  <p className="text-sm font-black border-t border-slate-300 pt-1">
                    Closing Net Due: Rs. {balance.toLocaleString()}
                  </p>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-y border-slate-900 bg-slate-100 uppercase text-xs font-bold">
                    <th className="py-2 px-2">Date</th>
                    <th className="py-2 px-2">Type</th>
                    <th className="py-2 px-2">Reference #</th>
                    <th className="py-2 px-2">Notes</th>
                    <th className="py-2 px-2 text-right">Debit (+Due)</th>
                    <th className="py-2 px-2 text-right">Credit (-Paid)</th>
                    <th className="py-2 px-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {entries.map((e) => (
                    <tr key={e.id}>
                      <td className="py-2 px-2">{new Date(e.createdAt).toLocaleDateString()}</td>
                      <td className="py-2 px-2 font-semibold">{(e.entryType || e.type).replace(/_/g, ' ')}</td>
                      <td className="py-2 px-2 font-mono">{e.referenceNumber || '—'}</td>
                      <td className="py-2 px-2 text-slate-600">{e.notes || '—'}</td>
                      <td className="py-2 px-2 text-right font-mono">
                        {(e.debitAmount ?? 0) > 0 ? `Rs. ${(e.debitAmount ?? 0).toLocaleString()}` : '—'}
                      </td>
                      <td className="py-2 px-2 text-right font-mono">
                        {(e.creditAmount ?? 0) > 0 ? `Rs. ${(e.creditAmount ?? 0).toLocaleString()}` : '—'}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold">
                        Rs. {Number(e.runningBalance ?? e.balanceAfter).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="pt-10 grid grid-cols-2 gap-12 text-center text-[13px]">
                <div className="border-t border-slate-500 pt-1">Customer Signature</div>
                <div className="border-t border-slate-500 pt-1">Authorized Store Signature</div>
              </div>
            </div>
          )}
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      {printPortal}
      <div
        className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs print:hidden"
        onClick={onClose}
      >
        <div
          className="w-full max-w-3xl h-full flex flex-col border-l border-border bg-card shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drawer Header */}
          <div className="border-b border-border px-5 py-4 bg-muted/30 shrink-0 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-black text-foreground">{customer.name}</h3>
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-black uppercase text-primary">
                    {customer.customerType || 'KHATA'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/10 px-2 py-0.5 text-xs font-black uppercase text-amber-800 dark:text-amber-300">
                    <Award className="h-3 w-3" />
                    <span>
                      {loyaltyQuery.data?.customer.loyaltyTier || customer.loyaltyTier || 'BRONZE'} ·{' '}
                      {(
                        loyaltyQuery.data?.customer.loyaltyPointsBalance ??
                        customer.loyaltyPointsBalance ??
                        0
                      ).toLocaleString()}{' '}
                      pts
                    </span>
                  </span>
                  {isOverLimit && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-black text-destructive">
                      <AlertTriangle className="h-3 w-3" />
                      Over Credit Limit
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {customer.phone && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Phone className="h-3 w-3" />
                      {customer.phone}
                    </span>
                  )}
                  {customer.lastPaymentDate && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      Last Paid: {new Date(customer.lastPaymentDate).toLocaleDateString()}
                    </span>
                  )}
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

            {/* Net Due + Credit Limit Bar */}
            <div className="rounded-xl border border-border bg-card p-3.5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Current Net Due
                </p>
                <p
                  className={`text-2xl font-black font-mono ${
                    balance > 0 ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  Rs. {balance.toLocaleString()}
                </p>
              </div>
              {creditLimit > 0 && (
                <div className="flex-1 min-w-[200px] max-w-xs space-y-1">
                  <div className="flex justify-between text-[13px] font-bold">
                    <span className="text-muted-foreground">Credit Limit Usage</span>
                    <span className={isOverLimit ? 'text-destructive' : 'text-foreground'}>
                      Rs. {Math.max(0, balance).toLocaleString()} / Rs. {creditLimit.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full transition-all ${
                        isOverLimit ? 'bg-destructive' : limitPct > 80 ? 'bg-amber-500' : 'bg-primary'
                      }`}
                      style={{ width: `${limitPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onCollectPayment(customer)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
              >
                <CreditCard className="h-3.5 w-3.5" />
                <span>Receive Khata Payment</span>
              </button>
              <button
                type="button"
                onClick={() => setShowReminderPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp Reminder</span>
              </button>
              <ExportToolbar
                compact
                reportTitle={`Khata Statement — ${customer.name}`}
                filePrefix={`Khata_Statement_${customer.name.replace(/[^A-Za-z0-9]+/g, '_')}`}
                dateRangeLabel={`Period: ${range.replace(/_/g, ' ').toUpperCase()}`}
                columns={[
                  { key: 'date', label: 'Date' },
                  { key: 'type', label: 'Entry Type' },
                  { key: 'ref', label: 'Reference #' },
                  { key: 'debit', label: 'Debit (+Due)', align: 'right' },
                  { key: 'credit', label: 'Credit (-Paid)', align: 'right' },
                  { key: 'runningBalance', label: 'Running Balance (Rs.)', align: 'right' },
                ]}
                rows={entries.map((entry) => ({
                  date: new Date(entry.createdAt).toLocaleString(),
                  type: entry.entryType || entry.type,
                  ref: entry.referenceNumber || '—',
                  debit: Number(entry.debitAmount ?? 0),
                  credit: Number(entry.creditAmount ?? 0),
                  runningBalance: Number(entry.runningBalance ?? entry.balanceAfter ?? 0),
                }))}
                summaryKpis={[
                  { label: 'Customer', value: customer.name },
                  { label: 'Phone', value: customer.phone || '—' },
                  { label: 'Current Net Due', value: `Rs. ${balance.toLocaleString()}` },
                ]}
              />
              <button
                type="button"
                onClick={() => handlePrintStatement('a4')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print A4 Statement</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintStatement('thermal')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Thermal Mini-Statement</span>
              </button>
            </div>
          </div>

          {/* Collapsible WhatsApp Reminder Preview */}
          {showReminderPanel && (
            <div className="border-b border-border bg-emerald-500/5 px-5 py-3.5 space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black text-foreground">
                  WhatsApp Payment Reminder Preview ({customer.whatsappNumber || customer.phone || 'Pick contact'})
                </span>
                <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setReminderLang('bilingual')}
                    className={`rounded-md px-2.5 py-1 ${
                      reminderLang === 'bilingual'
                        ? 'bg-emerald-600 text-white'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Urdu / English
                  </button>
                  <button
                    type="button"
                    onClick={() => setReminderLang('english')}
                    className={`rounded-md px-2.5 py-1 ${
                      reminderLang === 'english'
                        ? 'bg-emerald-600 text-white'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>
              <pre className="whitespace-pre-wrap rounded-xl border border-border bg-card p-3 font-sans text-xs text-foreground">
                {reminderMessage}
              </pre>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(reminderMessage);
                    setCopiedReminder(true);
                    setTimeout(() => setCopiedReminder(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted"
                >
                  {copiedReminder ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedReminder ? 'Copied!' : 'Copy Message'}</span>
                </button>
                <a
                  href={buildWhatsAppUrl(customer.whatsappNumber || customer.phone, reminderMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Open in WhatsApp</span>
                </a>
              </div>
            </div>
          )}

          {/* Drawer Mode Tabs: Khata Credit Ledger vs. Loyalty Points */}
          <div className="border-b border-border px-5 py-2 flex items-center gap-2 bg-muted/20 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerTab('khata')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                drawerTab === 'khata'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              Khata Credit Ledger
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('loyalty')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                drawerTab === 'loyalty'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              <span>
                Loyalty Points (
                {(
                  loyaltyQuery.data?.customer.loyaltyPointsBalance ??
                  customer.loyaltyPointsBalance ??
                  0
                ).toLocaleString()}
                )
              </span>
            </button>
          </div>

          {drawerTab === 'loyalty' ? (
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="rounded-2xl border border-amber-400/40 bg-amber-500/5 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase text-amber-800 dark:text-amber-300">
                    Loyalty Tier: {loyaltyQuery.data?.customer.loyaltyTier || customer.loyaltyTier || 'BRONZE'}
                  </p>
                  <p className="text-2xl font-black font-mono text-foreground">
                    {(loyaltyQuery.data?.customer.loyaltyPointsBalance ?? 0).toLocaleString()} pts
                  </p>
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    Redeemable Value: Rs. {(loyaltyQuery.data?.redeemValuePkr ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="text-right text-[13px] text-muted-foreground">
                  <p>
                    Lifetime Earned:{' '}
                    <strong className="font-mono text-foreground">
                      {(loyaltyQuery.data?.customer.lifetimePointsEarned ?? 0).toLocaleString()} pts
                    </strong>
                  </p>
                  <p>
                    Min to Redeem: <strong>{loyaltyQuery.data?.config.minPointsToRedeem ?? 50} pts</strong>
                  </p>
                </div>
              </div>

              {!isSalesperson && (
                <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2">
                  <p className="text-[13px] font-black uppercase text-muted-foreground">
                    Manager Manual Points Adjustment
                  </p>
                  {adjustFeedback && <p className="text-[13px] font-bold text-primary">{adjustFeedback}</p>}
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="number"
                      value={adjustDelta}
                      onChange={(e) => setAdjustDelta(e.target.value)}
                      placeholder="+100 or -50"
                      className="h-8 w-28 rounded-lg border border-border bg-background px-2.5 font-mono text-xs font-bold"
                    />
                    <input
                      value={adjustNote}
                      onChange={(e) => setAdjustNote(e.target.value)}
                      placeholder="Reason (e.g. Goodwill bonus)"
                      className="h-8 flex-1 min-w-[160px] rounded-lg border border-border bg-background px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!adjustDelta || Number(adjustDelta) === 0 || adjustPointsMutation.isPending}
                      onClick={() => adjustPointsMutation.mutate()}
                      className="h-8 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[13px] font-black uppercase text-muted-foreground">
                  Chronological Points History
                </p>
                {loyaltyQuery.isLoading ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">Loading loyalty ledger...</p>
                ) : (loyaltyQuery.data?.entries ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">No loyalty points activity yet.</p>
                ) : (
                  (loyaltyQuery.data?.entries ?? []).map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-border bg-background p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="inline-block rounded-full bg-muted px-2 py-0.5 text-xs font-black uppercase">
                          {entry.entryType.replace(/_/g, ' ')}
                        </span>
                        {entry.notes && <p className="mt-1 text-[13px] text-foreground">{entry.notes}</p>}
                        <p className="text-xs text-muted-foreground">
                          {new Date(entry.createdAt).toLocaleString()}
                          {entry.store ? ` · ${entry.store.name}` : ''}
                        </p>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <p
                          className={`text-sm font-black ${
                            entry.pointsDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {entry.pointsDelta >= 0 ? `+${entry.pointsDelta}` : entry.pointsDelta} pts
                        </p>
                        <p className="text-xs text-muted-foreground">Bal: {entry.balanceAfter} pts</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
          <>
          {/* Filter Bar */}
          <div className="border-b border-border px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-card shrink-0">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'this_month', label: 'This Month' },
                  { id: 'last_30_days', label: 'Last 30 Days' },
                  { id: 'all', label: 'All Time' },
                ] as Array<{ id: LedgerRange; label: string }>
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={`rounded-lg px-2.5 py-1 text-[13px] font-bold transition-colors ${
                    range === r.id
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-background text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div className="text-[13px] text-muted-foreground">
              Debits: <strong className="text-destructive font-mono">Rs. {Number(ledgerQuery.data?.periodDebits ?? 0).toLocaleString()}</strong> ·
              Credits: <strong className="text-emerald-600 font-mono">Rs. {Number(ledgerQuery.data?.periodCredits ?? 0).toLocaleString()}</strong>
            </div>
          </div>

          {/* Chronological Statement Table */}
          <div className="flex-1 overflow-y-auto">
            {ledgerQuery.isLoading ? (
              <div className="p-10 text-center text-xs text-muted-foreground">Loading Khata ledger...</div>
            ) : entries.length === 0 ? (
              <div className="p-10 text-center text-xs text-muted-foreground">
                No ledger entries recorded for this period.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-xs font-bold uppercase text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-2.5 px-4">Date &amp; Branch</th>
                    <th className="py-2.5 px-3">Type &amp; Ref #</th>
                    <th className="py-2.5 px-3 text-right">Debit (+Due)</th>
                    <th className="py-2.5 px-3 text-right">Credit (-Paid)</th>
                    <th className="py-2.5 px-4 text-right">Running Bal.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {entries.map((entry) => {
                    const isSaleLink =
                      Boolean(entry.referenceId) &&
                      (entry.entryType === 'CREDIT_SALE' ||
                        entry.entryType === 'PARTIAL_SALE_BALANCE' ||
                        entry.type === 'invoice');
                    return (
                      <tr key={entry.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-foreground">
                            {new Date(entry.createdAt).toLocaleDateString()}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {new Date(entry.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {entry.store ? ` · ${entry.store.name}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 text-xs font-black uppercase ${entryBadge(
                                entry.entryType,
                                entry.type,
                              )}`}
                            >
                              {(entry.entryType || entry.type).replace(/_/g, ' ')}
                            </span>
                            {isSaleLink ? (
                              <Link
                                href={`/sales/${entry.referenceId}/receipt`}
                                className="inline-flex items-center gap-0.5 font-mono font-bold text-primary hover:underline text-[13px]"
                              >
                                <span>{entry.referenceNumber || 'Invoice'}</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </Link>
                            ) : (
                              entry.referenceNumber && (
                                <span className="font-mono font-bold text-foreground text-[13px]">
                                  {entry.referenceNumber}
                                </span>
                              )
                            )}
                          </div>
                          {(entry.notes || entry.paymentMethod) && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {entry.paymentMethod ? `[${entry.paymentMethod.replace('_', ' ')}] ` : ''}
                              {entry.notes || ''}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-destructive">
                          {(entry.debitAmount ?? 0) > 0
                            ? `+Rs. ${(entry.debitAmount ?? 0).toLocaleString()}`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {(entry.creditAmount ?? 0) > 0
                            ? `-Rs. ${(entry.creditAmount ?? 0).toLocaleString()}`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-black text-foreground">
                          Rs. {Number(entry.runningBalance ?? entry.balanceAfter).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          </>
          )}
        </div>
      </div>
    </>
  );
}
