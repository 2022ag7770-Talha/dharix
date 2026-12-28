'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Banknote,
  Building2,
  CreditCard,
  Flame,
  Plus,
  Receipt,
  Repeat,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { AccessNotGrantedBanner } from '@/components/auth/permission-guard';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';

type ExpensePaymentMethod = 'CASH_DRAWER' | 'CASH_PETTY' | 'BANK_RAAST' | 'CARD' | 'EASYPAISA' | 'JAZZCASH';

const toIsoDate = (date: Date) => date.toISOString().slice(0, 10);

function buildDatePresets() {
  const now = new Date();
  const today = toIsoDate(now);
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(now.getDate() - 1);
  const yesterday = toIsoDate(yesterdayDate);

  const weekStartDate = new Date(now);
  weekStartDate.setDate(now.getDate() - 6);
  const weekStart = toIsoDate(weekStartDate);

  const monthStart = toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  const lastMonthStart = toIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const lastMonthEnd = toIsoDate(new Date(now.getFullYear(), now.getMonth(), 0));

  return [
    { label: 'Today', from: today, to: today },
    { label: 'Yesterday', from: yesterday, to: yesterday },
    { label: 'This Week', from: weekStart, to: today },
    { label: 'This Month', from: monthStart, to: today },
    { label: 'Last Month', from: lastMonthStart, to: lastMonthEnd },
  ];
}

const PAYMENT_SOURCE_OPTIONS: Array<{ id: ExpensePaymentMethod; label: string }> = [
  { id: 'CASH_DRAWER', label: 'Cash Drawer (Active Shift)' },
  { id: 'CASH_PETTY', label: 'Petty Cash' },
  { id: 'BANK_RAAST', label: 'Bank / Raast' },
  { id: 'EASYPAISA', label: 'EasyPaisa' },
  { id: 'JAZZCASH', label: 'JazzCash' },
  { id: 'CARD', label: 'Business Card' },
];

