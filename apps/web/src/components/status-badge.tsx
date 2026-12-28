import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type StatusBadgeProps = {
  children: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'destructive' | 'info';
  className?: string;
};

export function StatusBadge({ children, tone = 'default', className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        {
          'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200':
            tone === 'default',
          'border-emerald-200 bg-[#ECFDF5] text-[#059669] dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-300':
            tone === 'success',
          'border-amber-200 bg-[#FFFBEB] text-[#D97706] dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300':
            tone === 'warning',
          'border-red-200 bg-[#FEF2F2] text-[#DC2626] dark:border-red-800/60 dark:bg-red-950/60 dark:text-red-300':
            tone === 'destructive',
          'border-blue-200 bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-800/60 dark:bg-blue-950/60 dark:text-blue-300':
            tone === 'info',
        },
        className,
      )}
    >
      {children}
    </span>
  );
}
