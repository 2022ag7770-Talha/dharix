'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit2,
  KeyRound,
  MessageCircle,
  Percent,
  Plus,
  Power,
  Save,
  ShieldCheck,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { PermissionGuard } from '@/components/auth/permission-guard';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { resources } from '@/lib/resources';
import { RECEIPT_TEMPLATE_PRESETS, STORE_THEME_PRESETS } from '@/lib/store-theme';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

export type ManagerAdminSection = 'companies' | 'staff-ids' | 'trials' | 'onboarding';
type DetailTab = 'staff' | 'branches' | 'tax-security' | 'subscription' | 'health';

const MANAGER_SECTION_META: Record<ManagerAdminSection, { eyebrow: string; title: string; description: string }> = {
  companies: {
    eyebrow: 'Dharix Account Manager',
    title: 'Assigned Client Companies',
    description:
      'Scoped client portfolio assigned to your account — manage Staff IDs, branches, Invoice Setup, GST/FBR rules, and trial support in real time.',
  },
  'staff-ids': {
    eyebrow: 'Store Account Recovery',
    title: 'Store Staff IDs & Recovery',
    description:
      'Create, edit, activate/deactivate, or reset Owner IDs (OWN-xxx), Manager IDs (MGR-xxx), Salesperson IDs (SLS-xxx), passwords, and 4-digit PINs.',
  },
  trials: {
    eyebrow: 'Retention & Renewals',
    title: 'Expiring Trials & Renewals',
    description:
      'Track trial expiration dates across your assigned stores, grant +3d / +7d trial extensions, and send 1-click WhatsApp renewal reminders.',
  },
  onboarding: {
    eyebrow: 'Store Readiness',
    title: 'Client Onboarding & Sync Health',
    description:
      'Inspect offline sync conflicts, low-stock reorder alerts, branch Invoice Setup templates, and onboarding completion checklists.',
  },
};

function defaultTabForSection(section: ManagerAdminSection): DetailTab {
  if (section === 'trials') return 'subscription';
  if (section === 'onboarding') return 'health';
  return 'staff';
}

