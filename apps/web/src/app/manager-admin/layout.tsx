import { ManagerAdminShell } from '@/components/layout/manager-admin-shell';
import { ProtectedRoute } from '@/components/layout/protected-route';

export default function ManagerAdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ProtectedRoute>
      <ManagerAdminShell>{children}</ManagerAdminShell>
    </ProtectedRoute>
  );
}
