import { Construction } from 'lucide-react';
import { EmptyState } from './feedback/empty-state';
import { PageContainer } from './layout/page-container';
import { PageHeader } from './layout/page-header';

type ModulePlaceholderProps = {
  title: string;
  description: string;
};

export function ModulePlaceholder({ title, description }: ModulePlaceholderProps) {
  return (
    <PageContainer>
      <PageHeader title={title} description={description} eyebrow="DHARIX workspace" />
      <div className="mt-6">
        <EmptyState icon={<Construction className="h-6 w-6" />} title="Module foundation ready" description="This workspace is reserved for the next product slice." />
      </div>
    </PageContainer>
  );
}