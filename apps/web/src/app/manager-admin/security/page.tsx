'use client';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { SecuritySessionsPanel } from '@/components/settings/security-sessions-panel';

export default function ManagerAdminSecurityPage() {
  return (
    <PageContainer>
      <PageHeader
        eyebrow="Dharix Account Manager"
        title="My Security, 2FA & Active Sessions"
        description="Verify your Email or Pakistani Mobile Number (+92), configure 2FA OTP / Authenticator App, update your password, and manage active devices."
      />
      <div className="mt-6">
        <SecuritySessionsPanel />
      </div>
    </PageContainer>
  );
}
