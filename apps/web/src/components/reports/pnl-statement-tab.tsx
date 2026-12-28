'use client';

import {
  Crown,
  Download,
  Printer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ProfitAndLossResult } from '@/lib/resources';

type PnlStatementTabProps = {
  data: ProfitAndLossResult;
  from: string;
  to: string;
  branchLabel: string;
  isTrialPlan: boolean;
};

export function PnlStatementTab({
  data,
  from,
  to,
  branchLabel,
  isTrialPlan,
}: PnlStatementTabProps) {
  const isProfit = data.netOperatingProfit >= 0;

  const handleExportCsv = () => {
    const rows: Array<[string, string]> = [
      ['Report', 'Retail Profit & Loss (Income Statement)'],
      ['Period', `${from} to ${to}`],
      ['Branch', branchLabel],
      ['', ''],
      ['Line Item', 'Amount (PKR)'],
      ['Gross Sales Revenue', data.grossSalesRevenue.toFixed(2)],
      ['Less: Sales Discounts', (-data.salesDiscounts).toFixed(2)],
      ['Less: Customer Returns & Refunds', (-data.customerReturns).toFixed(2)],
      ['Net Sales Revenue (Excl. GST)', data.netSalesRevenue.toFixed(2)],
      ['Less: Cost of Goods Sold (COGS)', (-data.cogs).toFixed(2)],
      [`Gross Profit (${data.grossMarginPercent.toFixed(1)}%)`, data.grossProfit.toFixed(2)],
      ['', ''],
      ['Operating Expenses (OPEX)', ''],
      ...data.operatingExpensesByCategory.map(
        (cat) => [`  ${cat.category}`, (-cat.amount).toFixed(2)] as [string, string],
      ),
      ['Total Operating Expenses', (-data.totalOperatingExpenses).toFixed(2)],
      [`Net Operating Profit / Loss (${data.netMarginPercent.toFixed(1)}%)`, data.netOperatingProfit.toFixed(2)],
    ];

    const csv = rows
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dharix-pnl-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* 3-Day Trial Multi-Month Export Gate */}
      {isTrialPlan && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Crown className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="text-foreground font-semibold">
              You are previewing the live P&amp;L summary on the <strong>3-Day Free Trial</strong>. Upgrade to Basic or
              Pro to unlock historical multi-month CSV &amp; accountant exports.
            </span>
          </div>
          <Link
            href="/subscription"
            className="rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
          >
            Upgrade Plan
          </Link>
        </div>
      )}

      {/* 4 Headline Financial KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-1">
          <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
            Net Sales Revenue
          </p>
          <p className="text-xl sm:text-2xl font-black font-mono text-foreground">
            Rs. {data.netSalesRevenue.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">
            {data.invoiceCount} invoice(s) · Excl. Rs. {data.totalGstCollected.toLocaleString()} GST
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-1">
          <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
            Gross Profit &amp; Margin
          </p>
          <p className="text-xl sm:text-2xl font-black font-mono text-primary">
            Rs. {data.grossProfit.toLocaleString()}
          </p>
          <p className="text-xs font-bold text-primary">
            Gross Margin: {data.grossMarginPercent.toFixed(1)}% · COGS: Rs. {data.cogs.toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-1">
          <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
            Operating Expenses (OPEX)
          </p>
          <p className="text-xl sm:text-2xl font-black font-mono text-amber-600 dark:text-amber-400">
            Rs. {data.totalOperatingExpenses.toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">
            {data.operatingExpensesByCategory.length} expense categories · Input GST: Rs.{' '}
            {data.totalInputGst.toLocaleString()}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-xs space-y-1 ${
            isProfit
              ? 'border-emerald-500/30 bg-emerald-500/10'
              : 'border-rose-500/30 bg-rose-500/10'
          }`}
        >
          <div className="flex items-center justify-between">
            <p
              className={`text-[13px] font-bold uppercase tracking-wider ${
                isProfit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              Net Operating {isProfit ? 'Profit' : 'Loss'}
            </p>
            {isProfit ? (
              <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <TrendingDown className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            )}
          </div>
          <p
            className={`text-xl sm:text-2xl font-black font-mono ${
              isProfit ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
            }`}
          >
            {isProfit ? '' : '-'}Rs. {Math.abs(data.netOperatingProfit).toLocaleString()}
          </p>
          <p
            className={`text-xs font-bold ${
              isProfit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            Net Margin: {data.netMarginPercent.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* Standard Retail Income Statement + Responsive Trend Chart */}
      <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr]">
        {/* Income Statement Breakdown */}
        <section className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h3 className="text-sm font-black text-foreground">Standard Retail Income Statement</h3>
              <p className="text-[13px] text-muted-foreground">
                {branchLabel} · {from} to {to}
              </p>
            </div>
            <div className="flex items-center gap-1.5 print:hidden">
              <button
                type="button"
                disabled={isTrialPlan}
                onClick={handleExportCsv}
                title={isTrialPlan ? 'Upgrade from Trial to export CSV' : 'Download P&L CSV'}
                className="inline-flex items-center gap-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-[13px] font-bold text-foreground hover:bg-muted disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-[13px] font-bold text-foreground hover:bg-muted"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print</span>
              </button>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1">
              <span className="font-semibold text-foreground">Gross Sales Revenue</span>
              <span className="font-mono font-bold text-foreground">
                Rs. {data.grossSalesRevenue.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between py-1 text-muted-foreground pl-3">
              <span>Less: Sales Discounts</span>
              <span className="font-mono">-Rs. {data.salesDiscounts.toLocaleString()}</span>
            </div>
            <div className="flex justify-between py-1 text-muted-foreground pl-3">
              <span>Less: Customer Returns &amp; Refunds ({data.returnCount})</span>
              <span className="font-mono">-Rs. {data.customerReturns.toLocaleString()}</span>
            </div>

            <div className="flex justify-between py-2 border-y border-border font-black text-foreground bg-muted/30 px-2.5 rounded-lg">
              <span>= Net Sales Revenue (Excl. GST)</span>
              <span className="font-mono">Rs. {data.netSalesRevenue.toLocaleString()}</span>
            </div>

            <div className="flex justify-between py-1 text-muted-foreground pl-3">
              <span>Less: Cost of Goods Sold (COGS — Historical Cost Snapshot)</span>
              <span className="font-mono">-Rs. {data.cogs.toLocaleString()}</span>
            </div>

            <div className="flex justify-between py-2 border-y border-border font-black text-primary bg-primary/5 px-2.5 rounded-lg">
              <span>= Gross Profit ({data.grossMarginPercent.toFixed(1)}% Margin)</span>
              <span className="font-mono">Rs. {data.grossProfit.toLocaleString()}</span>
            </div>

            <div className="pt-2 space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Less: Operating Expenses (OPEX) by Category
              </p>
              {data.operatingExpensesByCategory.length === 0 ? (
                <p className="text-[13px] text-muted-foreground pl-3 italic">No operating expenses recorded</p>
              ) : (
                data.operatingExpensesByCategory.map((item) => (
                  <div key={item.category} className="flex justify-between py-0.5 pl-3 text-muted-foreground">
                    <span>{item.category}</span>
                    <span className="font-mono">-Rs. {item.amount.toLocaleString()}</span>
                  </div>
                ))
              )}
              <div className="flex justify-between py-1 border-t border-dashed border-border font-bold text-amber-700 dark:text-amber-400">
                <span>Total Operating Expenses</span>
                <span className="font-mono">-Rs. {data.totalOperatingExpenses.toLocaleString()}</span>
              </div>
            </div>

            <div
              className={`mt-3 flex justify-between items-center py-3 px-3.5 rounded-xl font-black text-sm border ${
                isProfit
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-800 dark:text-rose-200'
              }`}
            >
              <span>
                = Net Operating {isProfit ? 'Profit' : 'Loss'} ({data.netMarginPercent.toFixed(1)}%)
              </span>
              <span className="font-mono text-base">
                {isProfit ? '' : '-'}Rs. {Math.abs(data.netOperatingProfit).toLocaleString()}
              </span>
            </div>
          </div>
        </section>

        {/* Responsive P&L Trend Chart */}
        <section className="rounded-2xl border border-border bg-card p-6 shadow-xs flex flex-col">
          <div className="border-b border-border pb-3 mb-4">
            <h3 className="text-sm font-black text-foreground">Revenue, COGS, OPEX &amp; Net Profit Trend</h3>
            <p className="text-[13px] text-muted-foreground">
              Daily profitability breakdown across the selected date window
            </p>
          </div>
          {data.dailyTrend.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-16 text-xs text-muted-foreground">
              No sales or expense activity in this timeframe to chart.
            </div>
          ) : (
            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.dailyTrend} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip
                    formatter={(val: number) => `Rs. ${Number(val).toLocaleString()}`}
                    contentStyle={{ fontSize: '12px', borderRadius: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="netRevenue" name="Net Revenue" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="cogs" name="COGS" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="OPEX" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="netProfit" name="Net Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