export function ManagerAdminWorkspace({ section = 'companies' }: { section?: ManagerAdminSection }) {
  const queryClient = useQueryClient();
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [detailTab, setDetailTab] = useState<DetailTab>(() => defaultTabForSection(section));
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDetailTab(defaultTabForSection(section));
  }, [section]);

  // ── TAB 1: Create / Edit Staff ID state ──
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON'>('SALESPERSON');
  const [staffCode, setStaffCode] = useState('');
  const [staffPin, setStaffPin] = useState('');

  const [editingStaff, setEditingStaff] = useState<{
    id: string;
    name: string;
    role: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
    storeStaffCode: string;
    newPassword: string;
    newPinCode: string;
    isActive: boolean;
  } | null>(null);

  // ── TAB 2: Create / Edit Branch & Store Setup state ──
  const [showAddBranch, setShowAddBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCity, setNewBranchCity] = useState('Lahore');
  const [newBranchAddress, setNewBranchAddress] = useState('');
  const [newBranchPhone, setNewBranchPhone] = useState('');
  const [newBranchTheme, setNewBranchTheme] = useState('CLASSIC_NAVY');

  const [editingBranch, setEditingBranch] = useState<{
    id: string;
    displayName: string;
    tagline: string;
    city: string;
    address: string;
    phone: string;
    registerNumber: string;
    themePreset: string;
    selectedTemplateId: string;
    enableDigitalInvoiceQr: boolean;
    fbrIntegrationEnabled: boolean;
    showStoreLogo: boolean;
    showCustomerAndKhataBalance: boolean;
    showImeiSerials: boolean;
    customFooterPolicy: string;
    termsText: string;
  } | null>(null);

  // ── TAB 3: Tax, GST & Security state ──
  const [taxForm, setTaxForm] = useState<{
    ntn: string;
    strn: string;
    fbrPosId: string;
    isFbrEnabled: boolean;
    defaultTaxRate: string;
    maxSalespersonDiscountPercent: string;
    requireManagerPinForReturns: boolean;
    blindShiftClose: boolean;
  } | null>(null);
  const [newSlabName, setNewSlabName] = useState('');
  const [newSlabRate, setNewSlabRate] = useState('18');
  const [newSlabDefault, setNewSlabDefault] = useState(false);

  // ── Queries ──
  const companiesQuery = useQuery({
    queryKey: ['manager-admin-companies'],
    queryFn: resources.managerAdminCompanies,
  });

  const companies = companiesQuery.data?.companies ?? [];
  const activeCompany = companies.find((c) => c.id === selectedCompanyId) ?? companies[0] ?? null;
  const activeCompanyId = activeCompany?.id ?? '';

  const staffQuery = useQuery({
    queryKey: ['manager-admin-staff', activeCompanyId],
    queryFn: () => resources.managerAdminCompanyStaffIds(activeCompanyId),
    enabled: Boolean(activeCompanyId),
  });

  const branchesQuery = useQuery({
    queryKey: ['manager-admin-branches', activeCompanyId],
    queryFn: () => resources.managerAdminBranches(activeCompanyId),
    enabled: Boolean(activeCompanyId) && detailTab === 'branches',
  });

  const taxSecQuery = useQuery({
    queryKey: ['manager-admin-tax-security', activeCompanyId],
    queryFn: () => resources.managerAdminTaxSecurity(activeCompanyId),
    enabled: Boolean(activeCompanyId) && detailTab === 'tax-security',
  });

  const healthQuery = useQuery({
    queryKey: ['manager-admin-health', activeCompanyId],
    queryFn: () => resources.managerAdminCompanyHealth(activeCompanyId),
    enabled: Boolean(activeCompanyId) && detailTab === 'health',
  });

  useEffect(() => {
    if (taxSecQuery.data) {
      setTaxForm({
        ntn: taxSecQuery.data.ntn || '',
        strn: taxSecQuery.data.strn || '',
        fbrPosId: taxSecQuery.data.fbrPosId || '',
        isFbrEnabled: Boolean(taxSecQuery.data.isFbrEnabled),
        defaultTaxRate: String(taxSecQuery.data.defaultTaxRate ?? 0),
        maxSalespersonDiscountPercent: String(taxSecQuery.data.maxSalespersonDiscountPercent ?? 5),
        requireManagerPinForReturns: Boolean(taxSecQuery.data.requireManagerPinForReturns),
        blindShiftClose: Boolean(taxSecQuery.data.blindShiftClose),
      });
    }
  }, [taxSecQuery.data]);

  // ── Mutations ──
  const createStaffMutation = useMutation({
    mutationFn: () =>
      resources.managerAdminCreateStaffId(activeCompanyId, {
        name: staffName.trim(),
        email: staffEmail.trim(),
        password: staffPassword,
        role: staffRole,
        ...(staffCode.trim() ? { storeStaffCode: staffCode.trim().toUpperCase() } : {}),
        ...(staffPin.trim() ? { pinCode: staffPin.trim() } : {}),
      }),
    onSuccess: (created) => {
      setShowAddStaff(false);
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffCode('');
      setStaffPin('');
      setNotice({ type: 'ok', text: `Created Staff ID ${created.storeStaffCode} for ${activeCompany?.name}.` });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-staff', activeCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-companies'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice({ type: 'err', text: msg || 'Failed to create Staff ID' });
    },
  });

  const updateStaffMutation = useMutation({
    mutationFn: (payload: {
      storeUserId: string;
      data: {
        name?: string;
        role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
        storeStaffCode?: string;
        newPassword?: string;
        newPinCode?: string;
        isActive?: boolean;
      };
    }) => resources.managerAdminUpdateStaffId(activeCompanyId, payload.storeUserId, payload.data),
    onSuccess: (res) => {
      setEditingStaff(null);
      setNotice({ type: 'ok', text: `Updated Staff ID ${res.storeStaffCode || ''} — synced live to store panels.` });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-staff', activeCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-companies'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice({ type: 'err', text: msg || 'Failed to update Staff ID' });
    },
  });

  const createBranchMutation = useMutation({
    mutationFn: () =>
      resources.managerAdminCreateBranch(activeCompanyId, {
        name: newBranchName.trim(),
        displayName: newBranchName.trim(),
        city: newBranchCity.trim() || 'Lahore',
        address: newBranchAddress.trim() || undefined,
        phone: newBranchPhone.trim() || undefined,
        themePreset: newBranchTheme,
      }),
    onSuccess: () => {
      setShowAddBranch(false);
      setNewBranchName('');
      setNewBranchAddress('');
      setNewBranchPhone('');
      setNotice({ type: 'ok', text: 'New branch created and synced live to the company workspace.' });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-branches', activeCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-companies'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice({ type: 'err', text: msg || 'Failed to create branch' });
    },
  });

  const updateBranchMutation = useMutation({
    mutationFn: (payload: { storeId: string; data: Record<string, unknown> }) =>
      resources.managerAdminUpdateBranch(activeCompanyId, payload.storeId, payload.data),
    onSuccess: () => {
      setEditingBranch(null);
      setNotice({ type: 'ok', text: 'Branch branding & Invoice Setup updated — synced live to Owner & POS panels.' });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-branches', activeCompanyId] });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-companies'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice({ type: 'err', text: msg || 'Failed to update branch settings' });
    },
  });

  const updateTaxSecMutation = useMutation({
    mutationFn: (payload: Parameters<typeof resources.managerAdminUpdateTaxSecurity>[1]) =>
      resources.managerAdminUpdateTaxSecurity(activeCompanyId, payload),
    onSuccess: () => {
      setNewSlabName('');
      setNotice({ type: 'ok', text: 'Tax, FBR & Security settings saved — synced live to POS & Settings.' });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-tax-security', activeCompanyId] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setNotice({ type: 'err', text: msg || 'Failed to save tax & security rules' });
    },
  });

  const extendTrialMutation = useMutation({
    mutationFn: (days: number) => resources.managerAdminExtendTrial(activeCompanyId, days),
    onSuccess: (_res, days) => {
      setNotice({ type: 'ok', text: `Extended trial/access by +${days} days for ${activeCompany?.name}.` });
      queryClient.invalidateQueries({ queryKey: ['manager-admin-companies'] });
    },
  });

  const meta = MANAGER_SECTION_META[section];

  return (
    <PageContainer>
      <PermissionGuard permission="manager_admin">
        <PageHeader eyebrow={meta.eyebrow} title={meta.title} description={meta.description} />

        {notice && (
          <div
            className={`mt-4 rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between ${
              notice.type === 'ok'
                ? 'border-emerald-200 bg-[#ECFDF5] text-[#059669] dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-red-200 bg-[#FEF2F2] text-[#DC2626] dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-xs font-bold hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {companiesQuery.isLoading ? (
          <LoadingState label="Loading assigned client companies..." />
        ) : companiesQuery.isError ? (
          <ErrorState description="Unable to load assigned companies." />
        ) : companies.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-2">
            <ShieldCheck className="h-9 w-9 mx-auto text-muted-foreground opacity-50" />
            <h2 className="text-sm font-black text-foreground">No Client Companies Assigned Yet</h2>
            <p className="text-xs text-muted-foreground">
              Ask the Platform Super Admin to assign client retail companies to your Dharix Manager account.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Sidebar: Assigned Companies List */}
            <aside className="min-w-0 lg:col-span-3 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground px-1">
                Your Assigned Companies ({companies.length})
              </p>
              {companies.map((c) => {
                const selected = activeCompany?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCompanyId(c.id)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all space-y-1.5 ${
                      selected
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] dark:bg-blue-950/40 ring-2 ring-blue-600/15'
                        : 'border-border bg-card hover:border-blue-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-foreground truncate flex items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400 shrink-0" />
                        <span>{c.name}</span>
                      </span>
                      <span className="rounded bg-[#ECFDF5] dark:bg-emerald-950/60 px-2 py-0.5 text-xs font-bold text-[#059669] dark:text-emerald-300 shrink-0">
                        {c.planTier}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      Owner: {c.ownerName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {c.storesCount} branches · <strong>{c.staffCount} staff</strong> · {c.subscriptionStatus}
                    </p>
                  </button>
                );
              })}
            </aside>

            {/* Right Main Panel: 5-Tab Scoped Tenant Management */}
            {activeCompany && (
              <div className="min-w-0 lg:col-span-9 space-y-4">
                {/* Summary Header Card */}
                <div className="rounded-2xl border border-border bg-card p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-black text-foreground">{activeCompany.name}</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {activeCompany.planTier} Plan ({activeCompany.subscriptionStatus}) · {activeCompany.storesCount}{' '}
                      Active Branches · {activeCompany.staffCount} Store Staff · Expiry:{' '}
                      {new Date(activeCompany.currentPeriodEndsAt || activeCompany.trialEndsAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={extendTrialMutation.isPending}
                      onClick={() => extendTrialMutation.mutate(3)}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold hover:bg-muted"
                    >
                      <Clock className="h-3.5 w-3.5 text-[#D97706]" />
                      <span>+3d Trial</span>
                    </button>
                    <button
                      type="button"
                      disabled={extendTrialMutation.isPending}
                      onClick={() => extendTrialMutation.mutate(7)}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold hover:bg-muted"
                    >
                      <Clock className="h-3.5 w-3.5 text-[#059669]" />
                      <span>+7d Extension</span>
                    </button>
                    <a
                      href={buildWhatsAppUrl(
                        activeCompany.ownerPhone || '',
                        `Assalam-o-Alaikum ${activeCompany.ownerName},\n\nFriendly reminder from your Dharix Account Manager regarding *${activeCompany.name}* (${activeCompany.planTier} Plan · Status: ${activeCompany.subscriptionStatus}).\nExpiry Date: ${new Date(activeCompany.currentPeriodEndsAt || activeCompany.trialEndsAt).toLocaleDateString()}.\n\nPlease visit /subscription to renew via JazzCash, EasyPaisa, or Raast Bank Transfer so your POS counters stay uninterrupted.`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>WhatsApp Reminder</span>
                    </a>
                  </div>
                </div>

                {/* Unified 5-Tab Pill Track */}
                <div className="dharix-tab-track">
                  {(
                    [
                      { id: 'staff', label: `Owner & Staff IDs (${(staffQuery.data ?? []).length})`, icon: KeyRound },
                      { id: 'branches', label: 'Branches & Store Setup', icon: Store },
                      { id: 'tax-security', label: 'Tax, GST & Security', icon: Percent },
                      { id: 'subscription', label: 'Subscription & Trial', icon: CreditCard },
                      { id: 'health', label: 'Sync Health & Alerts', icon: Activity },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDetailTab(t.id)}
                        className={`inline-flex items-center gap-1.5 ${
                          detailTab === t.id ? 'dharix-tab-active' : 'dharix-tab-idle'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* ── TAB 1: OWNER & STAFF IDS (STORE ROLES ONLY) ── */}
                {detailTab === 'staff' && (
                  <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        Manage Store Owner (<code className="font-mono">OWN-xxx</code>), Manager (
                        <code className="font-mono">MGR-xxx</code>), and Salesperson (
                        <code className="font-mono">SLS-xxx</code>) login IDs. Platform accounts are strictly excluded.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowAddStaff((v) => !v)}
                        className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3.5 py-2 text-xs font-bold text-white shadow-sm"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{showAddStaff ? 'Close' : 'Add Staff ID'}</span>
                      </button>
                    </div>

                    {showAddStaff && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          createStaffMutation.mutate();
                        }}
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-[#EFF6FF]/60 dark:bg-blue-950/20 p-4"
                      >
                        <input
                          required
                          value={staffName}
                          onChange={(e) => setStaffName(e.target.value)}
                          placeholder="Full Name *"
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                        />
                        <input
                          required
                          type="email"
                          value={staffEmail}
                          onChange={(e) => setStaffEmail(e.target.value)}
                          placeholder="Email *"
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                        />
                        <input
                          required
                          type="password"
                          minLength={6}
                          value={staffPassword}
                          onChange={(e) => setStaffPassword(e.target.value)}
                          placeholder="Password (min 6) *"
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                        />
                        <select
                          value={staffRole}
                          onChange={(e) =>
                            setStaffRole(e.target.value as 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON')
                          }
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm font-semibold"
                        >
                          <option value="COMPANY_OWNER">COMPANY_OWNER (OWN-xxx)</option>
                          <option value="STORE_MANAGER">STORE_MANAGER (MGR-xxx)</option>
                          <option value="SALESPERSON">SALESPERSON (SLS-xxx)</option>
                        </select>
                        <input
                          value={staffCode}
                          onChange={(e) => setStaffCode(e.target.value.toUpperCase())}
                          placeholder="Custom ID (optional, e.g. MGR-002)"
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 font-mono text-sm uppercase"
                        />
                        <input
                          maxLength={4}
                          value={staffPin}
                          onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="4-digit PIN (optional)"
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 font-mono text-sm"
                        />
                        <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                          <button
                            type="submit"
                            disabled={createStaffMutation.isPending}
                            className="h-10 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-sm font-semibold text-white"
                          >
                            {createStaffMutation.isPending ? 'Saving...' : 'Create Staff ID'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-800/70 text-xs font-bold uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="px-3 py-3 whitespace-nowrap">Staff ID</th>
                            <th className="px-3 py-3">Name &amp; Email</th>
                            <th className="px-3 py-3 whitespace-nowrap">Role</th>
                            <th className="px-3 py-3 whitespace-nowrap">Branch</th>
                            <th className="px-3 py-3 text-right whitespace-nowrap">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {(staffQuery.data ?? []).map((s) => (
                            <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="px-3 py-3 whitespace-nowrap">
                                <span className="inline-block whitespace-nowrap rounded-md bg-[#EFF6FF] dark:bg-blue-950/70 px-2 py-0.5 font-mono text-xs font-bold text-[#1D4ED8] dark:text-blue-300">
                                  {s.storeStaffCode || '—'}
                                </span>
                              </td>
                              <td className="px-3 py-3 max-w-[190px]">
                                <p className="font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                                  <span className="truncate">{s.name}</span>
                                  {!s.isActive && (
                                    <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 text-xs font-bold text-[#DC2626]">
                                      Inactive
                                    </span>
                                  )}
                                </p>
                                <p className="text-xs text-slate-600 dark:text-slate-300 truncate">{s.email}</p>
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                                  {s.role.replace('COMPANY_', '').replace('STORE_', '')}
                                </span>
                              </td>
                              <td className="px-3 py-3 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {s.storeName}
                              </td>
                              <td className="px-3 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={updateStaffMutation.isPending}
                                    onClick={() =>
                                      updateStaffMutation.mutate({
                                        storeUserId: s.id,
                                        data: { isActive: !s.isActive },
                                      })
                                    }
                                    title={s.isActive ? 'Deactivate staff login' : 'Reactivate staff login'}
                                    className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-bold transition-colors ${
                                      s.isActive
                                        ? 'border-amber-300 bg-[#FFFBEB] text-[#D97706] hover:bg-amber-600 hover:text-white dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                        : 'border-emerald-300 bg-[#ECFDF5] text-[#059669] hover:bg-emerald-600 hover:text-white dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    }`}
                                  >
                                    <Power className="h-3 w-3 shrink-0" />
                                    <span>{s.isActive ? 'Disable' : 'Enable'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingStaff({
                                        id: s.id,
                                        name: s.name,
                                        role: s.role,
                                        storeStaffCode: s.storeStaffCode || '',
                                        newPassword: '',
                                        newPinCode: '',
                                        isActive: s.isActive,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-blue-300 hover:bg-[#EFF6FF] dark:hover:bg-blue-950/40 transition-colors"
                                  >
                                    <Edit2 className="h-3.5 w-3.5 shrink-0" />
                                    <span>Reset / Edit</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ── TAB 2: BRANCHES & STORE / INVOICE SETUP ── */}
                {detailTab === 'branches' && (
                  <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-foreground">
                          Store Branches, White-Label Branding &amp; Invoice Setup
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Active Branches: <strong>{branchesQuery.data?.activeStoresCount ?? activeCompany.storesCount}</strong> /{' '}
                          {activeCompany.maxStores === null ? 'Unlimited' : activeCompany.maxStores} ({activeCompany.planTier})
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={
                          activeCompany.maxStores !== null &&
                          (branchesQuery.data?.activeStoresCount ?? activeCompany.storesCount) >= activeCompany.maxStores
                        }
                        onClick={() => setShowAddBranch((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{showAddBranch ? 'Close' : 'Create Branch'}</span>
                      </button>
                    </div>

                    {showAddBranch && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          createBranchMutation.mutate();
                        }}
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-[#EFF6FF]/60 dark:bg-blue-950/20 p-4"
                      >
                        <input
                          required
                          value={newBranchName}
                          onChange={(e) => setNewBranchName(e.target.value)}
                          placeholder="Branch Name * (e.g. Clifton Outlet)"
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                        />
                        <input
                          value={newBranchCity}
                          onChange={(e) => setNewBranchCity(e.target.value)}
                          placeholder="City (e.g. Karachi)"
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                        />
                        <input
                          value={newBranchPhone}
                          onChange={(e) => setNewBranchPhone(e.target.value)}
                          placeholder="Phone"
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                        />
                        <input
                          value={newBranchAddress}
                          onChange={(e) => setNewBranchAddress(e.target.value)}
                          placeholder="Branch Address"
                          className="h-10 sm:col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                        />
                        <select
                          value={newBranchTheme}
                          onChange={(e) => setNewBranchTheme(e.target.value)}
                          className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm font-semibold"
                        >
                          {STORE_THEME_PRESETS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                        <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                          <button
                            type="submit"
                            disabled={createBranchMutation.isPending}
                            className="h-10 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-sm font-semibold text-white"
                          >
                            {createBranchMutation.isPending ? 'Creating...' : 'Save New Branch'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {(branchesQuery.data?.branches ?? []).map((b) => {
                        const rc = (b.receiptConfig ?? {}) as Record<string, unknown>;
                        const tplId = String(rc.selectedTemplateId || rc.templateId || 'DHARIX_DEFAULT_80MM');
                        return (
                          <div key={b.id} className="rounded-xl border border-border bg-background p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-black text-foreground flex items-center gap-1.5 truncate">
                                  <Store className="h-4 w-4 text-[#1D4ED8] shrink-0" />
                                  <span className="truncate">{b.displayName}</span>
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {b.city} · {b.registerNumber} {b.phone ? `· ${b.phone}` : ''}
                                </p>
                              </div>
                              <span
                                className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                                  b.isActive
                                    ? 'bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-[#FEF2F2] text-[#DC2626] dark:bg-red-950/60 dark:text-red-300'
                                }`}
                              >
                                {b.isActive ? 'Active' : 'Inactive'}
                              </span>
                            </div>

                            {b.address && <p className="text-xs text-muted-foreground">{b.address}</p>}

                            <div className="flex flex-wrap gap-1.5 text-xs">
                              <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono font-bold">
                                {b.themePreset}
                              </span>
                              <span className="rounded bg-[#EFF6FF] dark:bg-blue-950/60 px-2 py-0.5 font-mono font-bold text-[#1D4ED8] dark:text-blue-300">
                                {tplId}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
                              <button
                                type="button"
                                disabled={updateBranchMutation.isPending}
                                onClick={() =>
                                  updateBranchMutation.mutate({
                                    storeId: b.id,
                                    data: { isActive: !b.isActive },
                                  })
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold hover:bg-muted"
                              >
                                <Power className="h-3 w-3" />
                                <span>{b.isActive ? 'Deactivate' : 'Activate'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingBranch({
                                    id: b.id,
                                    displayName: b.displayName,
                                    tagline: b.tagline || '',
                                    city: b.city,
                                    address: b.address || '',
                                    phone: b.phone || '',
                                    registerNumber: b.registerNumber,
                                    themePreset: b.themePreset || 'CLASSIC_NAVY',
                                    selectedTemplateId: tplId,
                                    enableDigitalInvoiceQr: Boolean(rc.enableDigitalInvoiceQr ?? true),
                                    fbrIntegrationEnabled: Boolean(rc.fbrIntegrationEnabled ?? false),
                                    showStoreLogo: Boolean(rc.showStoreLogo ?? true),
                                    showCustomerAndKhataBalance: Boolean(rc.showCustomerAndKhataBalance ?? true),
                                    showImeiSerials: Boolean(rc.showImeiSerials ?? true),
                                    customFooterPolicy: String(
                                      rc.customFooterPolicy || '7-Day Warranty on Box-Packed Items.',
                                    ),
                                    termsText: Array.isArray(rc.termsClausesJson)
                                      ? (rc.termsClausesJson as string[]).join('\n')
                                      : '',
                                  })
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3 text-xs font-bold text-white"
                              >
                                <Edit2 className="h-3 w-3" />
                                <span>Configure Store &amp; Invoice</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* ── TAB 3: TAX, GST & SECURITY RULES ── */}
                {detailTab === 'tax-security' && taxForm && (
                  <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <div>
                        <h3 className="text-sm font-black text-foreground">FBR Compliance, GST Slabs &amp; POS Security</h3>
                        <p className="text-xs text-muted-foreground">
                          Changes commit atomically and reflect immediately in the client&apos;s POS and Settings.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={updateTaxSecMutation.isPending}
                        onClick={() =>
                          updateTaxSecMutation.mutate({
                            ntn: taxForm.ntn,
                            strn: taxForm.strn,
                            fbrPosId: taxForm.fbrPosId,
                            isFbrEnabled: taxForm.isFbrEnabled,
                            defaultTaxRate: Number(taxForm.defaultTaxRate || 0),
                            maxSalespersonDiscountPercent: Number(taxForm.maxSalespersonDiscountPercent || 5),
                            requireManagerPinForReturns: taxForm.requireManagerPinForReturns,
                            blindShiftClose: taxForm.blindShiftClose,
                          })
                        }
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-xs font-bold text-white disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>{updateTaxSecMutation.isPending ? 'Saving...' : 'Save Tax & Security Rules'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <label className="text-xs font-bold text-foreground">
                        NTN Number
                        <input
                          value={taxForm.ntn}
                          onChange={(e) => setTaxForm({ ...taxForm, ntn: e.target.value })}
                          placeholder="e.g. 42101-1234567-1"
                          className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm font-mono"
                        />
                      </label>
                      <label className="text-xs font-bold text-foreground">
                        STRN Number
                        <input
                          value={taxForm.strn}
                          onChange={(e) => setTaxForm({ ...taxForm, strn: e.target.value })}
                          placeholder="e.g. 3277876123456"
                          className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm font-mono"
                        />
                      </label>
                      <label className="text-xs font-bold text-foreground">
                        FBR POSID
                        <input
                          value={taxForm.fbrPosId}
                          onChange={(e) => setTaxForm({ ...taxForm, fbrPosId: e.target.value })}
                          placeholder="e.g. 145892"
                          className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm font-mono"
                        />
                      </label>
                      <label className="text-xs font-bold text-foreground">
                        Max Salesperson Discount (%)
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={taxForm.maxSalespersonDiscountPercent}
                          onChange={(e) => setTaxForm({ ...taxForm, maxSalespersonDiscountPercent: e.target.value })}
                          className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm font-mono font-bold"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={taxForm.isFbrEnabled}
                          onChange={(e) => setTaxForm({ ...taxForm, isFbrEnabled: e.target.checked })}
                        />
                        <span>Enable FBR POS Fiscalization</span>
                      </label>
                      <label className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={taxForm.requireManagerPinForReturns}
                          onChange={(e) => setTaxForm({ ...taxForm, requireManagerPinForReturns: e.target.checked })}
                        />
                        <span>Require 4-Digit Manager PIN for Returns</span>
                      </label>
                      <label className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={taxForm.blindShiftClose}
                          onChange={(e) => setTaxForm({ ...taxForm, blindShiftClose: e.target.checked })}
                        />
                        <span>Blind Cash Drawer Closing</span>
                      </label>
                    </div>

                    {/* Configured GST Slabs */}
                    <div className="space-y-3 pt-2 border-t border-border">
                      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Active GST / Tax Slabs ({taxSecQuery.data?.taxSlabs.length ?? 0})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {(taxSecQuery.data?.taxSlabs ?? []).map((slab) => (
                          <div
                            key={slab.id}
                            className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold"
                          >
                            <span>
                              {slab.name} ({slab.rate}%)
                            </span>
                            {slab.isDefault ? (
                              <span className="rounded bg-[#ECFDF5] px-1.5 py-0.5 text-xs text-[#059669]">Default</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => updateTaxSecMutation.mutate({ setDefaultTaxSlabId: slab.id })}
                                className="text-xs text-[#1D4ED8] hover:underline"
                              >
                                Set Default
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => updateTaxSecMutation.mutate({ deleteTaxSlabId: slab.id })}
                              className="text-slate-400 hover:text-[#DC2626]"
                              title="Remove GST slab"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!newSlabName.trim()) return;
                          updateTaxSecMutation.mutate({
                            addTaxSlab: {
                              name: newSlabName.trim(),
                              rate: Number(newSlabRate || 0),
                              isDefault: newSlabDefault,
                            },
                          });
                        }}
                        className="flex flex-wrap items-center gap-2 pt-1"
                      >
                        <input
                          value={newSlabName}
                          onChange={(e) => setNewSlabName(e.target.value)}
                          placeholder="New GST Slab Name (e.g. Standard GST 18%)"
                          className="h-9 flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-xs"
                        />
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={newSlabRate}
                          onChange={(e) => setNewSlabRate(e.target.value)}
                          placeholder="Rate %"
                          className="h-9 w-24 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-xs font-mono"
                        />
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          <input
                            type="checkbox"
                            checked={newSlabDefault}
                            onChange={(e) => setNewSlabDefault(e.target.checked)}
                          />
                          <span>Default</span>
                        </label>
                        <button
                          type="submit"
                          disabled={updateTaxSecMutation.isPending || !newSlabName.trim()}
                          className="h-9 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          + Add Slab
                        </button>
                      </form>
                    </div>
                  </div>
                )}

                {/* ── TAB 4: SUBSCRIPTION & TRIAL SUPPORT ── */}
                {detailTab === 'subscription' && (
                  <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="rounded-xl border border-border bg-background p-4">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Active Plan</p>
                        <p className="text-lg font-black text-foreground mt-1">{activeCompany.planTier}</p>
                        <p className="text-xs text-[#059669] font-semibold mt-0.5">{activeCompany.subscriptionStatus}</p>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-4">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Trial / Renewal Date</p>
                        <p className="text-lg font-black text-foreground mt-1">
                          {new Date(activeCompany.currentPeriodEndsAt || activeCompany.trialEndsAt).toLocaleDateString()}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">Owner: {activeCompany.ownerEmail}</p>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-4">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Branches &amp; Staff Usage</p>
                        <p className="text-lg font-black text-foreground mt-1 font-mono">
                          {activeCompany.storesCount}/{activeCompany.maxStores ?? '∞'} stores · {activeCompany.staffCount} staff
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Seat cap: {activeCompany.maxUsersPerStore ?? 'Unlimited'} / store
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="button"
                        disabled={extendTrialMutation.isPending}
                        onClick={() => extendTrialMutation.mutate(3)}
                        className="inline-flex h-10 items-center gap-2 rounded-xl border border-amber-300 bg-[#FFFBEB] px-4 text-xs font-bold text-[#D97706] hover:bg-amber-600 hover:text-white transition-colors"
                      >
                        <Clock className="h-4 w-4" />
                        <span>Grant +3 Days Trial Extension</span>
                      </button>
                      <button
                        type="button"
                        disabled={extendTrialMutation.isPending}
                        onClick={() => extendTrialMutation.mutate(7)}
                        className="inline-flex h-10 items-center gap-2 rounded-xl border border-emerald-300 bg-[#ECFDF5] px-4 text-xs font-bold text-[#059669] hover:bg-emerald-600 hover:text-white transition-colors"
                      >
                        <Clock className="h-4 w-4" />
                        <span>Grant +7 Days Grace Extension</span>
                      </button>
                      <a
                        href={buildWhatsAppUrl(
                          activeCompany.ownerPhone || '',
                          `Assalam-o-Alaikum ${activeCompany.ownerName},\n\nYour Dharix subscription for *${activeCompany.name}* (${activeCompany.planTier}) is due on ${new Date(activeCompany.currentPeriodEndsAt || activeCompany.trialEndsAt).toLocaleDateString()}.\nRenew via JazzCash, EasyPaisa, or Raast inside /subscription.`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#059669] px-4 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>Send WhatsApp Renewal Reminder ({activeCompany.ownerPhone || 'Open WhatsApp'})</span>
                      </a>
                    </div>
                  </div>
                )}

                {/* ── TAB 5: SYNC HEALTH, ALERTS & ONBOARDING CHECKLIST ── */}
                {detailTab === 'health' && healthQuery.data && (
                  <div className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="rounded-xl border border-border bg-background p-3.5">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Open Sync Conflicts</p>
                        <p className="text-xl font-black text-foreground mt-1">{healthQuery.data.openSyncConflicts}</p>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-3.5">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Low-Stock Alerts</p>
                        <p className="text-xl font-black text-[#D97706] mt-1">{healthQuery.data.lowStockCount ?? 0}</p>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-3.5">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Pending Billing Proofs</p>
                        <p className="text-xl font-black text-foreground mt-1">{healthQuery.data.pendingPaymentRequests}</p>
                      </div>
                      <div className="rounded-xl border border-border bg-background p-3.5">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Active Branches</p>
                        <p className="text-xl font-black text-foreground mt-1">{healthQuery.data.branches.length}</p>
                      </div>
                    </div>

                    {/* Onboarding Checklist */}
                    {healthQuery.data.onboardingChecklist && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Store Onboarding Checklist
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {healthQuery.data.onboardingChecklist.map((step) => (
                            <div
                              key={step.key}
                              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold ${
                                step.done
                                  ? 'border-emerald-200 bg-[#ECFDF5] text-[#059669] dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                                  : 'border-amber-200 bg-[#FFFBEB] text-[#D97706] dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                              }`}
                            >
                              {step.done ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0" />
                              ) : (
                                <AlertTriangle className="h-4 w-4 shrink-0" />
                              )}
                              <span>{step.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Low Stock Alerts */}
                    {(healthQuery.data.lowStockItems ?? []).length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-[#D97706]">
                          Low-Stock Reorder Items
                        </p>
                        <div className="divide-y divide-border rounded-xl border border-border bg-background">
                          {(healthQuery.data.lowStockItems ?? []).map((item) => (
                            <div key={item.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                              <div>
                                <p className="font-bold text-foreground">{item.name}</p>
                                <p className="font-mono text-muted-foreground">{item.sku}</p>
                              </div>
                              <span className="rounded bg-[#FFFBEB] px-2 py-0.5 font-mono font-bold text-[#D97706]">
                                {item.stockQuantity} left (alert ≤ {item.stockAlertLevel})
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* MODAL 1: EDIT / RESET STAFF ID */}
        {editingStaff && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-sm font-black text-foreground">
                  Account Recovery / Edit · {editingStaff.storeStaffCode || editingStaff.name}
                </h3>
                <button type="button" onClick={() => setEditingStaff(null)} className="rounded-lg p-1 hover:bg-muted">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3">
                <input
                  value={editingStaff.name}
                  onChange={(e) => setEditingStaff({ ...editingStaff, name: e.target.value })}
                  placeholder="Display Name"
                  className="h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={editingStaff.storeStaffCode}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, storeStaffCode: e.target.value.toUpperCase() })
                    }
                    placeholder="Staff ID (e.g. OWN-001)"
                    className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 font-mono text-sm uppercase"
                  />
                  <select
                    value={editingStaff.role}
                    onChange={(e) =>
                      setEditingStaff({
                        ...editingStaff,
                        role: e.target.value as 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON',
                      })
                    }
                    className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-2.5 text-sm font-semibold"
                  >
                    <option value="COMPANY_OWNER">COMPANY_OWNER</option>
                    <option value="STORE_MANAGER">STORE_MANAGER</option>
                    <option value="SALESPERSON">SALESPERSON</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="password"
                    value={editingStaff.newPassword}
                    onChange={(e) => setEditingStaff({ ...editingStaff, newPassword: e.target.value })}
                    placeholder="New Password (optional)"
                    className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                  />
                  <input
                    maxLength={4}
                    value={editingStaff.newPinCode}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, newPinCode: e.target.value.replace(/\D/g, '').slice(0, 4) })
                    }
                    placeholder="New 4-digit PIN"
                    className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 font-mono text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="h-9 rounded-xl border border-border px-4 text-xs font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={updateStaffMutation.isPending}
                  onClick={() =>
                    updateStaffMutation.mutate({
                      storeUserId: editingStaff.id,
                      data: {
                        name: editingStaff.name.trim(),
                        role: editingStaff.role,
                        storeStaffCode: editingStaff.storeStaffCode.trim().toUpperCase(),
                        ...(editingStaff.newPassword.trim() ? { newPassword: editingStaff.newPassword.trim() } : {}),
                        ...(editingStaff.newPinCode.trim() ? { newPinCode: editingStaff.newPinCode.trim() } : {}),
                      },
                    })
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-xs font-bold text-white"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{updateStaffMutation.isPending ? 'Saving...' : 'Apply Changes'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 2: CONFIGURE BRANCH BRANDING & INVOICE SETUP */}
        {editingBranch && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
            <div className="w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4 my-6">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div>
                  <h3 className="text-base font-black text-foreground">
                    Configure Branch &amp; Invoice Setup · {editingBranch.displayName}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Saves atomically and updates the Owner, Manager, and POS panels in real time.
                  </p>
                </div>
                <button type="button" onClick={() => setEditingBranch(null)} className="rounded-lg p-1 hover:bg-muted">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs font-bold text-foreground">
                  Store Display Name
                  <input
                    value={editingBranch.displayName}
                    onChange={(e) => setEditingBranch({ ...editingBranch, displayName: e.target.value })}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                  />
                </label>
                <label className="text-xs font-bold text-foreground">
                  Store Tagline
                  <input
                    value={editingBranch.tagline}
                    onChange={(e) => setEditingBranch({ ...editingBranch, tagline: e.target.value })}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                  />
                </label>
                <label className="text-xs font-bold text-foreground">
                  White-Label Theme Preset
                  <select
                    value={editingBranch.themePreset}
                    onChange={(e) => setEditingBranch({ ...editingBranch, themePreset: e.target.value })}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm font-semibold"
                  >
                    {STORE_THEME_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-bold text-foreground">
                  Receipt / Invoice Template (15 Templates)
                  <select
                    value={editingBranch.selectedTemplateId}
                    onChange={(e) => setEditingBranch({ ...editingBranch, selectedTemplateId: e.target.value })}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm font-semibold"
                  >
                    {RECEIPT_TEMPLATE_PRESETS.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({tpl.paperSize})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-bold text-foreground">
                  Phone
                  <input
                    value={editingBranch.phone}
                    onChange={(e) => setEditingBranch({ ...editingBranch, phone: e.target.value })}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                  />
                </label>
                <label className="text-xs font-bold text-foreground">
                  Address
                  <input
                    value={editingBranch.address}
                    onChange={(e) => setEditingBranch({ ...editingBranch, address: e.target.value })}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background px-3 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingBranch.enableDigitalInvoiceQr}
                    onChange={(e) => setEditingBranch({ ...editingBranch, enableDigitalInvoiceQr: e.target.checked })}
                  />
                  <span>Digital E-Receipt QR</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingBranch.fbrIntegrationEnabled}
                    onChange={(e) => setEditingBranch({ ...editingBranch, fbrIntegrationEnabled: e.target.checked })}
                  />
                  <span>FBR Fiscal Block</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingBranch.showStoreLogo}
                    onChange={(e) => setEditingBranch({ ...editingBranch, showStoreLogo: e.target.checked })}
                  />
                  <span>Show Store Logo</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingBranch.showCustomerAndKhataBalance}
                    onChange={(e) =>
                      setEditingBranch({ ...editingBranch, showCustomerAndKhataBalance: e.target.checked })
                    }
                  />
                  <span>Customer Khata Block</span>
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingBranch.showImeiSerials}
                    onChange={(e) => setEditingBranch({ ...editingBranch, showImeiSerials: e.target.checked })}
                  />
                  <span>IMEI / Serial Lines</span>
                </label>
              </div>

              <label className="block text-xs font-bold text-foreground">
                Terms &amp; Conditions (one clause per line)
                <textarea
                  rows={3}
                  value={editingBranch.termsText}
                  onChange={(e) => setEditingBranch({ ...editingBranch, termsText: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-background p-3 text-xs"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditingBranch(null)}
                  className="h-9 rounded-xl border border-border px-4 text-xs font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={updateBranchMutation.isPending}
                  onClick={() => {
                    const presetMeta = STORE_THEME_PRESETS.find((p) => p.id === editingBranch.themePreset);
                    const tplMeta = RECEIPT_TEMPLATE_PRESETS.find((t) => t.id === editingBranch.selectedTemplateId);
                    updateBranchMutation.mutate({
                      storeId: editingBranch.id,
                      data: {
                        displayName: editingBranch.displayName,
                        tagline: editingBranch.tagline,
                        address: editingBranch.address,
                        phone: editingBranch.phone,
                        themePreset: editingBranch.themePreset,
                        ...(presetMeta
                          ? { primaryColor: presetMeta.primaryColor, accentColor: presetMeta.accentColor }
                          : {}),
                        receiptConfig: {
                          selectedTemplateId: editingBranch.selectedTemplateId,
                          paperSize: tplMeta?.paperSize || '80mm',
                          enableDigitalInvoiceQr: editingBranch.enableDigitalInvoiceQr,
                          fbrIntegrationEnabled: editingBranch.fbrIntegrationEnabled,
                          showStoreLogo: editingBranch.showStoreLogo,
                          showCustomerAndKhataBalance: editingBranch.showCustomerAndKhataBalance,
                          showImeiSerials: editingBranch.showImeiSerials,
                          customFooterPolicy: editingBranch.customFooterPolicy,
                          termsClausesJson: editingBranch.termsText
                            .split('\n')
                            .map((l) => l.trim())
                            .filter(Boolean),
                        },
                      },
                    });
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-xs font-bold text-white"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{updateBranchMutation.isPending ? 'Saving...' : 'Save & Sync Live'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </PermissionGuard>
    </PageContainer>
  );
}
