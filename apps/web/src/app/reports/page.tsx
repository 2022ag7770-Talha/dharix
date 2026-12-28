'use client';

import { useQuery } from '@tanstack/react-query';
import { format, startOfMonth, startOfQuarter, subDays } from 'date-fns';
import { BarChart3, CalendarIcon, PackageX, Printer, ReceiptText, ShieldCheck, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { AccessNotGrantedBanner } from '@/components/auth/permission-guard';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { FbrGstSummaryTab } from '@/components/reports/fbr-gst-summary-tab';
import { PnlStatementTab } from '@/components/reports/pnl-statement-tab';
import { useAuth } from '@/contexts/auth-context';
import { resources, type RegisterShiftRecord } from '@/lib/resources';
import { cn } from '@/lib/utils';

type ReportTab = 'pnl' | 'fbr-gst' | 'shifts' | 'dead-stock' | 'cashiers';

const PRESETS = [
  { label: 'Today', from: format(new Date(), 'yyyy-MM-dd'), to: format(new Date(), 'yyyy-MM-dd') },
  { label: 'This Week', from: format(subDays(new Date(), 6), 'yyyy-MM-dd'), to: format(new Date(), 'yyyy-MM-dd') },
  { label: 'This Month', from: format(startOfMonth(new Date()), 'yyyy-MM-dd'), to: format(new Date(), 'yyyy-MM-dd') },
  { label: 'Quarter', from: format(startOfQuarter(new Date()), 'yyyy-MM-dd'), to: format(new Date(), 'yyyy-MM-dd') },
];

export default function ReportsPage() {
  const { user } = useAuth();
  const isSalesperson = user?.storeRole === 'SALESPERSON';
  const isOwner = user?.storeRole === 'COMPANY_OWNER' || !user?.storeRole;
  const isTrialPlan = user?.company?.planTier === 'TRIAL';

  const [activeTab, setActiveTab] = useState<ReportTab>('pnl');
  const [range, setRange] = useState({ from: PRESETS[2].from, to: PRESETS[2].to });
  const [branchFilter, setBranchFilter] = useState<string>(isOwner ? 'ALL' : user?.activeStore?.id ?? '');
  const [deadStockDays, setDeadStockDays] = useState<number>(30);
  const [selectedZShift, setSelectedZShift] = useState<RegisterShiftRecord | null>(null);

  const storesQuery = useQuery({
    queryKey: ['stores-for-reports'],
    queryFn: resources.stores,
    enabled: !isSalesperson && isOwner,
  });
  const pnlQuery = useQuery({
    queryKey: ['pnl-report', range.from, range.to, branchFilter],
    queryFn: () => resources.pnlReport(range.from, range.to, branchFilter || undefined),
    enabled: !isSalesperson,
  });
  const fbrGstQuery = useQuery({
    queryKey: ['fbr-gst-summary', range.from, range.to, branchFilter],
    queryFn: () => resources.fbrGstSummary(range.from, range.to, branchFilter || undefined),
    enabled: !isSalesperson,
  });
  const deadStockQuery = useQuery({
    queryKey: ['dead-stock', deadStockDays],
    queryFn: () => resources.deadStock(deadStockDays),
    enabled: !isSalesperson,
  });
  const cashierQuery = useQuery({
    queryKey: ['cashier-performance', range.from, range.to],
    queryFn: () => resources.cashierPerformance(range.from, range.to),
    enabled: !isSalesperson,
  });
  const shiftsQuery = useQuery({
    queryKey: ['register-shifts'],
    queryFn: resources.registerShifts,
    enabled: !isSalesperson,
  });

  if (isSalesperson) {
    return (
      <PageContainer>
        <AccessNotGrantedBanner message="Access not granted for this user. Contact the Store Owner or Manager to request permission." />
      </PageContainer>
    );
  }

  const isLoading = pnlQuery.isLoading || fbrGstQuery.isLoading;
  const isError = pnlQuery.isError || fbrGstQuery.isError;

  if (isLoading) return <PageContainer><LoadingState label="Calculating P&L and FBR tax reports..." /></PageContainer>;
  if (isError) return <PageContainer><ErrorState description="Reports could not be loaded." /></PageContainer>;

  const pnl = pnlQuery.data;
  const fbrGst = fbrGstQuery.data;
  const deadStock = deadStockQuery.data;
  const cashiers = cashierQuery.data ?? [];
  const registerShifts = shiftsQuery.data ?? [];
  const stores = storesQuery.data?.stores ?? user?.stores ?? [];
  const branchLabel =
    branchFilter === 'ALL' || !branchFilter
      ? isOwner
        ? 'All Branches Consolidated'
        : user?.activeStore?.name ?? 'Assigned Branch'
      : stores.find((s) => s.id === branchFilter)?.name ?? user?.activeStore?.name ?? 'Store Branch';

  return (
    <PageContainer>
      <PageHeader
        title="D-01 Profit &amp; Loss, FBR Tax &amp; Z-Reports"
        description="Real-time retail P&L income statement, FBR GST slab compliance exports, shift Z-reports, dead-stock & cashier metrics."
        eyebrow="Financial &amp; Tax Analytics"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportToolbar
              reportTitle={`Profit & Loss & FBR GST Summary (${branchLabel})`}
              filePrefix="Financial_PnL_GST_Report"
              primarySheetName="Revenue_and_COGS"
              dateRangeLabel={`${range.from} to ${range.to}`}
              columns={[
                { key: 'lineItem', label: 'Revenue & COGS Line Item', format: 'text' },
                { key: 'amountPkr', label: 'Amount (Rs.)', align: 'right', format: 'currency', sumTotal: false },
              ]}
              rows={
                pnl
                  ? [
                    { lineItem: 'Gross Sales Revenue', amountPkr: Number(pnl.grossSalesRevenue ?? 0) },
                    { lineItem: 'Less: Sales Discounts', amountPkr: -Number(pnl.salesDiscounts ?? 0) },
                    { lineItem: 'Less: Customer Returns & Refunds', amountPkr: -Number(pnl.customerReturns ?? 0) },
                    { lineItem: 'Net Sales Revenue (Excl. GST)', amountPkr: Number(pnl.netSalesRevenue ?? 0) },
                    { lineItem: 'Less: Cost of Goods Sold (COGS)', amountPkr: -Number(pnl.cogs ?? 0) },
                    { lineItem: 'Gross Profit', amountPkr: Number(pnl.grossProfit ?? 0) },
                  ]
                  : []
              }
              extraSheets={[
                {
                  name: 'Expenses_and_Net_Profit',
                  columns: [
                    { key: 'category', label: 'Expense Category / Profit Line', format: 'text' },
                    { key: 'amountPkr', label: 'Amount (Rs.)', align: 'right', format: 'currency', sumTotal: false },
                  ],
                  rows: pnl
                    ? [
                        { category: 'Gross Profit (Brought Forward)', amountPkr: Number(pnl.grossProfit ?? 0) },
                        ...((pnl as unknown as { expensesByCategory?: Array<{ category: string; amount: number }> }).expensesByCategory ?? []).map((e) => ({
                          category: `OPEX — ${e.category}`,
                          amountPkr: -Number(e.amount ?? 0),
                        })),
                        { category: 'Total Operating Expenses (OPEX)', amountPkr: -Number(pnl.totalOperatingExpenses ?? 0) },
                        { category: 'Net Operating Profit / Loss', amountPkr: Number(pnl.netOperatingProfit ?? 0) },
                      ]
                    : [],
                },
                {
                  name: 'GST_Tax_Slabs',
                  columns: [
                    { key: 'slab', label: 'Tax Slab (%)', format: 'text' },
                    { key: 'invoices', label: 'Invoices', align: 'center', format: 'integer', sumTotal: true },
                    { key: 'taxableSales', label: 'Taxable Sales (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                    { key: 'outputGst', label: 'Output GST (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                    { key: 'netGst', label: 'Net GST Payable (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                  ],
                  rows: (fbrGst?.slabs ?? []).map((slab) => ({
                    slab: `${slab.taxRate}%`,
                    invoices: slab.invoiceCount,
                    taxableSales: slab.taxableSalesValue,
                    outputGst: slab.outputGstCollected,
                    netGst: slab.netOutputGst,
                  })),
                },
              ]}
              summaryKpis={
                pnl
                  ? [
                    { label: 'Net Sales Revenue', value: `Rs. ${Number(pnl.netSalesRevenue ?? 0).toLocaleString()}` },
                    { label: 'Gross Profit', value: `Rs. ${Number(pnl.grossProfit ?? 0).toLocaleString()} (${Number(pnl.grossMarginPercent ?? 0).toFixed(1)}%)` },
                    { label: 'Operating Expenses', value: `Rs. ${Number(pnl.totalOperatingExpenses ?? 0).toLocaleString()}` },
                    { label: 'Net Profit / Loss', value: `Rs. ${Number(pnl.netOperatingProfit ?? 0).toLocaleString()} (${Number(pnl.netMarginPercent ?? 0).toFixed(1)}%)` },
                  ]
                  : undefined
              }
            />
            {isOwner && stores.length > 1 && (
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs font-bold text-foreground"
              >
                <option value="ALL">All Branches</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.city})
                  </option>
                ))}
              </select>
            )}
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                onClick={() => setRange({ from: preset.from, to: preset.to })}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                  range.from === preset.from && range.to === preset.to
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border hover:bg-muted',
                )}
              >
                {preset.label}
              </button>
            ))}
            <div className="flex items-center gap-1 rounded-lg border border-border px-2 py-1.5 text-xs">
              <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="date"
                value={range.from}
                onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                className="bg-transparent outline-none"
              />
              <span className="text-muted-foreground">–</span>
              <input
                type="date"
                value={range.to}
                onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
                className="bg-transparent outline-none"
              />
            </div>
          </div>
        }
      />

      {/* Analytics Navigation Tabs (Unified Floating Pill Track) */}
      <div className="mt-6 dharix-tab-track">
        <button
          type="button"
          onClick={() => setActiveTab('pnl')}
          className={cn(
            'inline-flex items-center gap-2',
            activeTab === 'pnl' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <BarChart3 className="h-4 w-4" />
          <span>Profit &amp; Loss (P&amp;L)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('fbr-gst')}
          className={cn(
            'inline-flex items-center gap-2',
            activeTab === 'fbr-gst' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>FBR / GST Tax Summary</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('shifts')}
          className={cn(
            'inline-flex items-center gap-2',
            activeTab === 'shifts' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <ReceiptText className="h-4 w-4" />
          <span>Shift &amp; Z-Report History</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold">
            {registerShifts.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dead-stock')}
          className={cn(
            'inline-flex items-center gap-2',
            activeTab === 'dead-stock' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <PackageX className="h-4 w-4" />
          <span>Dead-Stock &amp; Stock Aging</span>
          {deadStock && deadStock.stagnantItemCount > 0 ? (
            <span className="px-1.5 py-0.5 rounded-full bg-[#FFFBEB] text-[#D97706] dark:bg-amber-950/70 dark:text-amber-300 text-xs font-bold">
              {deadStock.stagnantItemCount}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('cashiers')}
          className={cn(
            'inline-flex items-center gap-2',
            activeTab === 'cashiers' ? 'dharix-tab-active' : 'dharix-tab-idle',
          )}
        >
          <UserCheck className="h-4 w-4" />
          <span>Cashier Performance</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold">
            {cashiers.length}
          </span>
        </button>
      </div>

      {/* TAB 1: PROFIT & LOSS (P&L) */}
      {activeTab === 'pnl' && pnl && (
        <div className="mt-6">
          <PnlStatementTab
            data={pnl}
            from={range.from}
            to={range.to}
            branchLabel={branchLabel}
            isTrialPlan={isTrialPlan}
          />
        </div>
      )}

      {/* TAB 2: FBR / GST TAX SUMMARY */}
      {activeTab === 'fbr-gst' && fbrGst && (
        <div className="mt-6">
          <FbrGstSummaryTab
            data={fbrGst}
            from={range.from}
            to={range.to}
            branchLabel={branchLabel}
            isTrialPlan={isTrialPlan}
          />
        </div>
      )}

      {/* TAB 2: DEAD-STOCK & STOCK AGING */}
      {activeTab === 'dead-stock' && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <PackageX className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-foreground">Dead-Stock &amp; Stock Aging Analysis</h3>
                <p className="text-xs text-muted-foreground">
                  Products with zero sales over the selected window, showing days stagnant and capital tied up in PKR.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-border p-1 bg-muted/30">
              {[30, 60, 90, 180].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setDeadStockDays(days)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${deadStockDays === days
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                    }`}
                >
                  {days} Days
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-900 dark:text-amber-200">
              <p className="text-xs uppercase font-bold text-amber-700 dark:text-amber-400">
                Total Tied-Up Capital (Cost)
              </p>
              <p className="text-lg font-black mt-0.5">
                Rs. {Number(deadStock?.totalTiedUpCapital ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-muted/40 border border-border">
              <p className="text-xs uppercase font-bold text-muted-foreground">Unsold / Stagnant SKUs</p>
              <p className="text-lg font-black text-foreground mt-0.5">
                {deadStock?.stagnantItemCount ?? 0} Products
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-muted/40 border border-border">
              <p className="text-xs uppercase font-bold text-muted-foreground">Unrealized Retail Value</p>
              <p className="text-lg font-black text-foreground mt-0.5">
                Rs. {Number(deadStock?.totalRetailValue ?? 0).toLocaleString()}
              </p>
            </div>
          </div>

          {deadStockQuery.isLoading ? (
            <div className="py-10">
              <LoadingState label="Scanning stock aging..." />
            </div>
          ) : (deadStock?.items ?? []).length === 0 ? (
            <div className="mt-4 py-10 text-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
              🎉 Healthy turnover! No dead stock detected over the last {deadStockDays} days.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-xs font-bold text-muted-foreground uppercase border-b border-border">
                  <tr>
                    <th className="py-2.5 px-3">Product Name</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">SKU / Barcode</th>
                    <th className="py-2.5 px-3 text-center">Aging Bucket</th>
                    <th className="py-2.5 px-3 text-right">Stock Qty</th>
                    <th className="py-2.5 px-3 text-right">Cost Price</th>
                    <th className="py-2.5 px-3 text-right">Tied-Up Capital</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(deadStock?.items ?? []).map((item) => (
                    <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2.5 px-3 font-bold text-foreground">{item.name}</td>
                      <td className="py-2.5 px-3 text-muted-foreground">{item.categoryName}</td>
                      <td className="py-2.5 px-3 font-mono text-xs text-muted-foreground">
                        {item.sku} {item.barcode ? `· ${item.barcode}` : ''}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 font-bold text-xs">
                          {item.agingBucket ?? `${deadStockDays}+ Days`}
                        </span>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {item.lastSoldAt
                            ? `Last sold ${new Date(item.lastSoldAt).toLocaleDateString()}`
                            : `${item.daysSinceLastSale ?? 0}d since stocked`}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-foreground">
                        {item.stockQuantity} {item.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                        Rs. {item.costPrice.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-amber-600 dark:text-amber-400">
                        Rs. {item.tiedUpCapital.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: CASHIER PERFORMANCE */}
      {activeTab === 'cashiers' && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2.5 border-b border-border pb-4">
            <div className="h-9 w-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-foreground">Cashier &amp; Staff Sales Performance</h3>
              <p className="text-xs text-muted-foreground">
                SQL-grouped sales volume, revenue collected, discounts issued, and return activity per counter staff member.
              </p>
            </div>
          </div>

          {cashierQuery.isLoading ? (
            <div className="py-10">
              <LoadingState label="Loading cashier metrics..." />
            </div>
          ) : cashiers.length === 0 ? (
            <div className="mt-4 py-10 text-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
              No cashier sales recorded in the selected period.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-xs font-bold text-muted-foreground uppercase border-b border-border">
                  <tr>
                    <th className="py-2.5 px-3">Cashier</th>
                    <th className="py-2.5 px-3 text-center">Invoices</th>
                    <th className="py-2.5 px-3 text-right">Gross Sales</th>
                    <th className="py-2.5 px-3 text-right">Discounts</th>
                    <th className="py-2.5 px-3 text-right">Net Revenue</th>
                    <th className="py-2.5 px-3 text-right">Avg Order Value</th>
                    <th className="py-2.5 px-3 text-center">Units Sold / Ret</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {cashiers.map((staff) => (
                    <tr key={staff.cashierId} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2.5 px-3">
                        <p className="font-bold text-foreground">{staff.cashierName}</p>
                        {staff.cashierEmail && <p className="text-xs text-muted-foreground">{staff.cashierEmail}</p>}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-foreground">
                        {staff.completedCount}
                        {staff.returnCount > 0 ? (
                          <span className="ml-1 text-xs text-amber-600 dark:text-amber-400 font-semibold">
                            ({staff.returnCount} ret)
                          </span>
                        ) : null}
                        {staff.voidCount > 0 ? (
                          <span className="ml-1 text-xs text-destructive font-semibold">
                            ({staff.voidCount} void)
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                        Rs. {staff.grossRevenue.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                        {staff.discountsGiven > 0 ? `-Rs. ${staff.discountsGiven.toLocaleString()}` : 'Rs. 0'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-foreground">
                        Rs. {staff.netRevenue.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                        Rs. {Math.round(staff.avgOrderValue).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono">
                        <span className="font-bold text-foreground">{staff.unitsSold}</span>
                        {staff.unitsReturned > 0 ? (
                          <span className="text-destructive font-bold text-xs ml-1">(-{staff.unitsReturned})</span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: REGISTER SHIFTS & THERMAL Z-REPORTS */}
      {activeTab === 'shifts' && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h3 className="text-sm font-bold text-foreground">Cash Drawer Shift Reconciliation &amp; Z-Reports</h3>
              <p className="text-xs text-muted-foreground">
                Opening float, cash sales collected, cash refunds, expected vs. counted cash, and variance audit trail.
              </p>
            </div>
            <ExportToolbar
              compact
              reportTitle={`Shift Z-Report Cash Drawer History (${branchLabel})`}
              filePrefix="Shift_Z_Report_History"
              primarySheetName="Shift_Z_Reports"
              dateRangeLabel={`${registerShifts.length} Shift(s)`}
              columns={[
                { key: 'register', label: 'Register', format: 'text' },
                { key: 'status', label: 'Status', format: 'text' },
                { key: 'openedAt', label: 'Opened At', format: 'text' },
                { key: 'closedBy', label: 'Closed By', format: 'text' },
                { key: 'openingFloat', label: 'Opening Float (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                { key: 'cashSales', label: 'Cash Sales (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                { key: 'cashKhata', label: 'Cash Khata (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                { key: 'cashGiftCards', label: 'Cash Gift Cards (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                { key: 'cashRefunds', label: 'Cash Refunds (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                { key: 'cashExpenses', label: 'Drawer Expenses (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                { key: 'expectedCash', label: 'Expected Cash (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                { key: 'countedCash', label: 'Counted Cash (Rs.)', align: 'right', format: 'currency', sumTotal: true },
                { key: 'variance', label: 'Variance (Rs.)', align: 'right', format: 'currency', sumTotal: true },
              ]}
              rows={registerShifts.map((s) => ({
                register: s.registerNumber,
                status: s.status,
                openedAt: new Date(s.openedAt).toLocaleString(),
                closedBy: s.closedBy?.name ?? (s.status === 'OPEN' ? 'Active Shift' : '—'),
                openingFloat: Number(s.openingFloat ?? 0),
                cashSales: Number(s.cashSalesTotal ?? 0),
                cashKhata: Number((s as unknown as { cashKhataCollectionsTotal?: number }).cashKhataCollectionsTotal ?? 0),
                cashGiftCards: Number((s as unknown as { cashGiftCardSalesTotal?: number }).cashGiftCardSalesTotal ?? 0),
                cashRefunds: Number(s.cashRefundsTotal ?? 0),
                cashExpenses: Number((s as unknown as { cashDrawerExpensesTotal?: number }).cashDrawerExpensesTotal ?? 0),
                expectedCash: Number(s.expectedCash ?? 0),
                countedCash: s.countedCash !== null && s.countedCash !== undefined ? Number(s.countedCash) : 0,
                variance: Number(s.cashVariance ?? 0),
              }))}
            />
          </div>

          {registerShifts.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              No register shifts recorded yet. Open a shift on the POS screen to begin tracking cash drawer reconciliation.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                    <th className="py-2.5 px-3 text-left">Register / Staff</th>
                    <th className="py-2.5 px-3 text-left">Status</th>
                    <th className="py-2.5 px-3 text-right">Opening Float</th>
                    <th className="py-2.5 px-3 text-right">Cash Sales</th>
                    <th className="py-2.5 px-3 text-right">Cash Refunds</th>
                    <th className="py-2.5 px-3 text-right">Expected</th>
                    <th className="py-2.5 px-3 text-right">Counted</th>
                    <th className="py-2.5 px-3 text-right">Variance</th>
                    <th className="py-2.5 px-3 text-right">Z-Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {registerShifts.map((shift) => {
                    const variance = shift.cashVariance ?? 0;
                    return (
                      <tr key={shift.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-foreground">{shift.registerNumber}</p>
                          <p className="text-xs text-muted-foreground">
                            Opened: {shift.openedBy?.name ?? 'Staff'} · {new Date(shift.openedAt).toLocaleString()}
                          </p>
                          {shift.closedAt && (
                            <p className="text-xs text-muted-foreground">
                              Closed: {shift.closedBy?.name ?? 'Staff'} · {new Date(shift.closedAt).toLocaleString()}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${shift.status === 'OPEN'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              : 'bg-muted text-muted-foreground'
                              }`}
                          >
                            {shift.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">Rs. {Number(shift.openingFloat || 0).toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                          +Rs. {Number(shift.cashSalesTotal || 0).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-amber-600 dark:text-amber-400">
                          -Rs. {Number(shift.cashRefundsTotal || 0).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          Rs. {Number(shift.expectedCash || 0).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {shift.countedCash !== null && shift.countedCash !== undefined
                            ? `Rs. ${Number(shift.countedCash).toLocaleString()}`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          {shift.status === 'CLOSED' ? (
                            <span
                              className={
                                variance === 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : variance > 0
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-destructive'
                              }
                            >
                              {variance > 0 ? `+Rs. ${variance.toLocaleString()} (Over)` : variance < 0 ? `-Rs. ${Math.abs(variance).toLocaleString()} (Short)` : 'Rs. 0 (Exact)'}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedZShift(shift)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-bold text-foreground hover:border-primary hover:text-primary"
                          >
                            <Printer className="h-3 w-3" />
                            <span>View Slip</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Compact 80mm Thermal Z-Report Slip Modal */}
      {selectedZShift && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setSelectedZShift(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-xl space-y-4 font-mono text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center border-b border-dashed border-border pb-3 space-y-1">
              <p className="text-sm font-black uppercase tracking-wider">
                {selectedZShift.status === 'CLOSED' ? 'Z-REPORT (SHIFT CLOSE)' : 'X-REPORT (MID-SHIFT)'}
              </p>
              <p className="text-xs text-muted-foreground">
                {selectedZShift.store?.name ?? 'Store Branch'} · {selectedZShift.registerNumber}
              </p>
            </div>
            <div className="space-y-1 text-xs border-b border-dashed border-border pb-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Opened By:</span>
                <span className="font-bold">{selectedZShift.openedBy?.name ?? 'Staff'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Opened At:</span>
                <span>{new Date(selectedZShift.openedAt).toLocaleString()}</span>
              </div>
              {selectedZShift.closedAt && (
                <>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Closed By:</span>
                    <span className="font-bold">{selectedZShift.closedBy?.name ?? 'Staff'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Closed At:</span>
                    <span>{new Date(selectedZShift.closedAt).toLocaleString()}</span>
                  </div>
                </>
              )}
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span>Opening Float:</span>
                <span>Rs. {Number(selectedZShift.openingFloat || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>+ Cash Sales:</span>
                <span>Rs. {Number(selectedZShift.cashSalesTotal || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-amber-600 dark:text-amber-400">
                <span>- Cash Refunds:</span>
                <span>Rs. {Number(selectedZShift.cashRefundsTotal || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between font-bold border-t border-border pt-1.5">
                <span>Expected Cash:</span>
                <span>Rs. {Number(selectedZShift.expectedCash || 0).toLocaleString()}</span>
              </div>
              {selectedZShift.countedCash !== null && selectedZShift.countedCash !== undefined && (
                <>
                  <div className="flex justify-between font-bold">
                    <span>Actual Counted:</span>
                    <span>Rs. {Number(selectedZShift.countedCash).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between font-black border-t border-dashed border-border pt-1.5">
                    <span>Variance:</span>
                    <span>
                      {(selectedZShift.cashVariance ?? 0) > 0
                        ? `+Rs. ${Number(selectedZShift.cashVariance).toLocaleString()} (OVER)`
                        : (selectedZShift.cashVariance ?? 0) < 0
                          ? `-Rs. ${Math.abs(Number(selectedZShift.cashVariance)).toLocaleString()} (SHORT)`
                          : 'Rs. 0 (BALANCED)'}
                    </span>
                  </div>
                </>
              )}
            </div>
            {selectedZShift.notes && (
              <p className="text-xs text-muted-foreground border-t border-dashed border-border pt-2">
                Notes: {selectedZShift.notes}
              </p>
            )}
            <div className="flex items-center justify-end gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => setSelectedZShift(null)}
                className="h-8 rounded-lg border border-border px-3 text-xs font-bold text-muted-foreground hover:text-foreground"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-8 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground inline-flex items-center gap-1.5"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print 80mm Slip</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