export default function ExpensesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSalesperson = user?.storeRole === 'SALESPERSON';
  const isOwner = user?.storeRole === 'COMPANY_OWNER' || !user?.storeRole;

  const presets = useMemo(() => buildDatePresets(), []);
  const [range, setRange] = useState({ from: presets[3].from, to: presets[3].to });
  const [branchFilter, setBranchFilter] = useState<string>(isOwner ? 'ALL' : user?.activeStore?.id ?? '');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [search, setSearch] = useState('');

  // Modal state
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [categoryName, setCategoryName] = useState('Electricity & Utilities (WAPDA/IESCO)');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [taxAmount, setTaxAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('CASH_DRAWER');
  const [expenseDate, setExpenseDate] = useState(toIsoDate(new Date()));
  const [vendorName, setVendorName] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [isRecurringMonthly, setIsRecurringMonthly] = useState(false);
  const [notes, setNotes] = useState('');
  const [newCustomCat, setNewCustomCat] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['expense-categories'],
    queryFn: resources.expenseCategories,
    enabled: !isSalesperson,
  });

  const storesQuery = useQuery({
    queryKey: ['stores-for-expenses'],
    queryFn: resources.stores,
    enabled: !isSalesperson && isOwner,
  });

  const expensesQuery = useQuery({
    queryKey: ['expenses', range.from, range.to, branchFilter, categoryFilter, paymentFilter, search],
    queryFn: () =>
      resources.expenses(range.from, range.to, {
        storeId: branchFilter || undefined,
        categoryId: categoryFilter || undefined,
        paymentMethod: paymentFilter || undefined,
        search: search.trim() || undefined,
      }),
    enabled: !isSalesperson,
  });

  const summaryQuery = useQuery({
    queryKey: ['expense-summary', range.from, range.to, branchFilter],
    queryFn: () => resources.expenseSummary(range.from, range.to, branchFilter || undefined),
    enabled: !isSalesperson,
  });

  const createCategoryMutation = useMutation({
    mutationFn: () => resources.createExpenseCategory(newCustomCat.trim()),
    onSuccess: (created) => {
      setNewCustomCat('');
      setCategoryId(created.id);
      setCategoryName(created.name);
      queryClient.invalidateQueries({ queryKey: ['expense-categories'] });
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      resources.createExpense({
        categoryId: categoryId || undefined,
        category: categoryName,
        title: title.trim(),
        description: title.trim(),
        amount: Number(amount),
        taxAmount: Number(taxAmount || 0),
        paymentMethod,
        vendorName: vendorName.trim() || undefined,
        referenceNumber: referenceNumber.trim() || undefined,
        expenseDate,
        isRecurringMonthly,
        storeId: branchFilter && branchFilter !== 'ALL' ? branchFilter : user?.activeStore?.id,
        notes: notes.trim() || undefined,
      }),
    onSuccess: () => {
      setShowRecordModal(false);
      setTitle('');
      setAmount('');
      setTaxAmount('0');
      setVendorName('');
      setReferenceNumber('');
      setNotes('');
      setIsRecurringMonthly(false);
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['expense-summary'] });
      queryClient.invalidateQueries({ queryKey: ['pnl-report'] });
      queryClient.invalidateQueries({ queryKey: ['fbr-gst-summary'] });
      queryClient.invalidateQueries({ queryKey: ['current-register-shift'] });
    },
    onError: (err: { response?: { data?: { message?: string | string[] } } }) => {
      const msg = err?.response?.data?.message;
      setFormError(Array.isArray(msg) ? msg.join(', ') : msg || 'Failed to record expense.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => resources.deleteExpense(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['expense-summary'] });
      queryClient.invalidateQueries({ queryKey: ['pnl-report'] });
      queryClient.invalidateQueries({ queryKey: ['current-register-shift'] });
    },
  });

  if (isSalesperson) {
    return (
      <PageContainer>
        <AccessNotGrantedBanner message="Access not granted for this user. Contact the Store Owner or Manager to request permission." />
      </PageContainer>
    );
  }

  if (expensesQuery.isLoading && !expensesQuery.data) {
    return (
      <PageContainer>
        <LoadingState label="Loading operating expenses..." />
      </PageContainer>
    );
  }

  if (expensesQuery.isError) {
    return (
      <PageContainer>
        <ErrorState description="Expenses could not be loaded." />
      </PageContainer>
    );
  }

  const expenses = expensesQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const summary = summaryQuery.data;
  const stores = storesQuery.data?.stores ?? user?.stores ?? [];

  const handleExportCsv = () => {
    const header = [
      'Date',
      'Category',
      'Title',
      'Branch',
      'Payment Source',
      'Vendor',
      'Reference #',
      'Amount (Rs.)',
      'Input GST (Rs.)',
      'Recurring',
      'Notes',
    ];
    const rows = expenses.map((e) => [
      new Date(e.expenseDate).toISOString().slice(0, 10),
      e.category,
      e.title || e.description,
      e.store ? `${e.store.name} (${e.store.city})` : 'Main Branch',
      e.paymentMethod || 'CASH_PETTY',
      e.vendorName || '',
      e.referenceNumber || '',
      Number(e.amount).toFixed(2),
      Number(e.taxAmount ?? 0).toFixed(2),
      e.isRecurringMonthly ? 'Yes' : 'No',
      e.notes || '',
    ]);
    const csv = [header, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dharix-expenses-${range.from}-to-${range.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const paymentMethodBadge = (method?: string) => {
    const m = (method || 'CASH_PETTY').toUpperCase();
    if (m === 'CASH_DRAWER') return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20';
    if (m === 'BANK_RAAST' || m === 'CARD') return 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20';
    if (m === 'EASYPAISA' || m === 'JAZZCASH') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20';
    return 'bg-muted text-muted-foreground border-border';
  };

  return (
    <PageContainer>
      <PageHeader
        title="Daily &amp; Monthly Expense Tracker"
        description="Track store rent, WAPDA/IESCO utilities, salaries, input GST, and register cash drawer payouts."
        eyebrow="Operating Expenses (OPEX)"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportToolbar
              reportTitle="Operating Expenses Ledger"
              filePrefix="Operating_Expenses_Report"
              dateRangeLabel={`${range.from} to ${range.to}`}
              columns={[
                { key: 'date', label: 'Date' },
                { key: 'category', label: 'Category' },
                { key: 'title', label: 'Expense Title' },
                { key: 'branch', label: 'Branch' },
                { key: 'paymentSource', label: 'Payment Source' },
                { key: 'vendor', label: 'Vendor / Ref' },
                { key: 'amount', label: 'Amount (Rs.)', align: 'right' },
                { key: 'inputGst', label: 'Input GST (Rs.)', align: 'right' },
              ]}
              rows={expenses.map((e) => ({
                date: new Date(e.expenseDate).toISOString().slice(0, 10),
                category: e.category,
                title: e.title || e.description,
                branch: e.store ? `${e.store.name} (${e.store.city})` : 'Main Branch',
                paymentSource: e.paymentMethod || 'CASH_PETTY',
                vendor: e.vendorName || e.referenceNumber || '—',
                amount: Number(e.amount ?? 0),
                inputGst: Number(e.taxAmount ?? 0),
              }))}
              summaryKpis={[
                { label: 'Total Expenses', value: `Rs. ${Number(summary?.totalExpenses ?? 0).toLocaleString()}` },
                { label: 'Paid from Register Cash', value: `Rs. ${Number(summary?.paidFromRegisterCash ?? 0).toLocaleString()}` },
                { label: 'Bank / Digital Payouts', value: `Rs. ${Number(summary?.paidViaBankDigital ?? 0).toLocaleString()}` },
              ]}
            />
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={expenses.length === 0}
              className="hidden"
            >
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                if (categories.length > 0 && !categoryId) {
                  setCategoryId(categories[0].id);
                  setCategoryName(categories[0].name);
                }
                setShowRecordModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 active:scale-95 transition-all"
            >
              <Plus className="h-4 w-4" />
              <span>Record Expense</span>
            </button>
          </div>
        }
      />

      {/* 4 KPI Summary Cards */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-4 space-y-1">
          <div className="flex items-center justify-between text-destructive">
            <span className="text-[13px] font-bold uppercase tracking-wider">Total Expenses</span>
            <Receipt className="h-4 w-4" />
          </div>
          <p className="text-xl sm:text-2xl font-black font-mono text-destructive">
            Rs. {Number(summary?.totalExpenses ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">
            {summary?.count ?? expenses.length} bills · Input GST: Rs. {Number(summary?.totalInputGst ?? 0).toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-1">
          <div className="flex items-center justify-between text-amber-600 dark:text-amber-400">
            <span className="text-[13px] font-bold uppercase tracking-wider">Paid from Register Cash</span>
            <Banknote className="h-4 w-4" />
          </div>
          <p className="text-xl sm:text-2xl font-black font-mono text-amber-700 dark:text-amber-300">
            Rs. {Number(summary?.paidFromRegisterCash ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">Auto-deducted from Shift Z-Report cash</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[13px] font-bold uppercase tracking-wider">Paid via Bank / Digital</span>
            <CreditCard className="h-4 w-4 text-blue-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black font-mono text-foreground">
            Rs. {Number(summary?.paidViaBankDigital ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">Bank/Raast, Card, EasyPaisa &amp; JazzCash</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[13px] font-bold uppercase tracking-wider">Highest Category</span>
            <Flame className="h-4 w-4 text-rose-500" />
          </div>
          <p className="text-sm font-black text-foreground truncate pt-0.5">
            {summary?.highestCategory?.name ?? 'No expenses yet'}
          </p>
          <p className="text-xs font-mono font-bold text-primary">
            {summary?.highestCategory ? `Rs. ${summary.highestCategory.amount.toLocaleString()}` : 'Rs. 0'}
          </p>
        </div>
      </div>

      {/* Filters & Date Range Bar */}
      <div className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setRange({ from: p.from, to: p.to })}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${range.from === p.from && range.to === p.to
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'border border-border bg-background text-muted-foreground hover:text-foreground'
                  }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={range.from}
              onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
              className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
            />
            <span className="text-muted-foreground">to</span>
            <input
              type="date"
              value={range.to}
              onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
              className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
            />
            {isOwner && stores.length > 1 && (
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-bold"
              >
                <option value="ALL">All Branches Consolidated</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.city})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-border">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, vendor, or bill ref..."
              className="w-full h-9 rounded-xl border border-border bg-background pl-9 pr-3 text-xs"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
          >
            <option value="">All Payment Sources</option>
            {PAYMENT_SOURCE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Expense Ledger Table */}
      <div className="mt-4 rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
        {expenses.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Receipt className="h-10 w-10 text-muted-foreground mx-auto opacity-60" />
            <h3 className="text-sm font-bold text-foreground">No expenses recorded in this period</h3>
            <p className="text-xs text-muted-foreground">
              Click &ldquo;Record Expense&rdquo; to log rent, utility bills, salaries, or cash drawer payouts.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs font-bold uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-3 px-4">Date &amp; Branch</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Expense Title &amp; Vendor</th>
                  <th className="py-3 px-3">Payment Source</th>
                  <th className="py-3 px-3 text-right">Input GST</th>
                  <th className="py-3 px-4 text-right">Amount (Rs.)</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-foreground">
                        {new Date(exp.expenseDate).toLocaleDateString()}
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Building2 className="h-2.5 w-2.5" />
                        <span>{exp.store ? exp.store.name : 'Main Branch'}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/60 px-2 py-0.5 text-xs font-bold text-foreground">
                        {exp.category}
                      </span>
                      {exp.isRecurringMonthly && (
                        <span className="mt-1 inline-flex items-center gap-0.5 text-xs font-bold text-primary block">
                          <Repeat className="h-2.5 w-2.5" /> Monthly Recurring
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-bold text-foreground">{exp.title || exp.description}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {exp.vendorName ? `${exp.vendorName}` : ''}
                        {exp.referenceNumber ? ` · Ref: ${exp.referenceNumber}` : ''}
                        {exp.notes ? ` · ${exp.notes}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-black uppercase ${paymentMethodBadge(
                          exp.paymentMethod,
                        )}`}
                      >
                        {(exp.paymentMethod || 'CASH_PETTY').replace(/_/g, ' ')}
                      </span>
                      {exp.shiftId && (
                        <p className="text-xs font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                          Linked to Shift Drawer
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-muted-foreground">
                      {Number(exp.taxAmount ?? 0) > 0 ? `Rs. ${Number(exp.taxAmount).toLocaleString()}` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-foreground">
                      Rs. {Number(exp.amount).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete expense "${exp.title || exp.description}"?`)) {
                            deleteMutation.mutate(exp.id);
                          }
                        }}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title="Archive expense"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* RECORD EXPENSE MODAL */}
      {showRecordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={() => setShowRecordModal(false)}
        >
          <div
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black text-foreground">Record Operating Expense</h3>
                <p className="text-[13px] text-muted-foreground">
                  Logs into P&amp;L OPEX, FBR Input GST, and active Shift Cash Drawer if paid from register
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRecordModal(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive">
                {formError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Expense Category *</label>
                <select
                  value={categoryId || categoryName}
                  onChange={(e) => {
                    const matched = categories.find((c) => c.id === e.target.value);
                    if (matched) {
                      setCategoryId(matched.id);
                      setCategoryName(matched.name);
                    } else {
                      setCategoryId('');
                      setCategoryName(e.target.value);
                    }
                  }}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <input
                    value={newCustomCat}
                    onChange={(e) => setNewCustomCat(e.target.value)}
                    placeholder="Or add custom category..."
                    className="flex-1 h-8 rounded-lg border border-border bg-background px-2.5 text-[13px]"
                  />
                  <button
                    type="button"
                    disabled={!newCustomCat.trim() || createCategoryMutation.isPending}
                    onClick={() => createCategoryMutation.mutate()}
                    className="h-8 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-xs font-bold text-primary disabled:opacity-40"
                  >
                    + Add Category
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Expense Title / Description *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. IESCO Electricity Bill — December"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-muted-foreground">Amount (Rs.) *</label>
                  <input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={amount}
                    onWheel={(e) => (e.target as HTMLInputElement).blur()}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-muted-foreground">Input GST (Rs.)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={taxAmount}
                    onWheel={(e) => (e.target as HTMLInputElement).blur()}
                    onChange={(e) => setTaxAmount(e.target.value)}
                    placeholder="Optional"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-muted-foreground">Expense Date *</label>
                  <input
                    required
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Payment Source *</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as ExpensePaymentMethod)}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                >
                  {PAYMENT_SOURCE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {paymentMethod === 'CASH_DRAWER' && (
                  <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                    Links to active OPEN Register Shift and deducts from Closing Z-Report expected cash.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-muted-foreground">Vendor / Payee</label>
                  <input
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder="e.g. IESCO / Landlord"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-muted-foreground">Bill / Receipt Ref #</label>
                  <input
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="Optional bill ref #"
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional accounting memo..."
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={isRecurringMonthly}
                  onChange={(e) => setIsRecurringMonthly(e.target.checked)}
                  className="h-4 w-4 rounded text-primary"
                />
                <span>Mark as Recurring Monthly Expense (Rent, Internet, Salaries)</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowRecordModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || !title.trim() || !amount}
                  className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-45"
                >
                  {createMutation.isPending ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
