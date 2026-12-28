'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Building, Check, Copy, CreditCard, MessageCircle, Printer, Receipt, RotateCw, Send, Smartphone, Wallet, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { resources, type SystemNotificationRecord } from '@/lib/resources';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

type TodaySalesDrawerProps = {
  isOpen: boolean;
  onClose: () => void;
  storeName?: string;
  onOpenCloseShift?: () => void;
  onOpenCollectKhata?: () => void;
};

export function TodaySalesDrawer({
  isOpen,
  onClose,
  storeName,
  onOpenCloseShift,
  onOpenCollectKhata,
}: TodaySalesDrawerProps) {
  const queryClient = useQueryClient();
  const [closingAlert, setClosingAlert] = useState<SystemNotificationRecord | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const query = useQuery({
    queryKey: ['pos-today-summary'],
    queryFn: resources.todaySalesSummary,
    enabled: isOpen,
    refetchInterval: isOpen ? 30000 : false,
  });

  const prefQuery = useQuery({
    queryKey: ['notification-preferences-drawer'],
    queryFn: () => resources.notificationPreferences(),
    enabled: isOpen,
  });

  const sendClosingMutation = useMutation({
    mutationFn: () => resources.sendDailyClosingNow(),
    onSuccess: (notif) => {
      setClosingAlert(notif);
      queryClient.invalidateQueries({ queryKey: ['system-notifications'] });
    },
  });

  if (!isOpen) return null;

  const data = query.data;
  const breakdown = data?.paymentBreakdown;

  const paymentRows = [
    { label: 'Cash in Drawer', value: breakdown?.cash ?? 0, icon: Banknote, accent: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Card (POS Terminal)', value: breakdown?.card ?? 0, icon: CreditCard, accent: 'text-blue-600 dark:text-blue-400' },
    { label: 'Bank / Raast', value: breakdown?.bank ?? 0, icon: Building, accent: 'text-blue-600 dark:text-blue-400' },
    { label: 'EasyPaisa', value: breakdown?.easypaisa ?? 0, icon: Smartphone, accent: 'text-teal-600 dark:text-teal-400' },
    { label: 'JazzCash', value: breakdown?.jazzcash ?? 0, icon: Smartphone, accent: 'text-rose-600 dark:text-rose-400' },
    { label: 'Khata Credit (Udhaar)', value: breakdown?.credit ?? 0, icon: Wallet, accent: 'text-amber-600 dark:text-amber-400' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Receipt className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Today&apos;s Sales (Mid-Day Live)</h3>
              <p className="text-[13px] text-muted-foreground">
                {storeName ?? 'Active Store'} · Asia/Karachi
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {onOpenCollectKhata && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCollectKhata();
                }}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-[13px] font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white transition-colors"
              >
                <span>Collect Khata</span>
              </button>
            )}
            {onOpenCloseShift && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCloseShift();
                }}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-primary/40 bg-primary/10 text-[13px] font-bold text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
              >
                <span>Close Shift</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => query.refetch()}
              title="Refresh today's metrics"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <RotateCw className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin text-primary' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Today's Sales drawer"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {query.isLoading ? (
            <div className="py-16 text-center text-xs text-muted-foreground">Loading live store sales...</div>
          ) : query.isError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs font-semibold text-destructive">
              Could not load today&apos;s sales summary. Ensure you have Manager or Owner permissions.
            </div>
          ) : (
            <>
              {/* Compact Export Bar + On-Demand Owner Daily Closing Trigger */}
              <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Export &amp; Owner Summary
                  </span>
                  <ExportToolbar
                    compact
                    reportTitle="Today's Mid-Day Sales Report"
                    filePrefix="Daily_Sales_Report"
                    dateRangeLabel={new Date().toLocaleDateString()}
                    columns={[
                      { key: 'saleNumber', label: 'Invoice #' },
                      { key: 'time', label: 'Time' },
                    { key: 'customer', label: 'Customer' },
                    { key: 'cashier', label: 'Cashier' },
                    { key: 'discount', label: 'Discount', align: 'right' },
                    { key: 'tax', label: 'GST', align: 'right' },
                    { key: 'total', label: 'Net Total (Rs.)', align: 'right' },
                    { key: 'method', label: 'Method' },
                  ]}
                  rows={(data?.invoices ?? []).map((inv) => ({
                    saleNumber: inv.saleNumber,
                    time: new Date(inv.createdAt).toLocaleTimeString(),
                    customer: inv.customerName,
                    cashier: inv.cashierName,
                    discount: inv.discount,
                    tax: inv.taxAmount,
                    total: inv.total,
                    method: inv.paymentMethod.toUpperCase(),
                  }))}
                    summaryKpis={[
                      { label: 'Gross Sales', value: `Rs. ${(data?.grossSales ?? 0).toLocaleString()}` },
                      { label: 'Net Revenue', value: `Rs. ${(data?.netRevenue ?? 0).toLocaleString()}` },
                      { label: 'Invoices', value: String(data?.invoiceCount ?? 0) },
                      { label: 'Total GST', value: `Rs. ${(data?.totalGstCollected ?? 0).toLocaleString()}` },
                    ]}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/60">
                  <button
                    type="button"
                    disabled={sendClosingMutation.isPending}
                    onClick={() => sendClosingMutation.mutate()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 text-[13px] font-bold text-primary-foreground hover:opacity-95 disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" />
                    <span>{sendClosingMutation.isPending ? 'Generating...' : "Send Today's Closing Summary Now"}</span>
                  </button>
                  {closingAlert?.formattedWhatsAppText && (
                    <>
                      <a
                        href={buildWhatsAppUrl(
                          prefQuery.data?.ownerWhatsAppNumber || '',
                          closingAlert.formattedWhatsAppText,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[13px] font-bold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3 w-3" />
                        <span>WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(closingAlert.formattedWhatsAppText || '');
                          setCopiedSummary(true);
                          setTimeout(() => setCopiedSummary(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1.5 text-[13px] font-bold"
                      >
                        {copiedSummary ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* 4 Live KPI Cards */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-border bg-muted/30 p-3">
                  <p className="text-xs font-bold uppercase text-muted-foreground">Total Gross Sales</p>
                  <p className="mt-1 text-base font-black text-foreground font-mono">
                    Rs. {Number(data?.grossSales ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
                  <p className="text-xs font-bold uppercase text-primary">Net Revenue</p>
                  <p className="mt-1 text-base font-black text-primary font-mono">
                    Rs. {Number(data?.netRevenue ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/30 p-3">
                  <p className="text-xs font-bold uppercase text-muted-foreground">Invoices Count</p>
                  <p className="mt-1 text-base font-black text-foreground">
                    {data?.invoiceCount ?? 0} Bills
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/30 p-3">
                  <p className="text-xs font-bold uppercase text-muted-foreground">Total GST Collected</p>
                  <p className="mt-1 text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">
                    Rs. {Number(data?.totalGstCollected ?? 0).toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Payment Method Breakdown */}
              <div className="rounded-xl border border-border bg-background p-3.5 space-y-2">
                <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground pb-1 border-b border-border">
                  Payment Method Breakdown
                </p>
                <div className="space-y-1.5">
                  {paymentRows.map((row) => {
                    const Icon = row.icon;
                    return (
                      <div key={row.label} className="flex items-center justify-between text-xs py-1">
                        <span className="flex items-center gap-2 text-muted-foreground font-medium">
                          <Icon className={`h-3.5 w-3.5 ${row.accent}`} />
                          <span>{row.label}</span>
                        </span>
                        <span className="font-mono font-bold text-foreground">
                          Rs. {Number(row.value).toLocaleString()}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Today's Completed Invoices List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                    Today&apos;s Completed Invoices ({data?.invoices.length ?? 0})
                  </p>
                  <Link href="/sales" className="text-[13px] font-bold text-primary hover:underline">
                    Full History →
                  </Link>
                </div>

                {(data?.invoices ?? []).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                    No invoices completed for this store today yet.
                  </div>
                ) : (
                  <div className="divide-y divide-border rounded-xl border border-border bg-background overflow-hidden">
                    {(data?.invoices ?? []).map((inv) => (
                      <div key={inv.id} className="flex items-center justify-between gap-3 p-3 hover:bg-muted/30 transition-colors">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs font-bold text-foreground">{inv.saleNumber}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {inv.customerName} · {inv.cashierName} ·{' '}
                            {new Date(inv.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <p className="font-mono text-xs font-black text-foreground">
                              Rs. {Number(inv.total).toLocaleString()}
                            </p>
                            <p className="text-xs uppercase font-bold text-muted-foreground">{inv.paymentMethod}</p>
                          </div>
                          <Link
                            href={`/sales/${inv.id}/receipt`}
                            title="Reprint thermal receipt"
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-xs font-bold text-foreground hover:border-primary hover:text-primary transition-colors"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Reprint</span>
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
