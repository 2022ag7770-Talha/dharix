import type { ReactNode, ComponentType } from 'react';
import React from 'react';
import { StateCard } from './state-card';

type EmptyStateProps = {
  title: string;
  description?: string;
  icon?: ReactNode | ComponentType<React.SVGProps<SVGSVGElement>>;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ title, description, icon, action, className }: EmptyStateProps) {
  const resolvedIcon = typeof icon === 'function' ? React.createElement(icon as ComponentType<React.SVGProps<SVGSVGElement>>) : icon;

  return (
    <StateCard
      title={title}
      description={description}
      icon={resolvedIcon}
      action={action}
      tone="muted"
      className={className}
    />
  );
}
