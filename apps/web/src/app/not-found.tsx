import { NotFoundState } from '@/components/feedback/not-found-state';
import { PageContainer } from '@/components/layout/page-container';

export default function NotFound() {
  return (
    <main className="min-h-screen bg-background">
      <PageContainer className="flex min-h-screen items-center justify-center py-16">
        <div className="w-full max-w-3xl">
          <NotFoundState />
        </div>
      </PageContainer>
    </main>
  );
}
