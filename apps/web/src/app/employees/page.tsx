'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  Banknote,
  CalendarDays,
  CheckCircle2,
  Clock,
  Crown,
  Edit3,
  Lock,
  Play,
  Printer,
  Square,
  TrendingUp,
  UserCheck,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ClockPunchModal } from '@/components/employees/clock-punch-modal';
import { PayslipModal } from '@/components/employees/payslip-modal';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { useAuth } from '@/contexts/auth-context';
import {
  resources,
  type PayrollRunItemRecord,
  type PayrollRunRecord,
  type StaffCompensationProfile,
} from '@/lib/resources';

function formatDuration(minutes?: number | null): string {
  const mins = Math.max(0, Math.round(Number(minutes ?? 0)));
  if (mins === 0) return '—';
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return hrs === 0 ? `${rem}m` : `${hrs}h ${rem}m`;
}

function getCurrentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getTodayDateValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function fmtRs(val?: number | string | null): string {
  return `Rs. ${Math.round(Number(val ?? 0)).toLocaleString()}`;
}

type EmployeeTab = 'attendance' | 'commissions' | 'payroll' | 'duty';

export default function EmployeesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const isSalesperson = user?.storeRole === 'SALESPERSON';
  const isOwner = user?.storeRole === 'COMPANY_OWNER';
  const isTrialPlan = user?.company?.planTier === 'TRIAL';

  const [activeTab, setActiveTab] = useState<EmployeeTab>('attendance');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthValue);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL');
  const [showClockModal, setShowClockModal] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Manual attendance adjustment modal
  const [showManualAttModal, setShowManualAttModal] = useState(false);
  const [manualAttForm, setManualAttForm] = useState({
    staffUserId: '',
    attendanceDate: getTodayDateValue(),
    status: 'PRESENT',
    notes: '',
  });

  // Edit staff compensation modal
  const [editingStaff, setEditingStaff] = useState<StaffCompensationProfile | null>(null);
  const [staffCompForm, setStaffCompForm] = useState({
    baseMonthlySalary: '0',
    commissionType: 'NONE',
    commissionRate: '0',
    commissionTargetThreshold: '0',
    bankAccountOrWallet: '',
    pinCode: '',
  });

  // Payroll Wizard state
  const [payrollMonth, setPayrollMonth] = useState(getCurrentMonthValue);
  const [deductAbsences, setDeductAbsences] = useState(true);
  const [activePayslip, setActivePayslip] = useState<{
    run: PayrollRunRecord;
    item: PayrollRunItemRecord;
  } | null>(null);
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { bonuses: string; advance: string; method: string; ref: string }>
  >({});

  // Legacy Duty & Drawer Logs state
  const [selectedUserId, setSelectedUserId] = useState('');
  const [counterName, setCounterName] = useState('Counter #1 (Main POS)');
  const [shiftNotes, setShiftNotes] = useState('');
  const [openingFloat, setOpeningFloat] = useState('5000');
  const [drawerRegister, setDrawerRegister] = useState('Register #1');
  const [actualClosingCash, setActualClosingCash] = useState('');
  const [drawerNotes, setDrawerNotes] = useState('');

  // Queries
  const mySummaryQuery = useQuery({
    queryKey: ['my-employee-summary', selectedMonth],
    queryFn: () => resources.myEmployeeSummary(selectedMonth),
    enabled: isSalesperson,
  });

  const overviewQuery = useQuery({
    queryKey: ['employees-overview'],
    queryFn: resources.employeesOverview,
    enabled: !isSalesperson,
  });

  const seatUsageQuery = useQuery({
    queryKey: ['seat-usage', user?.activeStoreId],
    queryFn: () => resources.seatUsage(user?.activeStoreId || undefined),
    enabled: !isSalesperson,
  });

  const staffProfilesQuery = useQuery({
    queryKey: ['staff-profiles', selectedBranchId],
    queryFn: () => resources.staffProfiles(selectedBranchId),
    enabled: !isSalesperson,
  });

  const attendanceQuery = useQuery({
    queryKey: ['attendance-logs', selectedMonth, selectedBranchId],
    queryFn: () => resources.attendanceLogs(selectedMonth, selectedBranchId),
    enabled: !isSalesperson,
  });

  const commissionsQuery = useQuery({
    queryKey: ['commissions-overview', selectedMonth, selectedBranchId],
    queryFn: () => resources.commissionsOverview(selectedMonth, selectedBranchId),
    enabled: !isSalesperson && activeTab === 'commissions',
  });

  const payrollQuery = useQuery({
    queryKey: ['payroll-runs', selectedBranchId],
    queryFn: () => resources.payrollRuns(selectedBranchId),
    enabled: !isSalesperson && activeTab === 'payroll',
  });

  // Mutations
  const manualAttMutation = useMutation({
    mutationFn: () =>
      resources.manualAttendance({
        staffUserId: manualAttForm.staffUserId,
        attendanceDate: manualAttForm.attendanceDate,
        status: manualAttForm.status,
        storeId: selectedBranchId !== 'ALL' ? selectedBranchId : user?.activeStoreId || undefined,
        notes: manualAttForm.notes || undefined,
      }),
    onSuccess: () => {
      setShowManualAttModal(false);
      setBannerError(null);
      setBannerSuccess('Attendance log updated successfully.');
      queryClient.invalidateQueries({ queryKey: ['attendance-logs'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerError(err?.response?.data?.message || err?.message || 'Failed to update attendance');
    },
  });

  const updateStaffCompMutation = useMutation({
    mutationFn: () => {
      if (!editingStaff) throw new Error('No staff selected');
      return resources.updateStaffProfile(editingStaff.id, {
        baseMonthlySalary: Number(staffCompForm.baseMonthlySalary || 0),
        commissionType: staffCompForm.commissionType,
        commissionRate: Number(staffCompForm.commissionRate || 0),
        commissionTargetThreshold: Number(staffCompForm.commissionTargetThreshold || 0),
        bankAccountOrWallet: staffCompForm.bankAccountOrWallet.trim(),
        ...(staffCompForm.pinCode.trim().length === 4 ? { pinCode: staffCompForm.pinCode.trim() } : {}),
      });
    },
    onSuccess: () => {
      setEditingStaff(null);
      setBannerError(null);
      setBannerSuccess('Staff salary & commission profile saved.');
      queryClient.invalidateQueries({ queryKey: ['staff-profiles'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerError(err?.response?.data?.message || err?.message || 'Failed to update staff profile');
    },
  });

  const generatePayrollMutation = useMutation({
    mutationFn: () =>
      resources.generatePayrollRun({
        periodMonth: payrollMonth,
        storeId: selectedBranchId !== 'ALL' ? selectedBranchId : undefined,
        deductAbsences,
      }),
    onSuccess: () => {
      setBannerError(null);
      setBannerSuccess(`Draft payroll generated for ${payrollMonth}. Review bonuses/advances and mark as Paid.`);
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerError(err?.response?.data?.message || err?.message || 'Failed to generate payroll');
    },
  });

  const savePayrollItemMutation = useMutation({
    mutationFn: (payload: {
      runId: string;
      itemId: string;
      bonuses: number;
      advanceOrLoanDeduction: number;
      paymentMethod: string;
      paymentRef: string;
    }) =>
      resources.updatePayrollItem(payload.runId, payload.itemId, {
        bonuses: payload.bonuses,
        advanceOrLoanDeduction: payload.advanceOrLoanDeduction,
        paymentMethod: payload.paymentMethod,
        paymentRef: payload.paymentRef,
      }),
    onSuccess: () => {
      setBannerError(null);
      setBannerSuccess('Payroll line updated.');
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerError(err?.response?.data?.message || err?.message || 'Failed to update payroll line');
    },
  });

  const markPaidMutation = useMutation({
    mutationFn: (runId: string) =>
      resources.markPayrollPaid(runId, { expensePaymentMethod: 'BANK_RAAST' }),
    onSuccess: (res) => {
      setBannerError(null);
      setBannerSuccess(
        `Payroll ${res.periodMonth} marked as PAID! Commissions settled and "${res.expense?.title ?? 'Staff Salaries & Wages'}" posted to Expenses & P&L.`,
      );
      queryClient.invalidateQueries({ queryKey: ['payroll-runs'] });
      queryClient.invalidateQueries({ queryKey: ['commissions-overview'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerError(err?.response?.data?.message || err?.message || 'Failed to finalize payroll');
    },
  });

  // Legacy floor shift & drawer mutations
  const clockInMutation = useMutation({
    mutationFn: () =>
      resources.clockInShift({
        userId: selectedUserId || undefined,
        counterName,
        notes: shiftNotes || undefined,
      }),
    onSuccess: () => {
      setShiftNotes('');
      setBannerError(null);
      queryClient.invalidateQueries({ queryKey: ['employees-overview'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerError(err?.response?.data?.message || err?.message || 'Clock-in failed');
    },
  });

  const clockOutMutation = useMutation({
    mutationFn: (shiftId: string) => resources.clockOutShift(shiftId, 'Completed floor shift'),
    onSuccess: () => {
      setBannerError(null);
      queryClient.invalidateQueries({ queryKey: ['employees-overview'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerError(err?.response?.data?.message || err?.message || 'Clock-out failed');
    },
  });

  const openDrawerMutation = useMutation({
    mutationFn: () =>
      resources.openCashDrawer({
        openingFloat: Number(openingFloat || 0),
        counterName: drawerRegister,
        notes: drawerNotes || undefined,
      }),
    onSuccess: () => {
      setDrawerNotes('');
      setBannerError(null);
      queryClient.invalidateQueries({ queryKey: ['employees-overview'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerError(err?.response?.data?.message || err?.message || 'Could not open cash drawer');
    },
  });

  const closeDrawerMutation = useMutation({
    mutationFn: (drawerId: string) =>
      resources.closeCashDrawer(drawerId, {
        actualClosingCash: Number(actualClosingCash || 0),
        notes: drawerNotes || undefined,
      }),
    onSuccess: () => {
      setActualClosingCash('');
      setDrawerNotes('');
      setBannerError(null);
      queryClient.invalidateQueries({ queryKey: ['employees-overview'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerError(err?.response?.data?.message || err?.message || 'Could not close cash drawer');
    },
  });

  // ── SALESPERSON PERSONAL SELF-SERVICE VIEW (Strictly isolated from team salaries & payroll) ──
  if (isSalesperson) {
    if (mySummaryQuery.isLoading) {
      return (
        <PageContainer>
          <LoadingState label="Loading your personal sales, commissions & attendance..." />
        </PageContainer>
      );
    }
    if (mySummaryQuery.isError || !mySummaryQuery.data) {
      return (
        <PageContainer>
          <ErrorState description="Could not load your personal commission and attendance summary." />
        </PageContainer>
      );
    }

    const summary = mySummaryQuery.data;
    return (
      <PageContainer>
        <PageHeader
          title="My Sales, Commission & Attendance"
          description="Track your personal monthly sales volume, earned commissions, and shift attendance logs."
          eyebrow="Staff Self-Service"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-semibold"
              />
              <button
                type="button"
                onClick={() => setShowClockModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>{summary.todayAttendance?.isClockedIn ? 'Clocked In · Punch Out' : 'Clock In / Out'}</span>
              </button>
            </div>
          }
        />

        {/* Personal KPI Cards */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-blue-500">
            <p className="text-xs uppercase font-bold text-muted-foreground">My Monthly Sales</p>
            <p className="text-xl font-black text-foreground mt-1">{fmtRs(summary.stats.netSalesVolume)}</p>
            <p className="text-[13px] text-muted-foreground mt-0.5">{summary.stats.salesCount} invoices credited</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-emerald-500">
            <p className="text-xs uppercase font-bold text-muted-foreground">Net Commission Earned</p>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              {fmtRs(summary.stats.netCommission)}
            </p>
            <p className="text-[13px] text-muted-foreground mt-0.5">
              Unsettled: {fmtRs(summary.stats.unsettledCommission)} · Clawbacks: -{fmtRs(summary.stats.clawbackCommission)}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-amber-500">
            <p className="text-xs uppercase font-bold text-muted-foreground">Commission Plan</p>
            <p className="text-xl font-black text-foreground mt-1">
              {summary.profile?.commissionType === 'PERCENT_OF_NET_SALE'
                ? `${summary.profile.commissionRate}% of Net Sale`
                : summary.profile?.commissionType === 'FLAT_PER_ITEM'
                  ? `Rs. ${summary.profile.commissionRate} / Item`
                  : summary.profile?.commissionType || 'None'}
            </p>
            <p className="text-[13px] text-muted-foreground mt-0.5">{summary.profile?.storeName}</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-blue-500">
            <p className="text-xs uppercase font-bold text-muted-foreground">Attendance This Month</p>
            <p className="text-xl font-black text-foreground mt-1">{summary.stats.daysPresent} Days Present</p>
            <p className="text-[13px] text-muted-foreground mt-0.5">
              Late: {summary.stats.daysLate} · Half: {summary.stats.daysHalf} · Worked: {formatDuration(summary.stats.totalWorkedMinutes)}
            </p>
          </div>
        </div>

        {/* Personal Commission & Attendance Tables */}
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h3 className="font-bold text-sm text-foreground mb-3 flex items-center gap-2">
              <Award className="h-4 w-4 text-emerald-600" />
              <span>My Commission Ledger ({selectedMonth})</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-2">Date</th>
                    <th className="py-2 px-2">Type</th>
                    <th className="py-2 px-2 text-right">Net Basis</th>
                    <th className="py-2 pl-2 text-right">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {summary.commissions.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-2 text-muted-foreground">
                        {new Date(c.createdAt).toLocaleDateString()}
                        {c.saleNumber && <div className="font-mono text-xs text-foreground">{c.saleNumber}</div>}
                      </td>
                      <td className="py-2.5 px-2">
                        <StatusBadge tone={c.commissionAmount >= 0 ? 'success' : 'destructive'}>
                          {c.entryType === 'CLAWBACK_ON_RETURN' ? 'Return Clawback' : 'Earned'}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 px-2 text-right">{fmtRs(c.netSaleBasis)}</td>
                      <td
                        className={`py-2.5 pl-2 text-right font-bold ${
                          c.commissionAmount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {c.commissionAmount >= 0 ? '+' : ''}
                        {fmtRs(c.commissionAmount)}
                      </td>
                    </tr>
                  ))}
                  {summary.commissions.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-muted-foreground">
                        No commission entries recorded in {selectedMonth} yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h3 className="font-bold text-sm text-foreground mb-3 flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-blue-600" />
              <span>My Shift Attendance ({selectedMonth})</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-2">Date</th>
                    <th className="py-2 px-2">Clock In / Out</th>
                    <th className="py-2 px-2">Hours</th>
                    <th className="py-2 pl-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {summary.attendances.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-2 font-semibold">{a.attendanceDate}</td>
                      <td className="py-2.5 px-2 text-muted-foreground">
                        {a.clockInAt ? new Date(a.clockInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                        {' → '}
                        {a.clockOutAt ? new Date(a.clockOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Open'}
                      </td>
                      <td className="py-2.5 px-2 font-semibold">{formatDuration(a.totalWorkedMinutes)}</td>
                      <td className="py-2.5 pl-2">
                        <StatusBadge
                          tone={
                            a.status === 'PRESENT'
                              ? 'success'
                              : a.status === 'LATE' || a.status === 'HALF_DAY'
                                ? 'warning'
                                : 'destructive'
                          }
                        >
                          {a.status}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                  {summary.attendances.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-muted-foreground">
                        No attendance logs for {selectedMonth}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <ClockPunchModal isOpen={showClockModal} onClose={() => setShowClockModal(false)} />
      </PageContainer>
    );
  }

  // ── OWNER & STORE MANAGER FULL VIEW ──
  if (overviewQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading staff attendance, commissions & payroll..." />
      </PageContainer>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <PageContainer>
        <ErrorState description="Staff & payroll operations could not be loaded." />
      </PageContainer>
    );
  }

  const { staff, activeShifts, shifts, activeDrawer, drawers, stats } = overviewQuery.data;
  const seatUsage = seatUsageQuery.data;
  const isSeatLimitReached = Boolean(seatUsage?.isSeatLimitReached);
  const staffProfiles = staffProfilesQuery.data ?? [];
  const attendanceData = attendanceQuery.data;
  const commissionsData = commissionsQuery.data;
  const payrollData = payrollQuery.data;

  const openEditStaffModal = (profile: StaffCompensationProfile) => {
    setEditingStaff(profile);
    setStaffCompForm({
      baseMonthlySalary: String(profile.baseMonthlySalary ?? 0),
      commissionType: profile.commissionType || 'NONE',
      commissionRate: String(profile.commissionRate ?? 0),
      commissionTargetThreshold: String(profile.commissionTargetThreshold ?? 0),
      bankAccountOrWallet: profile.bankAccountOrWallet ?? '',
      pinCode: '',
    });
  };

  return (
    <PageContainer>
      <PageHeader
        title="Staff Attendance, Commissions & Monthly Payroll"
        description="Track POS shift attendance, floor salesperson commissions, and monthly salary settlement with auto-posted expenses."
        eyebrow="HR, Payroll & Operations"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportToolbar
              reportTitle={`Staff Attendance & Payroll Report (${selectedMonth})`}
              filePrefix="Staff_Attendance_Payroll_Report"
              dateRangeLabel={`Period: ${selectedMonth}`}
              columns={[
                { key: 'name', label: 'Staff Member' },
                { key: 'email', label: 'Email' },
                { key: 'role', label: 'Role' },
                { key: 'branch', label: 'Branch' },
                { key: 'baseSalary', label: 'Base Salary (Rs.)', align: 'right' },
                { key: 'commissionType', label: 'Commission Type' },
                { key: 'commissionRate', label: 'Rate', align: 'right' },
              ]}
              rows={staffProfiles.map((p) => ({
                name: p.name,
                email: p.email,
                role: p.role,
                branch: p.storeName ?? 'All Branches',
                baseSalary: Number(p.baseMonthlySalary ?? 0),
                commissionType: p.commissionType || 'NONE',
                commissionRate: Number(p.commissionRate ?? 0),
              }))}
              extraSheets={[
                {
                  name: 'Attendance_Logs',
                  columns: [
                    { key: 'date', label: 'Date' },
                    { key: 'staff', label: 'Staff Member' },
                    { key: 'status', label: 'Status' },
                    { key: 'workedMinutes', label: 'Minutes Worked', align: 'right' },
                  ],
                  rows: (attendanceData?.logs ?? []).map((l) => ({
                    date: l.attendanceDate,
                    staff: l.staffName ?? 'Staff',
                    status: l.status,
                    workedMinutes: l.totalWorkedMinutes ?? 0,
                  })),
                },
              ]}
              summaryKpis={[
                { label: 'Total Staff Profiles', value: String(staffProfiles.length) },
                { label: 'Active Floor Shifts', value: String(activeShifts.length) },
              ]}
            />
            <button
              type="button"
              onClick={() => setShowClockModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Clock In / Out</span>
            </button>
            {seatUsage && (
              <span className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-[13px] font-bold text-muted-foreground">
                Seats: {seatUsage.activeSeats}/{seatUsage.maxUsersPerStore === null ? '∞' : seatUsage.maxUsersPerStore} ({seatUsage.planTier})
              </span>
            )}
            {isSeatLimitReached ? (
              <>
                <button
                  type="button"
                  disabled
                  title={`Seat limit reached (${seatUsage?.activeSeats}/${seatUsage?.maxUsersPerStore} on ${seatUsage?.planTier} plan)`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-muted px-3.5 py-2 text-xs font-bold text-muted-foreground cursor-not-allowed opacity-70"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>+ Add Staff</span>
                </button>
                <Link
                  href="/subscription"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 px-3 py-2 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/25"
                >
                  <Crown className="h-3.5 w-3.5" />
                  <span>Upgrade</span>
                </Link>
              </>
            ) : (
              <Link
                href="/settings/users"
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>+ Add Staff</span>
              </Link>
            )}
          </div>
        }
      />

      {bannerError && (
        <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive flex items-center justify-between">
          <span>{bannerError}</span>
          <button type="button" onClick={() => setBannerError(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {bannerSuccess && (
        <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {bannerSuccess}
          </span>
          <button type="button" onClick={() => setBannerSuccess(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sub-Tabs & Global Period/Branch Filter Bar (Unified Floating Pill Track) */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="dharix-tab-track">
          {(
            [
              { id: 'attendance', label: 'Attendance Logs', icon: CalendarDays },
              { id: 'commissions', label: 'Commissions & Team Config', icon: TrendingUp },
              { id: 'payroll', label: 'Monthly Payroll', icon: Banknote },
              { id: 'duty', label: 'Duty & Drawer Logs', icon: Wallet },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 ${
                  activeTab === tab.id ? 'dharix-tab-active' : 'dharix-tab-idle'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.id === 'payroll' && isTrialPlan && <Lock className="h-3 w-3 text-[#D97706]" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              setPayrollMonth(e.target.value);
            }}
            className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-semibold"
          />
          {isOwner && (user?.stores?.length ?? 0) > 1 && (
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-semibold"
            >
              <option value="ALL">All Branches</option>
              {(user?.stores ?? []).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.city})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* ── TAB 1: ATTENDANCE LOGS ── */}
      {activeTab === 'attendance' && (
        <div className="mt-5 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(attendanceData?.summaryByStaff ?? []).map((st) => (
                <div key={st.staffUserId} className="rounded-2xl border border-border bg-card p-3.5 shadow-sm">
                  <p className="text-xs font-bold text-foreground truncate">{st.staffName}</p>
                  <p className="text-[13px] text-muted-foreground truncate">{st.staffEmail}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-bold">
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                      Present: {st.daysPresent}
                    </span>
                    {st.daysLate > 0 && (
                      <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                        Late: {st.daysLate}
                      </span>
                    )}
                    {st.daysHalf > 0 && (
                      <span className="rounded-md bg-blue-500/15 px-2 py-0.5 text-blue-700 dark:text-blue-300">
                        Half: {st.daysHalf}
                      </span>
                    )}
                    {st.daysAbsent > 0 && (
                      <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-rose-700 dark:text-rose-300">
                        Absent: {st.daysAbsent}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Total Hours: <strong className="text-foreground">{formatDuration(st.totalWorkedMinutes)}</strong>
                  </p>
                </div>
              ))}
            </div>
          </div>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="font-bold text-sm text-foreground">
                  Daily Shift Attendance Matrix ({selectedMonth})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Auto-recorded on POS Register Shift open, 4-digit POS PIN punches, or manager adjustments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setManualAttForm({
                    staffUserId: staffProfiles[0]?.userId ?? '',
                    attendanceDate: getTodayDateValue(),
                    status: 'PRESENT',
                    notes: '',
                  });
                  setShowManualAttModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Mark / Adjust Attendance</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 px-3">Staff Member</th>
                    <th className="py-2 px-3">Branch</th>
                    <th className="py-2 px-3">Clock In</th>
                    <th className="py-2 px-3">Clock Out</th>
                    <th className="py-2 px-3">Hours Worked</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 pl-3">Method &amp; Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {(attendanceData?.logs ?? []).map((log) => (
                    <tr key={log.id} className="hover:bg-muted/20">
                      <td className="py-2.5 pr-3 font-mono font-semibold">{log.attendanceDate}</td>
                      <td className="py-2.5 px-3">
                        <p className="font-bold text-foreground">{log.staffName}</p>
                        <p className="text-xs text-muted-foreground">{log.staffEmail}</p>
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground">{log.storeName}</td>
                      <td className="py-2.5 px-3 font-mono">
                        {log.clockInAt
                          ? new Date(log.clockInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        {log.clockOutAt
                          ? new Date(log.clockOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : log.clockInAt
                            ? 'Active'
                            : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-bold">{formatDuration(log.totalWorkedMinutes)}</td>
                      <td className="py-2.5 px-3">
                        <StatusBadge
                          tone={
                            log.status === 'PRESENT'
                              ? 'success'
                              : log.status === 'LATE' || log.status === 'HALF_DAY'
                                ? 'warning'
                                : log.status === 'ON_LEAVE'
                                  ? 'default'
                                  : 'destructive'
                          }
                        >
                          {log.status}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 pl-3 text-[13px] text-muted-foreground">
                        <span className="font-semibold text-foreground">{log.clockInMethod}</span>
                        {log.notes ? ` · ${log.notes}` : ''}
                      </td>
                    </tr>
                  ))}
                  {(attendanceData?.logs ?? []).length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-muted-foreground">
                        No attendance logs found for {selectedMonth}. Use Clock In / Out or Mark Attendance above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ── TAB 2: COMMISSIONS & TEAM COMPENSATION CONFIG ── */}
      {activeTab === 'commissions' && (
        <div className="mt-5 space-y-6">
          {/* Commission KPIs */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-emerald-500">
              <p className="text-xs uppercase font-bold text-muted-foreground">Net Team Commissions ({selectedMonth})</p>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {fmtRs(commissionsData?.totals.totalNetCommission)}
              </p>
              <p className="text-[13px] text-muted-foreground mt-0.5">
                {commissionsData?.totals.entriesCount ?? 0} ledger entries
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-blue-500">
              <p className="text-xs uppercase font-bold text-muted-foreground">Unsettled Pending Payroll</p>
              <p className="text-xl font-black text-foreground mt-1">
                {fmtRs(commissionsData?.totals.totalUnsettled)}
              </p>
              <p className="text-[13px] text-muted-foreground mt-0.5">Auto-pulled into monthly payroll run</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-rose-500">
              <p className="text-xs uppercase font-bold text-muted-foreground">Return Clawbacks Reversed</p>
              <p className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1">
                -{fmtRs(commissionsData?.totals.totalClawbacks)}
              </p>
              <p className="text-[13px] text-muted-foreground mt-0.5">Automatically deducted on customer returns</p>
            </div>
          </div>

          {/* Staff Compensation Profiles Table */}
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-4">
              <h3 className="font-bold text-sm text-foreground">Staff Salary &amp; Commission Configuration</h3>
              <p className="text-xs text-muted-foreground">
                Configure base monthly salary, commission rate, minimum target threshold, payout wallet/IBAN, and 4-digit POS clock-in PIN.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Staff Member</th>
                    <th className="py-2 px-3">Role / Branch</th>
                    <th className="py-2 px-3 text-right">Base Salary</th>
                    <th className="py-2 px-3">Commission Rule</th>
                    <th className="py-2 px-3">Payout Wallet / IBAN</th>
                    <th className="py-2 px-3">POS PIN</th>
                    <th className="py-2 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {staffProfiles.map((sp) => (
                    <tr key={sp.id} className="hover:bg-muted/20">
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-foreground">{sp.name}</p>
                        <p className="text-xs text-muted-foreground">{sp.email}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-semibold">{sp.role}</span>
                        <div className="text-xs text-muted-foreground">{sp.storeName}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold">{fmtRs(sp.baseMonthlySalary)}</td>
                      <td className="py-2.5 px-3">
                        {sp.commissionType === 'NONE' ? (
                          <span className="text-muted-foreground">No Commission</span>
                        ) : (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            {sp.commissionType === 'FLAT_PER_ITEM'
                              ? `Rs. ${sp.commissionRate} / item`
                              : `${sp.commissionRate}% (${sp.commissionType})`}
                          </span>
                        )}
                        {(sp.commissionTargetThreshold ?? 0) > 0 && (
                          <div className="text-xs text-muted-foreground">
                            Target: {fmtRs(sp.commissionTargetThreshold)}/mo
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[13px] text-muted-foreground">
                        {sp.bankAccountOrWallet || 'Cash / Not set'}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusBadge tone={sp.hasPin ? 'success' : 'default'}>
                          {sp.hasPin ? 'PIN Set' : 'No PIN'}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEditStaffModal(sp)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[13px] font-bold hover:bg-muted"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Configure</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Commission Leaderboard & Ledger */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h3 className="font-bold text-sm text-foreground mb-3 flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-500" />
                <span>Salesperson Commission Leaderboard ({selectedMonth})</span>
              </h3>
              <div className="space-y-2.5">
                {(commissionsData?.leaderboard ?? []).map((row, idx) => (
                  <div
                    key={row.staffUserId}
                    className="flex items-center justify-between rounded-xl border border-border bg-muted/20 p-3 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-primary font-black text-xs">
                        #{idx + 1}
                      </span>
                      <div>
                        <p className="font-bold text-foreground">{row.staffName}</p>
                        <p className="text-xs text-muted-foreground">
                          {row.salesCount} sales · Net Basis {fmtRs(row.netSalesBasis)} · Clawbacks -{fmtRs(row.clawbackCommission)}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-black text-emerald-600 dark:text-emerald-400">{fmtRs(row.netCommission)}</p>
                      <p className="text-xs text-muted-foreground">Unsettled: {fmtRs(row.unsettledCommission)}</p>
                    </div>
                  </div>
                ))}
                {(commissionsData?.leaderboard ?? []).length === 0 && (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No commission entries logged in {selectedMonth}.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h3 className="font-bold text-sm text-foreground mb-3">Commission Audit Ledger ({selectedMonth})</h3>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-2">Staff</th>
                      <th className="py-2 px-2">Type</th>
                      <th className="py-2 px-2 text-right">Commission</th>
                      <th className="py-2 pl-2">Settled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(commissionsData?.entries ?? []).map((e) => (
                      <tr key={e.id}>
                        <td className="py-2 pr-2">
                          <p className="font-semibold text-foreground">{e.staffName}</p>
                          <p className="text-xs text-muted-foreground truncate max-w-[180px]">
                            {e.saleNumber || e.returnReceiptNumber || e.notes}
                          </p>
                        </td>
                        <td className="py-2 px-2">
                          <StatusBadge tone={e.commissionAmount >= 0 ? 'success' : 'destructive'}>
                            {e.entryType === 'CLAWBACK_ON_RETURN' ? 'Clawback' : 'Earned'}
                          </StatusBadge>
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-bold ${
                            e.commissionAmount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {e.commissionAmount >= 0 ? '+' : ''}
                          {fmtRs(e.commissionAmount)}
                        </td>
                        <td className="py-2 pl-2">
                          <span className="text-xs font-bold text-muted-foreground">
                            {e.settled ? 'Paid' : 'Pending'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ── TAB 3: MONTHLY STAFF PAYROLL & PAYSLIPS ── */}
      {activeTab === 'payroll' && (
        <div className="mt-5 space-y-6">
          {isTrialPlan || payrollData?.payrollGatedOnTrial ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300">
                  <Crown className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">
                    Monthly Payroll &amp; Batch Payslips Require a Paid Plan
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    During your 3-day free trial, staff clock-in/out and commission tracking remain fully active. Upgrade to{' '}
                    <strong>Basic, Pro, or Enterprise</strong> to generate monthly payroll runs, auto-post salary expenses to P&amp;L, and print A4/80mm payslips.
                  </p>
                </div>
              </div>
              <Link
                href="/subscription"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-amber-700"
              >
                <Crown className="h-3.5 w-3.5" />
                <span>Upgrade Subscription</span>
              </Link>
            </div>
          ) : (
            <>
              {/* One-Click Generate Monthly Payroll Wizard */}
              <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-sm text-foreground">Generate Monthly Payroll Run</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Automatically pulls Base Salary, attendance absence/half-day deductions, and all unsettled net commissions for the month.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase text-muted-foreground mb-1">
                        Payroll Month
                      </label>
                      <input
                        type="month"
                        value={payrollMonth}
                        onChange={(e) => setPayrollMonth(e.target.value)}
                        className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer pt-4">
                      <input
                        type="checkbox"
                        checked={deductAbsences}
                        onChange={(e) => setDeductAbsences(e.target.checked)}
                        className="rounded border-border"
                      />
                      <span>Deduct Absences (Base / 30)</span>
                    </label>
                    <button
                      type="button"
                      disabled={generatePayrollMutation.isPending}
                      onClick={() => generatePayrollMutation.mutate()}
                      className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
                    >
                      <Banknote className="h-3.5 w-3.5" />
                      <span>{generatePayrollMutation.isPending ? 'Generating...' : 'Generate Draft Payroll'}</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Payroll Runs List */}
              {(payrollData?.runs ?? []).map((run) => (
                <section key={run.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-black text-sm text-foreground">
                          Payroll Run — {run.periodMonth} ({run.storeName})
                        </h4>
                        <StatusBadge tone={run.status === 'PAID' ? 'success' : 'warning'}>{run.status}</StatusBadge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Gross: <strong>{fmtRs(run.totalGrossPayroll)}</strong> · Net Payable:{' '}
                        <strong className="text-emerald-600 dark:text-emerald-400">{fmtRs(run.totalNetPayable)}</strong>
                        {run.paidAt && ` · Paid on ${new Date(run.paidAt).toLocaleDateString()} (Posted to Expenses)`}
                      </p>
                    </div>
                    {run.status !== 'PAID' && (
                      <button
                        type="button"
                        disabled={markPaidMutation.isPending}
                        onClick={() => markPaidMutation.mutate(run.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{markPaidMutation.isPending ? 'Finalizing...' : 'Mark Payroll as Paid & Post Expense'}</span>
                      </button>
                    )}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-2">Staff</th>
                          <th className="py-2 px-2">Attendance</th>
                          <th className="py-2 px-2 text-right">Base Salary</th>
                          <th className="py-2 px-2 text-right">Absence Ded.</th>
                          <th className="py-2 px-2 text-right">Net Comm.</th>
                          <th className="py-2 px-2 text-right">Bonuses (Rs.)</th>
                          <th className="py-2 px-2 text-right">Advance (Rs.)</th>
                          <th className="py-2 px-2">Method</th>
                          <th className="py-2 px-2 text-right">Net Payable</th>
                          <th className="py-2 pl-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {run.items.map((item) => {
                          const draft = draftEdits[item.id] ?? {
                            bonuses: String(item.bonuses),
                            advance: String(item.advanceOrLoanDeduction),
                            method: item.paymentMethod,
                            ref: item.paymentRef ?? '',
                          };
                          return (
                            <tr key={item.id}>
                              <td className="py-2.5 pr-2">
                                <p className="font-bold text-foreground">{item.staffName}</p>
                                <p className="text-xs text-muted-foreground">{item.staffEmail}</p>
                              </td>
                              <td className="py-2.5 px-2 text-[13px] text-muted-foreground">
                                P:{item.daysPresent} / H:{item.daysHalf} / A:{item.daysAbsent}
                              </td>
                              <td className="py-2.5 px-2 text-right">{fmtRs(item.baseSalary)}</td>
                              <td className="py-2.5 px-2 text-right text-rose-600">
                                {item.absenceDeduction > 0 ? `-${fmtRs(item.absenceDeduction)}` : '—'}
                              </td>
                              <td className="py-2.5 px-2 text-right font-semibold text-emerald-600">
                                {fmtRs(item.earnedCommission)}
                              </td>
                              <td className="py-2.5 px-2 text-right">
                                {run.status === 'PAID' ? (
                                  fmtRs(item.bonuses)
                                ) : (
                                  <input
                                    type="number"
                                    min="0"
                                    value={draft.bonuses}
                                    onChange={(e) =>
                                      setDraftEdits((prev) => ({
                                        ...prev,
                                        [item.id]: { ...draft, bonuses: e.target.value },
                                      }))
                                    }
                                    className="w-20 h-7 rounded-lg border border-border bg-background px-2 text-right text-xs"
                                  />
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-right">
                                {run.status === 'PAID' ? (
                                  item.advanceOrLoanDeduction > 0 ? `-${fmtRs(item.advanceOrLoanDeduction)}` : '—'
                                ) : (
                                  <input
                                    type="number"
                                    min="0"
                                    value={draft.advance}
                                    onChange={(e) =>
                                      setDraftEdits((prev) => ({
                                        ...prev,
                                        [item.id]: { ...draft, advance: e.target.value },
                                      }))
                                    }
                                    className="w-20 h-7 rounded-lg border border-border bg-background px-2 text-right text-xs"
                                  />
                                )}
                              </td>
                              <td className="py-2.5 px-2">
                                {run.status === 'PAID' ? (
                                  <span className="font-semibold">{item.paymentMethod}</span>
                                ) : (
                                  <select
                                    value={draft.method}
                                    onChange={(e) =>
                                      setDraftEdits((prev) => ({
                                        ...prev,
                                        [item.id]: { ...draft, method: e.target.value },
                                      }))
                                    }
                                    className="h-7 rounded-lg border border-border bg-background px-1.5 text-[13px]"
                                  >
                                    <option value="CASH">Cash</option>
                                    <option value="BANK_RAAST">Bank / Raast</option>
                                    <option value="EASYPAISA">EasyPaisa</option>
                                    <option value="JAZZCASH">JazzCash</option>
                                  </select>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-right font-black text-foreground">
                                {fmtRs(item.netPayable)}
                              </td>
                              <td className="py-2.5 pl-2 text-right space-x-1.5 whitespace-nowrap">
                                {run.status !== 'PAID' && (
                                  <button
                                    type="button"
                                    disabled={savePayrollItemMutation.isPending}
                                    onClick={() =>
                                      savePayrollItemMutation.mutate({
                                        runId: run.id,
                                        itemId: item.id,
                                        bonuses: Number(draft.bonuses || 0),
                                        advanceOrLoanDeduction: Number(draft.advance || 0),
                                        paymentMethod: draft.method,
                                        paymentRef: draft.ref,
                                      })
                                    }
                                    className="rounded-lg border border-border bg-background px-2 py-1 text-[13px] font-bold hover:bg-muted"
                                  >
                                    Save
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setActivePayslip({ run, item })}
                                  className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-[13px] font-bold text-primary hover:bg-primary/20"
                                >
                                  <Printer className="h-3 w-3" />
                                  <span>Payslip</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}

              {(payrollData?.runs ?? []).length === 0 && (
                <div className="rounded-2xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
                  No payroll runs generated yet. Click <strong>Generate Draft Payroll</strong> above to calculate monthly salaries and commissions.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── TAB 4: DUTY & CASH DRAWER LOGS (Preserved Existing Operations View) ── */}
      {activeTab === 'duty' && (
        <div className="mt-5 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-blue-500">
              <p className="text-xs uppercase font-bold text-muted-foreground">Store Team Members</p>
              <p className="text-xl font-black text-foreground mt-1">{stats.totalStaffCount} Staff</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-emerald-500">
              <p className="text-xs uppercase font-bold text-muted-foreground">Active on Floor Now</p>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {stats.activeOnFloorCount} On Duty
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-amber-500">
              <p className="text-xs uppercase font-bold text-muted-foreground">Total Floor-Time Logged</p>
              <p className="text-xl font-black text-foreground mt-1">
                {formatDuration(stats.totalFloorMinutesLogged)}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm border-t-4 border-t-blue-500">
              <p className="text-xs uppercase font-bold text-muted-foreground">Cash Drawer Session</p>
              <p className="text-xl font-black text-foreground mt-1">{stats.openDrawerStatus}</p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Floor Shift Clock-in */}
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-emerald-600" />
                  <h3 className="font-bold text-sm text-foreground">Floor Duty Clock-In</h3>
                </div>
                <StatusBadge tone={activeShifts.length > 0 ? 'success' : 'default'}>
                  {activeShifts.length} Active
                </StatusBadge>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  clockInMutation.mutate();
                }}
                className="grid gap-2.5 sm:grid-cols-3 items-end"
              >
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
                >
                  <option value="">Current User (Self)</option>
                  {staff.map((m) => (
                    <option key={m.user.id} value={m.user.id}>
                      {m.user.name}
                    </option>
                  ))}
                </select>
                <input
                  value={counterName}
                  onChange={(e) => setCounterName(e.target.value)}
                  placeholder="Counter #1"
                  className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={clockInMutation.isPending}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Clock In</span>
                </button>
              </form>
              <div className="space-y-2">
                {activeShifts.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold">{s.user.name}</p>
                      <p className="text-[13px] text-muted-foreground">
                        {s.counterName} · {formatDuration(s.floorTimeMinutes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => clockOutMutation.mutate(s.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[13px] font-bold text-white"
                    >
                      <Square className="h-3 w-3" />
                      <span>Clock Out</span>
                    </button>
                  </div>
                ))}
                {shifts.slice(0, 6).map((s) => (
                  <div key={s.id} className="flex items-center justify-between border-b border-border/50 py-2 text-xs">
                    <span>
                      <strong>{s.user.name}</strong> · {s.counterName}
                    </span>
                    <span className="text-muted-foreground">{formatDuration(s.floorTimeMinutes)}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* Cash Drawer Session */}
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-blue-600" />
                  <h3 className="font-bold text-sm text-foreground">Register Cash Drawer</h3>
                </div>
                <StatusBadge tone={activeDrawer ? 'success' : 'default'}>
                  {activeDrawer ? 'OPEN' : 'CLOSED'}
                </StatusBadge>
              </div>
              {!activeDrawer ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    openDrawerMutation.mutate();
                  }}
                  className="grid gap-2.5 sm:grid-cols-3"
                >
                  <input
                    type="number"
                    value={openingFloat}
                    onChange={(e) => setOpeningFloat(e.target.value)}
                    placeholder="Opening Float"
                    className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
                  />
                  <input
                    value={drawerRegister}
                    onChange={(e) => setDrawerRegister(e.target.value)}
                    placeholder="Register #1"
                    className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="h-9 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
                  >
                    Open Drawer
                  </button>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl bg-muted/30 p-3 text-xs flex justify-between">
                    <span>Expected Cash in Drawer</span>
                    <strong className="text-emerald-600">{fmtRs(activeDrawer.expectedCash)}</strong>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={actualClosingCash}
                      onChange={(e) => setActualClosingCash(e.target.value)}
                      placeholder="Counted Closing Cash (Rs.)"
                      className="flex-1 h-9 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => closeDrawerMutation.mutate(activeDrawer.id)}
                      className="h-9 rounded-xl bg-amber-600 px-3.5 text-xs font-bold text-white"
                    >
                      Close Drawer
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-1.5 text-xs">
                {drawers.slice(0, 5).map((d) => (
                  <div key={d.id} className="flex items-center justify-between border-b border-border/50 py-1.5">
                    <span>
                      {d.counterName} · {d.user.name}
                    </span>
                    <span className="font-mono text-muted-foreground">
                      Float {fmtRs(Number(d.openingFloat))} · {d.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ── MANUAL ATTENDANCE MODAL ── */}
      {showManualAttModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setShowManualAttModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-black">Mark / Adjust Staff Attendance</h3>
              <button type="button" onClick={() => setShowManualAttModal(false)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Staff Member</label>
                <select
                  value={manualAttForm.staffUserId}
                  onChange={(e) => setManualAttForm((f) => ({ ...f, staffUserId: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3"
                >
                  {staffProfiles.map((sp) => (
                    <option key={sp.userId} value={sp.userId}>
                      {sp.name} ({sp.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Date</label>
                  <input
                    type="date"
                    value={manualAttForm.attendanceDate}
                    onChange={(e) => setManualAttForm((f) => ({ ...f, attendanceDate: e.target.value }))}
                    className="w-full h-9 rounded-xl border border-border bg-background px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Status</label>
                  <select
                    value={manualAttForm.status}
                    onChange={(e) => setManualAttForm((f) => ({ ...f, status: e.target.value }))}
                    className="w-full h-9 rounded-xl border border-border bg-background px-3"
                  >
                    <option value="PRESENT">Present</option>
                    <option value="LATE">Late</option>
                    <option value="HALF_DAY">Half Day</option>
                    <option value="ABSENT">Absent</option>
                    <option value="ON_LEAVE">On Leave</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">Audit Note</label>
                <input
                  type="text"
                  value={manualAttForm.notes}
                  onChange={(e) => setManualAttForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="e.g., Sick leave approved by branch manager"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowManualAttModal(false)}
                className="rounded-xl border border-border px-3.5 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={manualAttMutation.isPending || !manualAttForm.staffUserId}
                onClick={() => manualAttMutation.mutate()}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
              >
                {manualAttMutation.isPending ? 'Saving...' : 'Save Attendance'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── EDIT STAFF SALARY & COMMISSION MODAL ── */}
      {editingStaff && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setEditingStaff(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black">Configure Compensation — {editingStaff.name}</h3>
                <p className="text-[13px] text-muted-foreground">{editingStaff.role} · {editingStaff.storeName}</p>
              </div>
              <button type="button" onClick={() => setEditingStaff(null)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Base Monthly Salary (Rs.)</label>
                  <input
                    type="number"
                    min="0"
                    value={staffCompForm.baseMonthlySalary}
                    onChange={(e) => setStaffCompForm((f) => ({ ...f, baseMonthlySalary: e.target.value }))}
                    className="w-full h-9 rounded-xl border border-border bg-background px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Commission Type</label>
                  <select
                    value={staffCompForm.commissionType}
                    onChange={(e) => setStaffCompForm((f) => ({ ...f, commissionType: e.target.value }))}
                    className="w-full h-9 rounded-xl border border-border bg-background px-3"
                  >
                    <option value="NONE">None</option>
                    <option value="PERCENT_OF_NET_SALE">% of Net Sale</option>
                    <option value="FLAT_PER_ITEM">Flat Rs. / Item</option>
                    <option value="CATEGORY_TIERED">Category Tiered %</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">
                    {staffCompForm.commissionType === 'FLAT_PER_ITEM' ? 'Rate (Rs./item)' : 'Commission Rate (%)'}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={staffCompForm.commissionRate}
                    onChange={(e) => setStaffCompForm((f) => ({ ...f, commissionRate: e.target.value }))}
                    className="w-full h-9 rounded-xl border border-border bg-background px-3"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted-foreground mb-1">Monthly Target Threshold (Rs.)</label>
                  <input
                    type="number"
                    min="0"
                    value={staffCompForm.commissionTargetThreshold}
                    onChange={(e) => setStaffCompForm((f) => ({ ...f, commissionTargetThreshold: e.target.value }))}
                    className="w-full h-9 rounded-xl border border-border bg-background px-3"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">
                  Bank IBAN / EasyPaisa / JazzCash Wallet
                </label>
                <input
                  type="text"
                  value={staffCompForm.bankAccountOrWallet}
                  onChange={(e) => setStaffCompForm((f) => ({ ...f, bankAccountOrWallet: e.target.value }))}
                  placeholder="e.g., EasyPaisa 0311-4455667"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3"
                />
              </div>
              <div>
                <label className="block font-semibold text-muted-foreground mb-1">
                  Update 4-Digit POS Clock-In PIN (Optional)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={staffCompForm.pinCode}
                  onChange={(e) =>
                    setStaffCompForm((f) => ({ ...f, pinCode: e.target.value.replace(/\D/g, '').slice(0, 4) }))
                  }
                  placeholder="Leave blank to keep existing PIN"
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 font-mono"
                />
              </div>
              {editingStaff.role === 'SALESPERSON' && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3 text-amber-500" />
                  Salesperson PIN is used only for shift clock-in/out and cannot approve manager discount/return overrides.
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="rounded-xl border border-border px-3.5 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updateStaffCompMutation.isPending}
                onClick={() => updateStaffCompMutation.mutate()}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
              >
                {updateStaffCompMutation.isPending ? 'Saving...' : 'Save Compensation'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ClockPunchModal isOpen={showClockModal} onClose={() => setShowClockModal(false)} />

      <PayslipModal
        isOpen={Boolean(activePayslip)}
        onClose={() => setActivePayslip(null)}
        companyName={user?.company?.name || user?.activeStore?.name || 'Dharix Retail Store'}
        branchName={activePayslip?.run.storeName || user?.activeStore?.name || 'Main Branch'}
        run={activePayslip?.run ?? null}
        item={activePayslip?.item ?? null}
      />
    </PageContainer>
  );
}
