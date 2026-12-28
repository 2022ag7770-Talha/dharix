import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { StateCard } from './state-card';

type LoadingStateProps = {
  label?: string;
  className?: string;
};

export function LoadingState({ label = 'Loading', className }: LoadingStateProps) {
  return (
    <StateCard
      title={label}
      description="Please wait while the workspace prepares the latest information."
      icon={<Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
      tone="info"
      size="compact"
      className={cn('min-h-40', className)}
      role="status"
      aria-live="polite"
    />
  );
}
