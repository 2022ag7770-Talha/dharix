import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type StatCardProps = {
  label: string;
  value: string;
  detail?: string;
  icon?: ReactNode;
  trend?: 'positive' | 'negative' | 'neutral' | 'warning';
  className?: string;
};

export function StatCard({ label, value, detail, icon, trend = 'neutral', className }: StatCardProps) {
  return (
    <section className={cn('rounded-xl border border-border bg-card p-5 shadow-sm', className)}>
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {icon ? <div className="text-muted-foreground" aria-hidden="true">{icon}</div> : null}
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-card-foreground">{value}</p>
      {detail ? (
        <p className={cn('mt-1.5 text-xs font-medium', {
          'text-success': trend === 'positive',
          'text-destructive': trend === 'negative',
          'text-warning': trend === 'warning',
          'text-muted-foreground': trend === 'neutral',
        })}>
          {detail}
        </p>
      ) : null}
    </section>
  );
}
