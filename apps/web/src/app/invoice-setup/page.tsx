'use client';

import { PermissionGuard } from '@/components/auth/permission-guard';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { StoreBrandingAndReceiptDesigner } from '@/components/settings/branding-receipt-designer';

export default function InvoiceSetupPage() {
  return (
    <PageContainer>
      <PermissionGuard permission="invoice_setup">
        <PageHeader
          title="Invoice Setup"
          description="Dedicated invoice & receipt studio: choose from 15 templates (80mm, 58mm, A4, A5), toggle Digital E-Receipt QR & FBR block, customize clauses, and test print."
          eyebrow="Invoice Setup"
        />
        <div className="mt-6">
          <StoreBrandingAndReceiptDesigner mode="invoice" />
        </div>
      </PermissionGuard>
    </PageContainer>
  );
}
