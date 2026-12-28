import { ArrowLeft, Compass, Home, SearchX } from 'lucide-react';
import Link from 'next/link';
import { StateCard } from './state-card';

type NotFoundStateProps = {
  title?: string;
  description?: string;
  homeHref?: string;
  fallbackHref?: string;
  className?: string;
};

export function NotFoundState({
  title = 'Page not found',
  description = 'The page you were looking for no longer exists or may have moved.',
  homeHref = '/',
  fallbackHref = '/dashboard',
  className,
}: NotFoundStateProps) {
  return (
    <StateCard
      title={title}
      description={
        <span className="block">
          {description}
          <span className="mt-3 block text-muted-foreground/90">
            Try a different route or return to the dashboard to continue.
          </span>
        </span>
      }
      icon={<SearchX className="h-5 w-5" aria-hidden="true" />}
      tone="muted"
      action={
        <>
          <Link
            href={homeHref}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            Home
          </Link>
          <Link
            href={fallbackHref}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            Open dashboard
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-transparent px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </Link>
        </>
      }
      className={className}
    />
  );
}
