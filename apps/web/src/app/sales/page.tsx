'use client';

import { useQuery } from '@tanstack/react-query';
import { Receipt, RotateCcw, ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { resources } from '@/lib/resources';

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'PARTIAL_RETURN', label: 'Partially Returned' },
  { value: 'RETURNED', label: 'Fully Returned' },
  { value: 'EXCHANGED', label: 'Exchanged' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'VOID', label: 'Void' },
];

function formatSaleStatusLabel(status: string): string {
  if (status === 'PARTIAL_RETURN') return 'Partially Returned';
  if (status === 'RETURNED') return 'Fully Returned';
  if (status === 'EXCHANGED') return 'Exchanged';
  if (status === 'COMPLETED') return 'Completed';
  return status;
}

export default function SalesPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [customerId, setCustomerId] = useState('');

  const query = useQuery({
    queryKey: ['sales', page, status, customerId],
    queryFn: () => resources.sales(page, { status, customerId: customerId || undefined }),
  });

  if (query.isLoading) return <PageContainer><LoadingState label="Loading sales transactions..." /></PageContainer>;
  if (query.isError) return <PageContainer><ErrorState description="Sales could not be loaded." /></PageContainer>;

  const saleItems = query.data?.items ?? [];
  const salesExportRows = saleItems.map((s) => {
    const subtotalVal = Number(s.subtotal ?? Number(s.total ?? 0) + Number(s.discount ?? 0) - Number(s.taxAmount ?? 0));
    const storeLabel = (s as unknown as { store?: { name?: string } }).store?.name ?? 'Main Branch';
    const cashier = (s as unknown as { createdBy?: { name?: string; email?: string }; salesperson?: { name?: string; storeStaffCode?: string } });
    const staffLabel = cashier.salesperson?.name
      ? `${cashier.salesperson.storeStaffCode ? `[${cashier.salesperson.storeStaffCode}] ` : ''}${cashier.salesperson.name}`
      : cashier.createdBy?.name ?? 'Staff';
    return {
      saleNumber: s.saleNumber,
      date: new Date(s.createdAt).toLocaleString(),
      branch: storeLabel,
      customer: s.customer?.name ?? 'Walk-in',
      salesperson: staffLabel,
      itemsCount: s.items?.reduce((acc, it) => acc + Number(it.quantity ?? 1), 0) ?? s.items?.length ?? 0,
      subtotal: subtotalVal,
      discount: Number(s.discount ?? 0),
      gst: Number(s.taxAmount ?? 0),
      netTotal: Number(s.total ?? 0),
      paid: Number(s.amountPaid ?? 0),
      paymentMethod: String(s.paymentMethod || '').toUpperCase(),
      status: formatSaleStatusLabel(s.status),
    };
  });

  return (
    <PageContainer>
      <PageHeader
        title="C-01 Sales Report & Invoices"
        description="Review all customer sales transactions, itemized invoices, and thermal receipt records."
        eyebrow="C-01 Report"
        actions={
          <ExportToolbar
            reportTitle="Daily Sales & Invoice Register"
            filePrefix="Daily_Sales_Report"
            primarySheetName="Sales_Register"
            dateRangeLabel={status ? `Status: ${formatSaleStatusLabel(status)}` : 'All Active Invoices'}
            columns={[
              { key: 'saleNumber', label: 'Invoice #', format: 'text' },
              { key: 'date', label: 'Date & Time', format: 'text' },
              { key: 'branch', label: 'Branch', format: 'text' },
              { key: 'customer', label: 'Customer', format: 'text' },
              { key: 'salesperson', label: 'Salesperson', format: 'text' },
              { key: 'itemsCount', label: 'Items Qty', align: 'center', format: 'integer', sumTotal: true },
              { key: 'subtotal', label: 'Subtotal (Rs.)', align: 'right', format: 'currency', sumTotal: true },
              { key: 'discount', label: 'Discount (Rs.)', align: 'right', format: 'currency', sumTotal: true },
              { key: 'gst', label: 'GST (Rs.)', align: 'right', format: 'currency', sumTotal: true },
              { key: 'netTotal', label: 'Net Total (Rs.)', align: 'right', format: 'currency', sumTotal: true },
              { key: 'paid', label: 'Paid (Rs.)', align: 'right', format: 'currency', sumTotal: true },
              { key: 'paymentMethod', label: 'Payment Method', format: 'text' },
              { key: 'status', label: 'Status', format: 'text' },
            ]}
            rows={salesExportRows}
            summaryKpis={[
              { label: 'Invoices Listed', value: String(saleItems.length) },
              {
                label: 'Gross Total (Rs.)',
                value: `Rs. ${saleItems.reduce((acc, s) => acc + Number(s.total ?? 0), 0).toLocaleString()}`,
              },
              {
                label: 'Total GST (Rs.)',
                value: `Rs. ${saleItems.reduce((acc, s) => acc + Number(s.taxAmount ?? 0), 0).toLocaleString()}`,
              },
            ]}
          />
        }
      />

      {/* Filter Toolbar */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-medium"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <input
            value={customerId}
            onChange={(e) => {
              setCustomerId(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by customer ID"
            className="h-9 rounded-xl border border-border bg-card px-3 text-xs"
          />
        </div>

        <Link
          href="/pos"
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all"
        >
          <ShoppingCart className="h-3.5 w-3.5" />
          <span>New POS Sale</span>
        </Link>
      </div>

      {/* Sales Table */}
      <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
        {query.data?.items?.length ? (
          <table className="min-w-full text-left text-sm">
            <thead className="bg-muted/50 text-muted-foreground uppercase tracking-wider text-xs font-bold border-b border-border">
              <tr>
                <th className="px-5 py-3.5">Invoice #</th>
                <th className="px-5 py-3.5">Customer</th>
                <th className="px-5 py-3.5">Total Amount</th>
                <th className="px-5 py-3.5">Amount Paid</th>
                <th className="px-5 py-3.5">Outstanding</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {query.data.items.map((sale) => (
                <tr key={sale.id} className="transition-colors hover:bg-muted/30">
                  <td className="px-4 py-3.5 font-bold font-mono text-foreground whitespace-nowrap">
                    <Link href={`/sales/${sale.id}`} className="hover:text-primary transition-colors">
                      {sale.saleNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-3.5 font-medium text-foreground">
                    {sale.customer?.name ?? 'Walk-in Customer'}
                  </td>
                  <td className="px-4 py-3.5 font-bold text-foreground whitespace-nowrap tabular-nums">
                    Rs. {Number(sale.total).toLocaleString()}
                  </td>
                  <td className="px-4 py-3.5 text-emerald-500 font-semibold whitespace-nowrap tabular-nums">
                    Rs. {Number(sale.amountPaid).toLocaleString()}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                    {Number(sale.outstanding) > 0 ? (
                      <span className="font-semibold text-destructive">
                        Rs. {Number(sale.outstanding).toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Rs. 0</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <StatusBadge
                      tone={
                        sale.status === 'COMPLETED'
                          ? 'success'
                          : sale.status === 'VOID' || sale.status === 'RETURNED'
                            ? 'destructive'
                            : sale.status === 'PARTIAL_RETURN' || sale.status === 'EXCHANGED'
                              ? 'warning'
                              : 'default'
                      }
                    >
                      {formatSaleStatusLabel(sale.status)}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3.5 text-muted-foreground whitespace-nowrap tabular-nums">
                    {new Date(sale.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-2.5">
                      {sale.status !== 'VOID' && sale.status !== 'RETURNED' && (
                        <Link
                          href={`/pos?mode=return&invoice=${encodeURIComponent(sale.saleNumber)}`}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500 hover:text-white transition-colors"
                        >
                          <RotateCcw className="h-3 w-3 shrink-0" />
                          <span>Return / Exchange</span>
                        </Link>
                      )}
                      <Link
                        href={`/sales/${sale.id}/receipt`}
                        className="inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-bold text-primary hover:underline"
                      >
                        <Receipt className="h-3 w-3 shrink-0" />
                        <span>Print</span>
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="px-6 py-12 text-center space-y-3">
            <Receipt className="h-9 w-9 text-muted-foreground mx-auto opacity-60" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-foreground">No sales invoices match this view</p>
              <p className="text-xs text-muted-foreground">
                {status || customerId
                  ? 'Try clearing your active filters or ring up a new transaction at the POS counter.'
                  : 'Complete your first sale on the POS counter to populate the invoice register.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {(status || customerId) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatus('');
                    setCustomerId('');
                    setPage(1);
                  }}
                  className="inline-flex items-center rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted"
                >
                  Clear Filters
                </button>
              )}
              <Link
                href="/pos"
                className="inline-flex items-center rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 py-2 text-xs font-bold text-white shadow-xs hover:opacity-95"
              >
                + New POS Sale
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Pagination */}
      <div className="mt-5 flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Page <span className="font-bold text-foreground">{query.data?.page ?? 1}</span> of{' '}
          <span className="font-bold text-foreground">{query.data?.totalPages ?? 1}</span>
        </span>
        <div className="flex gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-1.5 font-medium transition-colors hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Previous
          </button>
          <button
            disabled={page >= (query.data?.totalPages ?? 1)}
            onClick={() => setPage(page + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-1.5 font-medium transition-colors hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      </div>
    </PageContainer>
  );
}
