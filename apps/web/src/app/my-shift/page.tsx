'use client';

import { useQuery } from '@tanstack/react-query';
import { Calendar, CheckCircle2, Clock } from 'lucide-react';
import { useState } from 'react';
import { ClockPunchModal } from '@/components/employees/clock-punch-modal';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { resources } from '@/lib/resources';

function formatMinutes(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

export default function MyShiftPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [showPunchModal, setShowPunchModal] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['my-employee-summary', month],
    queryFn: () => resources.myEmployeeSummary(month),
  });

  if (summaryQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading your shift & attendance log..." />
      </PageContainer>
    );
  }

  if (summaryQuery.isError || !summaryQuery.data) {
    return (
      <PageContainer>
        <ErrorState description="Unable to load your personal shift & attendance records." />
      </PageContainer>
    );
  }

  const data = summaryQuery.data;
  const isClockedIn = Boolean(data.todayAttendance?.isClockedIn);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Counter Desk"
        title="My Shift & Attendance"
        description="Clock in/out of your counter shift and review your personal monthly attendance hours."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="h-9 rounded-xl border border-border bg-card px-3 text-sm font-semibold"
            />
            <button
              type="button"
              onClick={() => setShowPunchModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all"
            >
              <Clock className="h-4 w-4" />
              <span>{isClockedIn ? 'Clock Out Now' : 'Clock In Now'}</span>
            </button>
          </div>
        }
      />

      {/* Personal Attendance KPIs */}
      <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Today&apos;s Status</p>
          <p className="mt-1.5 text-lg font-black text-foreground flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${isClockedIn ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
            <span>{isClockedIn ? 'Clocked In' : 'Off Shift'}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {data.todayAttendance?.clockInAt
              ? `In: ${new Date(data.todayAttendance.clockInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              : 'No punch recorded today'}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Days Present</p>
          <p className="mt-1.5 text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
            {data.stats.daysPresent}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Late: {data.stats.daysLate} · Half-Day: {data.stats.daysHalf}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Hours Worked</p>
          <p className="mt-1.5 text-2xl font-black text-foreground tabular-nums">
            {formatMinutes(data.stats.totalWorkedMinutes)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Selected period ({month})</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Assigned Branch</p>
          <p className="mt-1.5 text-base font-black text-foreground truncate">
            {data.profile?.storeName || 'Active Store'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{data.profile?.name}</p>
        </div>
      </section>

      {/* Personal Attendance Log Table */}
      <section className="mt-6 rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
        <div className="border-b border-border px-5 py-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-primary" />
            <h2 className="text-base font-bold text-foreground">Personal Attendance History ({month})</h2>
          </div>
          <span className="text-xs font-semibold text-muted-foreground">
            {data.attendances.length} log(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Clock In</th>
                <th className="px-4 py-3">Clock Out</th>
                <th className="px-4 py-3">Worked</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Method</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.attendances.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No attendance logs recorded for {month}. Click &ldquo;Clock In Now&rdquo; to start your shift.
                  </td>
                </tr>
              ) : (
                data.attendances.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono font-semibold whitespace-nowrap">{row.attendanceDate}</td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      {row.clockInAt
                        ? new Date(row.clockInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      {row.clockOutAt
                        ? new Date(row.clockOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : 'Active'}
                    </td>
                    <td className="px-4 py-3 font-semibold whitespace-nowrap tabular-nums">
                      {formatMinutes(row.totalWorkedMinutes)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{row.clockInMethod}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ClockPunchModal
        isOpen={showPunchModal}
        onClose={() => setShowPunchModal(false)}
      />
    </PageContainer>
  );
}
