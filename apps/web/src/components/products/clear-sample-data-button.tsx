'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Sparkles, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';

interface ClearSampleDataButtonProps {
  variant?: 'compact' | 'panel';
  onCleared?: () => void;
}

export function ClearSampleDataButton({ variant = 'compact', onCleared }: ClearSampleDataButtonProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canClear = user?.storeRole !== 'SALESPERSON';

  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['sample-data-summary', user?.activeStoreId],
    queryFn: resources.sampleDataSummary,
    enabled: Boolean(user && canClear),
    staleTime: 15_000,
  });

  const clearMutation = useMutation({
    mutationFn: () => resources.clearSampleData(),
    onSuccess: (res) => {
      setFeedback({ type: 'success', message: res.message });
      setConfirmText('');
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['sample-data-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onCleared?.();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || 'Could not clear demo/sample products.',
      });
    },
  });

  if (!canClear) return null;

  const count = summaryQuery.data?.sampleProductCount ?? 0;

  return (
    <>
      {variant === 'panel' ? (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20 p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  Clear Demo / Sample Product Data
                </h3>
                <span className="inline-flex items-center rounded-full bg-amber-200/80 dark:bg-amber-900/60 px-2.5 py-0.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                  {count} sample item{count === 1 ? '' : 's'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                Ready to go live with your real shop inventory? Click below to wipe all pre-loaded sample/demo products
                in one click without affecting your store branding, receipt templates, tax rules, or staff accounts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setOpen(true);
              }}
              disabled={count === 0}
              data-testid="clear-sample-data-btn"
              className="inline-flex items-center gap-2 rounded-xl border border-red-300 bg-[#FEF2F2] hover:bg-red-100 text-[#DC2626] px-4 py-2 text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              <Trash2 className="h-4 w-4" />
              <span>{count === 0 ? 'No Sample Data Left' : `Clear Demo / Sample Data (${count})`}</span>
            </button>
          </div>
          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-[#ECFDF5] border border-emerald-300 text-[#059669]'
                  : 'bg-[#FEF2F2] border border-red-300 text-[#DC2626]'
              }`}
              data-testid="clear-sample-data-feedback"
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="inline-flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setOpen(true);
            }}
            disabled={count === 0}
            data-testid="clear-sample-data-btn"
            title={
              count > 0
                ? `Remove ${count} pre-loaded sample product(s) before uploading your own inventory`
                : 'All demo/sample products have already been cleared'
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Sample Data{count > 0 ? ` (${count})` : ''}</span>
          </button>
          {feedback && (
            <span
              className={`text-xs font-bold ${
                feedback.type === 'success' ? 'text-[#059669]' : 'text-[#DC2626]'
              }`}
              data-testid="clear-sample-data-feedback"
            >
              {feedback.message}
            </span>
          )}
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
            data-testid="clear-sample-data-modal"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-red-50/70 dark:bg-red-950/30">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/50 text-[#DC2626]">
                  <AlertTriangle className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-black text-foreground">Clear Demo / Sample Data?</h3>
                  <p className="text-xs text-muted-foreground">
                    {count} raw sample product{count === 1 ? '' : 's'} tagged for removal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-[#ECFDF5] dark:bg-emerald-950/30 p-3 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                <p className="font-bold">Safe Cleanup Guarantee:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Only pre-loaded demo/sample products (<code className="font-mono">isSampleData</code>) are cleared.</li>
                  <li>Your Store Settings, Branding Theme, Receipt Setup, Tax Rules, and Staff IDs remain untouched.</li>
                  <li>Any sample item already on a completed invoice is safely archived so historical sales never break.</li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-foreground" htmlFor="confirmClearSample">
                  Type <span className="font-mono text-[#DC2626]">CLEAR</span> to confirm:
                </label>
                <input
                  id="confirmClearSample"
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="Type CLEAR"
                  className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm font-mono font-bold focus:border-[#DC2626] focus:ring-2 focus:ring-red-500/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={confirmText.trim().toUpperCase() !== 'CLEAR' || clearMutation.isPending}
                  onClick={() => clearMutation.mutate()}
                  data-testid="confirm-clear-sample-data-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white px-4 py-2 text-xs font-bold shadow-sm transition-all disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{clearMutation.isPending ? 'Clearing...' : 'Clear Sample Products'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
