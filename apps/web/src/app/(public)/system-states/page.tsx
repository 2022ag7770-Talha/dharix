import { AlertCircle, ArrowRight, FolderOpen } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { NotFoundState } from '@/components/feedback/not-found-state';
import { OfflineStatus } from '@/components/feedback/offline-status';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default function SystemStatesPage() {
  return (
    <PageContainer className="space-y-8 py-10">
      <PageHeader
        eyebrow="System states"
        title="Global application states"
        description="Shared loading, empty, error, and offline foundations for the Dharix workspace."
        actions={
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Back to home
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">Loading</h2>
          <LoadingState label="Syncing workspace" />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">Empty</h2>
          <EmptyState
            title="No records yet"
            description="Create your first item to begin tracking progress and status updates."
            icon={<FolderOpen className="h-6 w-6" aria-hidden="true" />}
            action={
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-95"
              >
                Create item
              </Link>
            }
          />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">Error</h2>
          <ErrorState
            title="Request failed"
            description="The workspace could not load the latest data. Please try again in a moment."
            action={
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-md bg-destructive px-3 py-2 text-sm font-medium text-destructive-foreground hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                Retry
              </button>
            }
          />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">Offline status</h2>
          <div className="flex flex-wrap gap-3">
            <OfflineStatus />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">Not found</h2>
        <NotFoundState className="min-h-[22rem]" />
      </section>
    </PageContainer>
  );
}
