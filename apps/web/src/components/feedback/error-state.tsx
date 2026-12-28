import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { StateCard } from './state-card';

type ErrorStateProps = {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
};

export function ErrorState({ title = 'Something went wrong', description, action, className }: ErrorStateProps) {
  return (
    <StateCard
      title={title}
      description={description}
      icon={<AlertCircle className="h-5 w-5" aria-hidden="true" />}
      action={action}
      tone="danger"
      className={className}
      role="alert"
    />
  );
}
