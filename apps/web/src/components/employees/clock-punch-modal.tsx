'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, KeyRound, LogIn, LogOut, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { resources } from '@/lib/resources';

type ClockPunchModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

function formatWorked(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
}

export function ClockPunchModal({ isOpen, onClose }: ClockPunchModalProps) {
  const queryClient = useQueryClient();
  const pinRef = useRef<HTMLInputElement>(null);
  const [usePinMode, setUsePinMode] = useState(false);
  const [pin, setPin] = useState('');
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['my-employee-summary'],
    queryFn: () => resources.myEmployeeSummary(),
    enabled: isOpen,
  });

  useEffect(() => {
    if (!isOpen) return undefined;
    setFeedback(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && usePinMode) {
      setTimeout(() => pinRef.current?.focus(), 60);
    }
  }, [isOpen, usePinMode]);

  const punchMutation = useMutation({
    mutationFn: (action: 'IN' | 'OUT') =>
      resources.punchAttendance({
        action,
        ...(usePinMode && pin.trim() ? { pin: pin.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      }),
    onSuccess: (res) => {
      setPin('');
      setNotes('');
      setFeedback({
        type: 'success',
        message:
          res.action === 'IN'
            ? `${res.staffName} clocked IN successfully (${res.attendance.status}).`
            : `${res.staffName} clocked OUT — Worked ${formatWorked(res.attendance.totalWorkedMinutes)}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['my-employee-summary'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-logs'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || err?.message || 'Clock punch failed',
      });
    },
  });

  if (!isOpen) return null;

  const today = summaryQuery.data?.todayAttendance;
  const isCurrentlyIn = Boolean(today?.isClockedIn);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-muted/30">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Shift Attendance Clock-In / Out</h3>
              <p className="text-[13px] text-muted-foreground">
                Record your shift punch or use 4-digit PIN on shared counter
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-muted/40 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setUsePinMode(false);
                setFeedback(null);
              }}
              className={`rounded-lg py-1.5 transition-colors ${
                !usePinMode ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              My Account (1-Click)
            </button>
            <button
              type="button"
              onClick={() => {
                setUsePinMode(true);
                setFeedback(null);
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 transition-colors ${
                usePinMode ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Shared Terminal PIN</span>
            </button>
          </div>

          {!usePinMode && (
            <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-muted-foreground">Today&apos;s Status</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                    isCurrentlyIn
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : today?.clockOutAt
                        ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {isCurrentlyIn ? 'Clocked In' : today?.clockOutAt ? 'Shift Completed' : 'Not Clocked In'}
                </span>
              </div>
              {today?.clockInAt && (
                <p className="text-[13px] text-muted-foreground">
                  In: <span className="font-bold text-foreground">{new Date(today.clockInAt).toLocaleTimeString()}</span>
                  {today.clockOutAt && (
                    <>
                      {' · '}Out:{' '}
                      <span className="font-bold text-foreground">{new Date(today.clockOutAt).toLocaleTimeString()}</span>
                      {' · '}Worked:{' '}
                      <span className="font-bold text-emerald-600">{formatWorked(today.totalWorkedMinutes)}</span>
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          {usePinMode && (
            <div className="space-y-2">
              <label className="block text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                Enter Staff 4-Digit POS PIN
              </label>
              <input
                ref={pinRef}
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full h-11 rounded-xl border border-border bg-background px-4 text-center font-mono text-lg tracking-[0.5em] font-black focus:border-primary focus:outline-none"
              />
              <p className="text-xs text-muted-foreground text-center">
                Demo PINs: Owner 1111 · Manager 2222 · Salesperson 3333
              </p>
            </div>
          )}

          <div>
            <label className="block text-[13px] font-semibold text-muted-foreground mb-1">
              Shift Note (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Morning counter handover"
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
            />
          </div>

          {feedback && (
            <div
              className={`rounded-xl border p-3 text-xs font-semibold flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-destructive/30 bg-destructive/10 text-destructive'
              }`}
            >
              {feedback.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
              <span>{feedback.message}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={punchMutation.isPending || (usePinMode ? pin.length !== 4 : isCurrentlyIn)}
              onClick={() => punchMutation.mutate('IN')}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 transition-colors"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Clock In</span>
            </button>
            <button
              type="button"
              disabled={punchMutation.isPending || (usePinMode ? pin.length !== 4 : !isCurrentlyIn)}
              onClick={() => punchMutation.mutate('OUT')}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 text-xs font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-50 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Clock Out</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
