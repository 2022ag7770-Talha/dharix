import { ProtectedRoute } from '@/components/layout/protected-route';
import { SuperAdminShell } from '@/components/layout/super-admin-shell';

export default function SuperAdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ProtectedRoute>
      <SuperAdminShell>{children}</SuperAdminShell>
    </ProtectedRoute>
  );
}
