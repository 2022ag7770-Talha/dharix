import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StateTone = 'default' | 'muted' | 'danger' | 'success' | 'warning' | 'info';

export type StateCardProps = {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  tone?: StateTone;
  size?: 'default' | 'compact';
  className?: string;
} & HTMLAttributes<HTMLDivElement>;

export function StateCard({
  title,
  description,
  icon,
  action,
  tone = 'default',
  size = 'default',
  className,
  ...props
}: StateCardProps) {
  const toneStyles: Record<StateTone, string> = {
    default: 'border-border bg-card',
    muted: 'border-border bg-surface-muted',
    danger: 'border-destructive/30 bg-destructive/5',
    success: 'border-success/25 bg-success/5',
    warning: 'border-warning/25 bg-warning/5',
    info: 'border-info/25 bg-info/5',
  };

  const iconStyles: Record<StateTone, string> = {
    default: 'border-border bg-muted text-muted-foreground',
    muted: 'border-border bg-muted text-muted-foreground',
    danger: 'border-destructive/25 bg-destructive/10 text-destructive',
    success: 'border-success/25 bg-success/10 text-success',
    warning: 'border-warning/25 bg-warning/10 text-warning',
    info: 'border-info/25 bg-info/10 text-info',
  };

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border px-6 py-8 text-center shadow-sm',
        size === 'compact' ? 'min-h-36' : 'min-h-48',
        toneStyles[tone],
        className,
      )}
      {...props}
    >
      {icon ? (
        <div className={cn('mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full border', iconStyles[tone])} aria-hidden="true">
          {icon}
        </div>
      ) : null}

      <h2 className="text-base font-semibold leading-6 text-foreground">{title}</h2>
      {description ? <div className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{description}</div> : null}
      {action ? <div className="mt-5 flex flex-wrap items-center justify-center gap-3">{action}</div> : null}
    </div>
  );
}
