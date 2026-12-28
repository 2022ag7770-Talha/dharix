import { ApplicationShell } from '@/components/layout/application-shell';
import { ProtectedRoute } from '@/components/layout/protected-route';

export default function SubscriptionLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ProtectedRoute>
      <ApplicationShell>{children}</ApplicationShell>
    </ProtectedRoute>
  );
}
