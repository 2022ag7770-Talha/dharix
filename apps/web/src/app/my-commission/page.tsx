'use client';

import { useQuery } from '@tanstack/react-query';
import { Award, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { resources } from '@/lib/resources';

export default function MyCommissionPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const summaryQuery = useQuery({
    queryKey: ['my-employee-summary', month],
    queryFn: () => resources.myEmployeeSummary(month),
  });

  if (summaryQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading your personal sales & commission summary..." />
      </PageContainer>
    );
  }

  if (summaryQuery.isError || !summaryQuery.data) {
    return (
      <PageContainer>
        <ErrorState description="Unable to load your personal commission ledger." />
      </PageContainer>
    );
  }

  const data = summaryQuery.data;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Counter Desk"
        title="My Sales & Commission"
        description="Track your personal POS sales volume, earned floor commissions, return adjustments, and unsettled balance."
        actions={
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-9 rounded-xl border border-border bg-card px-3 text-sm font-semibold"
          />
        }
      />

      {/* Personal Commission KPIs */}
      <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">My Net Sales Volume</p>
          <p className="mt-1.5 text-xl font-black text-foreground font-mono tabular-nums">
            Rs. {Number(data.stats.netSalesVolume).toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{data.stats.salesCount} credited invoice(s)</p>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            Net Commission Earned
          </p>
          <p className="mt-1.5 text-xl font-black text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
            Rs. {Number(data.stats.netCommission).toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Gross: Rs. {Number(data.stats.earnedCommission).toLocaleString()} · Clawbacks: Rs.{' '}
            {Number(data.stats.clawbackCommission).toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Pending Payroll Settlement</p>
          <p className="mt-1.5 text-xl font-black text-primary font-mono tabular-nums">
            Rs. {Number(data.stats.unsettledCommission).toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Included in next monthly payroll</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Commission Plan</p>
          <p className="mt-1.5 text-lg font-black text-foreground flex items-center gap-1.5">
            <Award className="h-4 w-4 text-amber-500 shrink-0" />
            <span>
              {data.profile?.commissionType === 'PERCENT_OF_NET_SALE'
                ? `${data.profile.commissionRate}% of Net Sale`
                : data.profile?.commissionType === 'FLAT_PER_ITEM'
                  ? `Rs. ${data.profile.commissionRate} / item`
                  : 'Standard'}
            </span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Target threshold: Rs. {Number(data.profile?.commissionTargetThreshold ?? 0).toLocaleString()}
          </p>
        </div>
      </section>

      {/* Personal Commission Ledger */}
      <section className="mt-6 rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
        <div className="border-b border-border px-5 py-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">My Commission Ledger ({month})</h2>
          </div>
          <span className="text-xs font-semibold text-muted-foreground">
            {data.commissions.length} entry(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3 text-right">Net Sale Basis</th>
                <th className="px-4 py-3 text-right">Commission (Rs.)</th>
                <th className="px-4 py-3">Settlement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.commissions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No commission entries recorded for {month} yet.
                  </td>
                </tr>
              ) : (
                data.commissions.map((entry) => (
                  <tr key={entry.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground tabular-nums">
                      {new Date(entry.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-semibold">
                      {entry.entryType.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold whitespace-nowrap">
                      {entry.saleNumber || entry.returnReceiptNumber || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono whitespace-nowrap tabular-nums">
                      Rs. {Number(entry.netSaleBasis).toLocaleString()}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold whitespace-nowrap tabular-nums ${
                        entry.commissionAmount >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive'
                      }`}
                    >
                      {entry.commissionAmount >= 0 ? '+' : ''}Rs. {Number(entry.commissionAmount).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          entry.settled
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {entry.settled ? 'Paid' : 'Pending'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </PageContainer>
  );
}
