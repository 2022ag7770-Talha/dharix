'use client';

import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { FbrGstSummaryResult } from '@/lib/resources';

type FbrGstSummaryTabProps = {
  data: FbrGstSummaryResult;
  from: string;
  to: string;
  branchLabel: string;
  isTrialPlan: boolean;
};

export function FbrGstSummaryTab({
  data,
  from,
  to,
  branchLabel,
  isTrialPlan,
}: FbrGstSummaryTabProps) {
  const { totals, slabs, businessTaxProfile, invoices } = data;

  const downloadCsv = (filename: string, rows: Array<Array<string | number>>) => {
    const csv = rows
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSlabSummary = () => {
    downloadCsv(`dharix-fbr-gst-summary-${from}-to-${to}.csv`, [
      ['FBR / GST Monthly Tax Summary', `${from} to ${to}`, branchLabel],
      [
        'Business',
        businessTaxProfile?.name ?? '',
        `NTN: ${businessTaxProfile?.ntn ?? 'N/A'}`,
        `STRN: ${businessTaxProfile?.strn ?? 'N/A'}`,
        `FBR POS ID: ${businessTaxProfile?.fbrPosId ?? 'N/A'}`,
      ],
      [],
      [
        'Tax Slab',
        'Invoice Count',
        'Taxable Sales Value (Rs.)',
        'Output GST Collected (Rs.)',
        'Returned Taxable Value (Rs.)',
        'GST Reversed on Returns (Rs.)',
        'Net Taxable Sales (Rs.)',
        'Net Output GST Payable (Rs.)',
      ],
      ...slabs.map((s) => [
        s.slabLabel,
        s.invoiceCount,
        s.taxableSalesValue.toFixed(2),
        s.outputGstCollected.toFixed(2),
        s.returnedTaxableValue.toFixed(2),
        s.gstReversedOnReturns.toFixed(2),
        s.netTaxableSales.toFixed(2),
        s.netOutputGst.toFixed(2),
      ]),
      [],
      ['Net Output GST (Rs.)', totals.netOutputGst.toFixed(2)],
      ['Less: Input GST Claimable on Expenses (Rs.)', totals.inputGstClaimable.toFixed(2)],
      ['Net FBR GST Payable (Rs.)', totals.netFbrGstPayable.toFixed(2)],
    ]);
  };

  const handleExportAnnexC = () => {
    downloadCsv(`dharix-fbr-annex-c-invoices-${from}-to-${to}.csv`, [
      [
        'Invoice #',
        'FBR Fiscal Invoice #',
        'Date',
        'Customer',
        'Taxable Value (Rs.)',
        'GST Rate (%)',
        'Output GST (Rs.)',
        'Grand Total (Rs.)',
        'FBR Sync Status',
      ],
      ...invoices.map((inv) => [
        inv.saleNumber,
        inv.fbrInvoiceNumber ?? '',
        new Date(inv.date).toISOString().slice(0, 10),
        inv.customerName,
        inv.taxableValue.toFixed(2),
        inv.taxRate,
        inv.taxAmount.toFixed(2),
        inv.total.toFixed(2),
        inv.fbrSyncStatus,
      ]),
    ]);
  };

  return (
    <div className="space-y-6">
      {/* Business FBR Identity Strip + Export Actions */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-foreground">
              FBR / Sales Tax Act Monthly Filing Summary — {businessTaxProfile?.name ?? 'Retail Store'}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">
              NTN: {businessTaxProfile?.ntn || 'Not configured'} · STRN: {businessTaxProfile?.strn || 'Not configured'} ·
              FBR POS ID: {businessTaxProfile?.fbrPosId || 'Sandbox'}
            </p>
            <p className="text-[13px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1 inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                {data.fbrFiscalizedCount} Fiscalized Invoice(s) · {data.fbrPendingRetryCount} Pending Retry
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            disabled={isTrialPlan}
            onClick={handleExportSlabSummary}
            title={isTrialPlan ? 'Upgrade from 3-day Trial to export tax filings' : 'Download GST Slab CSV'}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export GST Summary CSV</span>
          </button>
          <button
            type="button"
            disabled={isTrialPlan || invoices.length === 0}
            onClick={handleExportAnnexC}
            title={isTrialPlan ? 'Upgrade from 3-day Trial to export Annex-C invoices' : 'Download Annex-C Invoice CSV'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-45"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            <span>Export Annex-C Invoices</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold text-foreground hover:bg-muted"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* 4 Tax Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-1">
          <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
            Net Taxable Sales
          </p>
          <p className="text-xl font-black font-mono text-foreground">
            Rs. {totals.totalTaxableSales.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">After discounts &amp; customer returns</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-1">
          <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
            Net Output GST Collected
          </p>
          <p className="text-xl font-black font-mono text-primary">
            Rs. {totals.netOutputGst.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">
            Gross Rs. {totals.totalOutputGst.toLocaleString()} − Rev. Rs. {totals.totalGstReversed.toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 shadow-xs space-y-1">
          <p className="text-[13px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Input GST Claimable
          </p>
          <p className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-300">
            Rs. {totals.inputGstClaimable.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">Tax paid on utilities &amp; business bills</p>
        </div>

        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 shadow-xs space-y-1">
          <p className="text-[13px] font-bold uppercase tracking-wider text-primary">
            Net FBR GST Payable
          </p>
          <p className="text-xl font-black font-mono text-primary">
            Rs. {totals.netFbrGstPayable.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">Net Output GST − Input GST Claimable</p>
        </div>
      </div>

      {/* Tax Slab Breakdown Table */}
      <section className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
        <div className="border-b border-border px-5 py-3.5">
          <h3 className="text-sm font-black text-foreground">GST Tax Slab Breakdown</h3>
          <p className="text-[13px] text-muted-foreground">
            Grouped by configured GST rate ({branchLabel} · {from} to {to})
          </p>
        </div>

        {slabs.length === 0 ? (
          <div className="p-10 text-center text-xs text-muted-foreground">
            No sales recorded for GST summary in this period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-xs font-bold uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-3 px-4">Tax Slab (%)</th>
                  <th className="py-3 px-3 text-center">Invoices</th>
                  <th className="py-3 px-3 text-right">Taxable Sales (Rs.)</th>
                  <th className="py-3 px-3 text-right">Output GST (Rs.)</th>
                  <th className="py-3 px-3 text-right">Returned Taxable</th>
                  <th className="py-3 px-3 text-right">GST Reversed</th>
                  <th className="py-3 px-3 text-right">Net Taxable</th>
                  <th className="py-3 px-4 text-right">Net Output GST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {slabs.map((slab) => (
                  <tr key={slab.taxRate} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-4 font-bold text-foreground">{slab.slabLabel}</td>
                    <td className="py-3 px-3 text-center font-mono">{slab.invoiceCount}</td>
                    <td className="py-3 px-3 text-right font-mono">
                      Rs. {slab.taxableSalesValue.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-foreground">
                      Rs. {slab.outputGstCollected.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-muted-foreground">
                      Rs. {slab.returnedTaxableValue.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-amber-600 dark:text-amber-400">
                      -Rs. {slab.gstReversedOnReturns.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold">
                      Rs. {slab.netTaxableSales.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-primary">
                      Rs. {slab.netOutputGst.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-muted/40 border-t-2 border-border font-black text-foreground">
                <tr>
                  <td className="py-3 px-4">Grand Total</td>
                  <td className="py-3 px-3 text-center font-mono">{invoices.length}</td>
                  <td className="py-3 px-3 text-right font-mono">
                    Rs. {slabs.reduce((s, r) => s + r.taxableSalesValue, 0).toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right font-mono">
                    Rs. {totals.totalOutputGst.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right font-mono">
                    Rs. {slabs.reduce((s, r) => s + r.returnedTaxableValue, 0).toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-amber-600 dark:text-amber-400">
                    -Rs. {totals.totalGstReversed.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right font-mono">
                    Rs. {totals.totalTaxableSales.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-primary">
                    Rs. {totals.netOutputGst.toLocaleString()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
