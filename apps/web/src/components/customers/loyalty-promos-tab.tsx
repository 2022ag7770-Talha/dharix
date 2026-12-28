'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  Percent,
  Plus,
  Settings,
  Tag,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { useAuth } from '@/contexts/auth-context';
import { resources, type PromoCouponRecord } from '@/lib/resources';

export function LoyaltyPromosTab() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSalesperson = user?.storeRole === 'SALESPERSON';

  const summaryQuery = useQuery({
    queryKey: ['loyalty-summary'],
    queryFn: resources.loyaltySummary,
  });
  const couponsQuery = useQuery({
    queryKey: ['promo-coupons'],
    queryFn: resources.promoCoupons,
  });
  const hierarchyQuery = useQuery({
    queryKey: ['catalog-hierarchy-for-coupons'],
    queryFn: resources.catalogHierarchy,
    enabled: !isSalesperson,
  });

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENTAGE' | 'FIXED_AMOUNT'>('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('10');
  const [minCartSubtotalPkr, setMinCartSubtotalPkr] = useState('500');
  const [maxDiscountCapPkr, setMaxDiscountCapPkr] = useState('1500');
  const [applicableDepartmentId, setApplicableDepartmentId] = useState('');
  const [applicableCollectionId, setApplicableCollectionId] = useState('');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [totalUsageLimit, setTotalUsageLimit] = useState('100');
  const [perCustomerLimit, setPerCustomerLimit] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      resources.createPromoCoupon({
        code: code.trim().toUpperCase(),
        title: title.trim() || `${code.trim().toUpperCase()} Promo`,
        discountType,
        discountValue: Number(discountValue),
        minCartSubtotalPkr: Number(minCartSubtotalPkr) || 0,
        maxDiscountCapPkr: maxDiscountCapPkr !== '' ? Number(maxDiscountCapPkr) : null,
        applicableDepartmentId: applicableDepartmentId || null,
        applicableCollectionId: applicableCollectionId || null,
        validFrom: validFrom || null,
        validUntil: validUntil || null,
        totalUsageLimit: totalUsageLimit !== '' ? Number(totalUsageLimit) : null,
        perCustomerLimit: Number(perCustomerLimit) || 1,
        isActive: true,
      }),
    onSuccess: (created) => {
      setShowCreateModal(false);
      setCode('');
      setTitle('');
      setFormError(null);
      setFeedback(`Promo coupon "${created.code}" created and active on POS.`);
      queryClient.invalidateQueries({ queryKey: ['promo-coupons'] });
      queryClient.invalidateQueries({ queryKey: ['loyalty-summary'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFormError(msg || 'Failed to create promo coupon.');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (coupon: PromoCouponRecord) =>
      resources.updatePromoCoupon(coupon.id, { isActive: !coupon.isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promo-coupons'] });
      queryClient.invalidateQueries({ queryKey: ['loyalty-summary'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => resources.deletePromoCoupon(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promo-coupons'] });
      queryClient.invalidateQueries({ queryKey: ['loyalty-summary'] });
    },
  });

  const summary = summaryQuery.data;
  const coupons = couponsQuery.data ?? [];
  const departments = hierarchyQuery.data?.departments ?? [];
  const selectedDept = departments.find((d) => d.id === applicableDepartmentId);

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-1">
          <div className="flex items-center justify-between text-amber-700 dark:text-amber-400">
            <span className="text-[13px] font-bold uppercase tracking-wider">Active Points Issued</span>
            <Award className="h-4 w-4" />
          </div>
          <p className="text-2xl font-black font-mono text-foreground">
            {(summary?.totalActivePointsIssued ?? 0).toLocaleString()} pts
          </p>
          <p className="text-xs text-muted-foreground">
            Redeemable value: Rs.{' '}
            {Math.round(
              (summary?.totalActivePointsIssued ?? 0) * (summary?.config?.redeemPointValuePkr ?? 1),
            ).toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-1">
          <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
            <span className="text-[13px] font-bold uppercase tracking-wider">Redeemed This Month</span>
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <p className="text-2xl font-black font-mono text-emerald-700 dark:text-emerald-400">
            Rs. {(summary?.pointsRedeemedValuePkr ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">
            {(summary?.pointsRedeemedThisMonth ?? 0).toLocaleString()} loyalty points redeemed
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-primary">
            <span className="text-[13px] font-bold uppercase tracking-wider">Active Promo Coupons</span>
            <Tag className="h-4 w-4" />
          </div>
          <p className="text-2xl font-black text-foreground">{summary?.activeCouponsCount ?? 0}</p>
          <p className="text-xs text-muted-foreground">Live codes ready at POS checkout</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-1 shadow-2xs">
          <div className="flex items-center justify-between text-primary">
            <span className="text-[13px] font-bold uppercase tracking-wider">Coupon-Driven Sales</span>
            <Percent className="h-4 w-4" />
          </div>
          <p className="text-2xl font-black font-mono text-foreground">
            Rs. {(summary?.couponDrivenSalesPkr ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground">
            Total coupon discounts: Rs. {(summary?.totalCouponDiscountPkr ?? 0).toLocaleString()}
          </p>
        </div>
      </div>

      {/* Active Earn Rule Banner */}
      {summary?.config && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-black uppercase ${
                summary.config.isEnabled
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {summary.config.isEnabled ? 'Loyalty Active' : 'Loyalty Paused'}
            </span>
            <span className="font-semibold text-foreground">
              Earn <strong>{summary.config.earnPointsPerUnit} pt</strong> per{' '}
              <strong>Rs. {summary.config.earnSpendUnitPkr}</strong> spent ·{' '}
              <strong>1 pt = Rs. {summary.config.redeemPointValuePkr}</strong> · Min{' '}
              <strong>{summary.config.minPointsToRedeem} pts</strong> · Max{' '}
              <strong>{summary.config.maxRedeemPercentOfBill}%</strong> of bill
            </span>
          </div>
          {!isSalesperson && (
            <Link
              href="/settings"
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[13px] font-bold text-primary hover:bg-muted"
            >
              <Settings className="h-3 w-3" />
              <span>Edit Rules in Settings</span>
            </Link>
          )}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-emerald-700 hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Coupons Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-2xs">
        <div>
          <h3 className="text-sm font-black text-foreground">Promo Discount Coupons</h3>
          <p className="text-[13px] text-muted-foreground">
            Pre-authorized coupon codes apply cleanly on POS without triggering salesperson manual discount PIN limits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportToolbar
            reportTitle="Promo Coupons & Campaign Redemptions Report"
            filePrefix="Promo_Coupons_Report"
            dateRangeLabel={`${coupons.length} coupon(s)`}
            columns={[
              { key: 'code', label: 'Coupon Code' },
              { key: 'title', label: 'Campaign Title' },
              { key: 'discount', label: 'Discount' },
              { key: 'minSpend', label: 'Min Subtotal (Rs.)', align: 'right' },
              { key: 'maxCap', label: 'Max Cap (Rs.)', align: 'right' },
              { key: 'scope', label: 'Category Scope' },
              { key: 'usage', label: 'Used / Limit', align: 'right' },
              { key: 'validUntil', label: 'Valid Until' },
              { key: 'status', label: 'Status' },
            ]}
            rows={coupons.map((c) => ({
              code: c.code,
              title: c.title,
              discount:
                c.discountType === 'PERCENTAGE'
                  ? `${c.discountValue}%`
                  : `Rs. ${c.discountValue.toLocaleString()}`,
              minSpend: c.minCartSubtotalPkr,
              maxCap: c.maxDiscountCapPkr ?? '—',
              scope: c.applicableCollection?.name || c.applicableDepartment?.name || 'All Store Items',
              usage: `${c.timesUsed} / ${c.totalUsageLimit ?? '∞'}`,
              validUntil: c.validUntil ? new Date(c.validUntil).toLocaleDateString() : 'No Expiry',
              status: c.isActive ? 'ACTIVE' : 'INACTIVE',
            }))}
            summaryKpis={[
              { label: 'Active Coupons', value: String(summary?.activeCouponsCount ?? 0) },
              {
                label: 'Coupon-Driven Sales',
                value: `Rs. ${(summary?.couponDrivenSalesPkr ?? 0).toLocaleString()}`,
              },
            ]}
          />
          {!isSalesperson && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95"
            >
              <Plus className="h-4 w-4" />
              <span>Create Coupon</span>
            </button>
          )}
        </div>
      </div>

      {/* Promo Coupons Table */}
      <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-bold">Code &amp; Title</th>
                <th className="px-4 py-3 font-bold">Offer &amp; Caps</th>
                <th className="px-4 py-3 font-bold">Scope</th>
                <th className="px-4 py-3 font-bold">Usage</th>
                <th className="px-4 py-3 font-bold">Validity</th>
                <th className="px-4 py-3 font-bold text-right">Status / Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {coupons.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    No promo coupons created yet.
                  </td>
                </tr>
              ) : (
                coupons.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <span className="inline-block rounded-lg border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-xs font-black text-primary">
                        {c.code}
                      </span>
                      <p className="mt-1 font-semibold text-foreground">{c.title}</p>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      <p className="font-black text-emerald-700 dark:text-emerald-400">
                        {c.discountType === 'PERCENTAGE'
                          ? `${c.discountValue}% OFF`
                          : `Rs. ${c.discountValue.toLocaleString()} OFF`}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Min: Rs. {c.minCartSubtotalPkr.toLocaleString()}
                        {c.maxDiscountCapPkr ? ` · Cap: Rs. ${c.maxDiscountCapPkr.toLocaleString()}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold text-foreground">
                        {c.applicableCollection?.name
                          ? `${c.applicableDepartment?.name || ''} → ${c.applicableCollection.name}`
                          : c.applicableDepartment?.name || 'All Departments'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[13px]">
                      <strong>{c.timesUsed}</strong> / {c.totalUsageLimit ?? '∞'}
                      <p className="text-xs text-muted-foreground">{c.perCustomerLimit}/customer</p>
                    </td>
                    <td className="px-4 py-3 text-[13px] text-muted-foreground">
                      {c.validUntil ? `Until ${new Date(c.validUntil).toLocaleDateString()}` : 'No expiry'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                            c.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {c.isActive ? 'ACTIVE' : 'PAUSED'}
                        </span>
                        {!isSalesperson && (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleMutation.mutate(c)}
                              title={c.isActive ? 'Pause Coupon' : 'Activate Coupon'}
                              className="rounded-lg p-1 text-muted-foreground hover:text-primary"
                            >
                              {c.isActive ? (
                                <ToggleRight className="h-5 w-5 text-emerald-600" />
                              ) : (
                                <ToggleLeft className="h-5 w-5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteMutation.mutate(c.id)}
                              title="Delete or Deactivate Coupon"
                              className="rounded-lg p-1 text-muted-foreground hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Promo Coupon Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-black text-foreground">Create Promo Discount Coupon</h3>
              </div>
              <button type="button" onClick={() => setShowCreateModal(false)} className="rounded-lg p-1 hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {formError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Coupon Code *</label>
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                    placeholder="e.g. EID10, PRINCE500"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs font-black uppercase"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Campaign Title *</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Eid 10% Off Accessories"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Discount Type</label>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as 'PERCENTAGE' | 'FIXED_AMOUNT')}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs font-bold"
                  >
                    <option value="PERCENTAGE">Percentage (%)</option>
                    <option value="FIXED_AMOUNT">Fixed Amount (Rs.)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">
                    Value ({discountType === 'PERCENTAGE' ? '%' : 'Rs.'}) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Max Cap (Rs.)</label>
                  <input
                    type="number"
                    min="0"
                    value={maxDiscountCapPkr}
                    onChange={(e) => setMaxDiscountCapPkr(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Department Scope</label>
                  <select
                    value={applicableDepartmentId}
                    onChange={(e) => {
                      setApplicableDepartmentId(e.target.value);
                      setApplicableCollectionId('');
                    }}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs"
                  >
                    <option value="">All Store Departments</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Collection Scope</label>
                  <select
                    value={applicableCollectionId}
                    disabled={!selectedDept}
                    onChange={(e) => setApplicableCollectionId(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs disabled:opacity-50"
                  >
                    <option value="">All Collections</option>
                    {(selectedDept?.collections ?? []).map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Min Spend (Rs.)</label>
                  <input
                    type="number"
                    min="0"
                    value={minCartSubtotalPkr}
                    onChange={(e) => setMinCartSubtotalPkr(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Total Usage Limit</label>
                  <input
                    type="number"
                    min="1"
                    value={totalUsageLimit}
                    onChange={(e) => setTotalUsageLimit(e.target.value)}
                    placeholder="Unlimited"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Per-Customer Limit</label>
                  <input
                    type="number"
                    min="1"
                    value={perCustomerLimit}
                    onChange={(e) => setPerCustomerLimit(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Valid From</label>
                  <input
                    type="date"
                    value={validFrom}
                    onChange={(e) => setValidFrom(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Valid Until</label>
                  <input
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5 bg-muted/20">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!code.trim() || !discountValue || createMutation.isPending}
                onClick={() => createMutation.mutate()}
                className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                {createMutation.isPending ? 'Creating...' : 'Create Promo Coupon'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
