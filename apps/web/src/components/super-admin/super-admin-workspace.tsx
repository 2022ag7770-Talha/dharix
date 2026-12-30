'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  Crown,
  MapPin,
  Power,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { Fragment, useEffect, useState } from 'react';
import { AccessNotGrantedBanner } from '@/components/auth/permission-guard';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { AuditLogViewer } from '@/components/settings/audit-log-viewer';
import { SecuritySessionsPanel } from '@/components/settings/security-sessions-panel';
import { BackupsHealthTab } from '@/components/super-admin/backups-health-tab';
import { BillingPaymentsTab } from '@/components/super-admin/billing-payments-tab';
import { DharixManagersTab } from '@/components/super-admin/dharix-managers-tab';
import {
  PlatformSessionsMonitor,
  PlatformSessionsSummaryBanner,
} from '@/components/super-admin/platform-sessions-monitor';
import { useAuth } from '@/contexts/auth-context';
import {
  resources,
  type CustomFeatureFlags,
  type PlatformPlanConfigRecord,
  type SuperAdminCompanyRow,
  type UpsertCustomSubscriptionPayload,
} from '@/lib/resources';
import { cn } from '@/lib/utils';

export type SuperAdminSection =
  | 'overview'
  | 'companies'
  | 'payments'
  | 'plans'
  | 'managers'
  | 'audit'
  | 'backups'
  | 'settings';
type PlanTierKey = 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';

const SECTION_META: Record<SuperAdminSection, { eyebrow: string; title: string; description: string }> = {
  overview: {
    eyebrow: 'Platform SaaS Control',
    title: 'Overview & Monthly Recurring Revenue',
    description: 'Platform-wide tenant growth, active paid subscriptions, 3-day trials, MRR in PKR, and quick tenant operations.',
  },
  companies: {
    eyebrow: 'Tenants Directory',
    title: 'Companies & Tenants',
    description: 'Inspect every registered retail company, branches, staff seats, trial deadlines, custom enterprise limits, and account status.',
  },
  payments: {
    eyebrow: 'Billing Verification',
    title: 'Payment Verification Queue',
    description: 'Inspect uploaded JazzCash, EasyPaisa, and Raast transfer proofs, verify unique TIDs, and activate paid tenant plans.',
  },
  plans: {
    eyebrow: 'Plan Catalog',
    title: 'Subscription Plans Manager',
    description: 'Configure monthly PKR pricing, branch limits, staff seat allowances, and feature flags for Trial, Basic, Pro, and Enterprise tiers.',
  },
  managers: {
    eyebrow: 'Regional Support Team',
    title: 'Dharix Account Managers',
    description: 'Create Dharix Account / Regional Manager accounts and assign specific client companies for scoped onboarding and ID recovery.',
  },
  audit: {
    eyebrow: 'Live Security Telemetry',
    title: 'Real-Time Login & Activity Audit Log',
    description: 'Live cross-tenant feed of logins, 2FA OTPs, IP/session blocks, product & price edits, stock adjustments, GRN/RTV, returns, and settings changes in PKT.',
  },
  backups: {
    eyebrow: 'Infrastructure & Recovery',
    title: 'Backups & System Health',
    description: 'Run on-demand full platform or tenant snapshots, inspect record counts, download JSON archives, and restore safely.',
  },
  settings: {
    eyebrow: 'Platform Collection Accounts',
    title: 'Platform Payment Accounts',
    description: 'Configure live JazzCash, EasyPaisa, Bank Account, Raast IBAN, and billing WhatsApp details displayed on tenant upgrade screens.',
  },
};

const FEATURE_LABELS: Array<{ key: string; label: string }> = [
  { key: 'simpleRegisterMode', label: 'Simple Register Mode' },
  { key: 'allowQuickAddAtCheckout', label: 'Quick Add Item at POS' },
  { key: 'allowMultiBranch', label: 'Multi-Branch Switching' },
  { key: 'allowImeiTracking', label: 'IMEI / Serial Tracking' },
  { key: 'allowFbrIntegration', label: 'FBR POS Integration' },
  { key: 'allowPurchaseOrders', label: 'Suppliers & Purchase Orders' },
  { key: 'allowPayroll', label: 'Staff Attendance & Payroll' },
  { key: 'allowExcelImport', label: 'Excel (.xlsx) Catalog Import' },
  { key: 'allowDataExport', label: 'Reports & Data Export' },
  { key: 'allowLoyaltyAndCoupons', label: 'Loyalty & Promo Coupons' },
  { key: 'allowStockTransfers', label: 'Inter-Branch Stock Transfers' },
];

function formatCountdown(isoDate: string) {
  const diffMs = new Date(isoDate).getTime() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  const hours = Math.floor((diffMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  return `${days}d ${hours}h left`;
}

const CUSTOM_FEATURE_FLAG_OPTIONS: Array<{
  key: keyof CustomFeatureFlags;
  label: string;
  description: string;
}> = [
  { key: 'multiBranch', label: 'Multi-Branch & Transfers', description: 'Allow multiple city branches and inter-branch stock transfers.' },
  { key: 'fbrPos', label: 'FBR POS Fiscalization', description: 'Enable FBR POS invoicing, QR codes & GST Annex-C reports.' },
  { key: 'advancedReports', label: 'Advanced Reports & Exports', description: 'Unlock P&L analytics, dead-stock aging, and Excel/PDF exports.' },
  { key: 'managerPin', label: 'Manager 4-Digit PIN Override', description: 'Require 4-digit manager PIN for high discounts and returns.' },
  { key: 'serialTracking', label: 'IMEI / Serial Tracking', description: 'Track individual smartphone/electronics serial & IMEI numbers.' },
  { key: 'expressRegister', label: 'Express Cash Register Mode', description: 'Fast keypad register billing mode for kiosks & general stores.' },
];

const DEFAULT_CUSTOM_FLAGS: CustomFeatureFlags = {
  multiBranch: true,
  fbrPos: true,
  advancedReports: true,
  managerPin: true,
  serialTracking: true,
  expressRegister: false,
};

function extractApiError(err: unknown, fallback: string): string {
  const data = (err as { response?: { status?: number; data?: { message?: string | string[] } } })?.response?.data;
  const status = (err as { response?: { status?: number } })?.response?.status;
  const rawMsg = data?.message;
  const formatted = Array.isArray(rawMsg) ? rawMsg.join(', ') : typeof rawMsg === 'string' ? rawMsg : '';
  if (formatted) {
    return status ? `[${status}] ${formatted}` : formatted;
  }
  return status ? `[${status}] ${fallback}` : fallback;
}

export function SuperAdminWorkspace({ section = 'overview' }: { section?: SuperAdminSection }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSuperAdmin = Boolean(user?.isSuperAdmin);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [expandedCompanyId, setExpandedCompanyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('q');
      if (q) setSearch(q);
    }
  }, [section]);

  // Plan / Trial / Payment Modal State
  const [planModalCompany, setPlanModalCompany] = useState<SuperAdminCompanyRow | null>(null);
  const [selectedTier, setSelectedTier] = useState<PlanTierKey>('PRO');
  const [paymentChannel, setPaymentChannel] = useState('JazzCash');
  const [paymentReference, setPaymentReference] = useState('');

  // Limits Override Modal State
  const [limitsModalCompany, setLimitsModalCompany] = useState<SuperAdminCompanyRow | null>(null);
  const [customMaxStores, setCustomMaxStores] = useState('');
  const [unlimitedStores, setUnlimitedStores] = useState(false);
  const [customMaxUsers, setCustomMaxUsers] = useState('');
  const [unlimitedUsers, setUnlimitedUsers] = useState(false);

  // Custom Subscription Modal State
  const [customSubModalCompany, setCustomSubModalCompany] = useState<SuperAdminCompanyRow | null>(null);
  const [customSubEnabled, setCustomSubEnabled] = useState(true);
  const [customSubPlanName, setCustomSubPlanName] = useState('');
  const [customSubPricePkr, setCustomSubPricePkr] = useState('');
  const [customSubMaxStores, setCustomSubMaxStores] = useState('');
  const [customSubUnlimitedStores, setCustomSubUnlimitedStores] = useState(false);
  const [customSubMaxUsers, setCustomSubMaxUsers] = useState('');
  const [customSubUnlimitedUsers, setCustomSubUnlimitedUsers] = useState(false);
  const [customSubFlags, setCustomSubFlags] = useState<CustomFeatureFlags>(DEFAULT_CUSTOM_FLAGS);
  const [customSubExpiresAt, setCustomSubExpiresAt] = useState('');
  const [customSubNotes, setCustomSubNotes] = useState('');
  const [customSubError, setCustomSubError] = useState<string | null>(null);

  // Plan Config Drafts
  const [planDrafts, setPlanDrafts] = useState<Record<string, PlatformPlanConfigRecord>>({});

  // Destructive Confirmation Modals
  const [deleteCompanyModal, setDeleteCompanyModal] = useState<SuperAdminCompanyRow | null>(null);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [deleteStoreModal, setDeleteStoreModal] = useState<{
    companyName: string;
    storeId: string;
    storeName: string;
    city: string;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['super-admin-overview'],
    queryFn: resources.superAdminOverview,
    enabled: isSuperAdmin,
  });

  const refreshOverview = () => {
    queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
  };

  const planMutation = useMutation({
    mutationFn: (payload: {
      companyId: string;
      planTier?: PlanTierKey;
      extendTrialDays?: number;
      activateDays?: number;
      paymentChannel?: string;
      paymentReference?: string;
    }) => {
      const { companyId, ...data } = payload;
      return resources.superAdminUpdateCompanyPlan(companyId, data);
    },
    onSuccess: () => {
      setPlanModalCompany(null);
      setPaymentReference('');
      setBanner('Company subscription / trial updated successfully.');
      refreshOverview();
    },
  });

  const limitsMutation = useMutation({
    mutationFn: (payload: { companyId: string; maxStores: number | null; maxUsersPerStore: number | null }) =>
      resources.superAdminUpdateCompanyLimits(payload.companyId, {
        maxStores: payload.maxStores,
        maxUsersPerStore: payload.maxUsersPerStore,
      }),
    onSuccess: () => {
      setLimitsModalCompany(null);
      setBanner('Custom enterprise branch & seat limits updated.');
      refreshOverview();
    },
  });

  const saveCustomSubMutation = useMutation({
    mutationFn: (payload: { tenantId: string; data: UpsertCustomSubscriptionPayload }) =>
      resources.superAdminSaveCustomSubscription(payload.tenantId, payload.data),
    onSuccess: (res) => {
      setCustomSubError(null);
      setCustomSubModalCompany(null);
      setErrorBanner(null);
      setBanner(
        res.effective.isCustom
          ? `Saved custom subscription "${res.effective.planName}" (Rs. ${res.effective.monthlyPricePkr.toLocaleString()}/mo) for ${res.companyName}.`
          : `Reverted ${res.companyName} to standard ${res.effective.planTier} plan.`,
      );
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      refreshOverview();
    },
    onError: (err: unknown) => {
      setCustomSubError(extractApiError(err, 'Could not save custom subscription.'));
    },
  });

  const revertCustomSubMutation = useMutation({
    mutationFn: (tenantId: string) => resources.superAdminRevertCustomSubscription(tenantId),
    onSuccess: (res) => {
      setCustomSubError(null);
      setCustomSubModalCompany(null);
      setErrorBanner(null);
      setBanner(`Reverted "${res.companyName}" to standard ${res.basePlan.name} (${res.basePlan.tier}) limits.`);
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      refreshOverview();
    },
    onError: (err: unknown) => {
      setCustomSubError(extractApiError(err, 'Could not revert custom subscription.'));
    },
  });

  const statusMutation = useMutation({
    mutationFn: (payload: {
      companyId: string;
      status: 'ACTIVE' | 'TRIALING' | 'EXPIRED' | 'SUSPENDED';
      reason?: string;
    }) => resources.superAdminUpdateCompanyStatus(payload.companyId, { status: payload.status, reason: payload.reason }),
    onSuccess: () => {
      setErrorBanner(null);
      setBanner('Company access status updated.');
      refreshOverview();
    },
  });

  const deleteCompanyMutation = useMutation({
    mutationFn: (payload: { companyId: string; confirmText: string }) =>
      resources.superAdminDeleteCompany(payload.companyId, payload.confirmText),
    onSuccess: (res) => {
      setDeleteCompanyModal(null);
      setDeleteConfirmInput('');
      setErrorBanner(null);
      setBanner(`Permanently removed company "${res.name}".`);
      refreshOverview();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorBanner(msg || 'Could not delete company.');
    },
  });

  const storeStatusMutation = useMutation({
    mutationFn: (payload: { storeId: string; isActive: boolean }) =>
      resources.superAdminUpdateStoreStatus(payload.storeId, payload.isActive),
    onSuccess: (res) => {
      setErrorBanner(null);
      setBanner(`Branch "${res.name}" is now ${res.isActive ? 'Active' : 'Deactivated'}.`);
      refreshOverview();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorBanner(msg || 'Could not update branch status.');
    },
  });

  const deleteStoreMutation = useMutation({
    mutationFn: (storeId: string) => resources.superAdminDeleteStore(storeId),
    onSuccess: (res) => {
      setDeleteStoreModal(null);
      setErrorBanner(null);
      setBanner(`Removed branch "${res.name}" successfully.`);
      refreshOverview();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorBanner(msg || 'Could not remove branch.');
    },
  });

  const savePlanConfigMutation = useMutation({
    mutationFn: (plan: PlatformPlanConfigRecord) =>
      resources.superAdminUpdatePlanConfig(plan.tier, {
        name: plan.displayName || plan.name,
        displayName: plan.displayName || plan.name,
        tagline: plan.tagline,
        pricePkr: Number(plan.monthlyPricePkr ?? plan.pricePkr ?? 0),
        monthlyPricePkr: Number(plan.monthlyPricePkr ?? plan.pricePkr ?? 0),
        annualPricePkr: Number(plan.annualPricePkr ?? 0),
        trialDurationDays: Number(plan.trialDurationDays ?? 3),
        maxStores: plan.maxStores,
        maxUsersPerStore: plan.maxUsersPerStore,
        featureFlags: plan.featureFlags,
      }),
    onSuccess: (updated) => {
      setErrorBanner(null);
      setBanner(`Saved ${updated.displayName || updated.name} (${updated.tier}) — live on / and /subscription.`);
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      refreshOverview();
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorBanner(msg || 'Could not save subscription plan.');
    },
  });

  if (!isSuperAdmin) {
    return (
      <PageContainer>
        <AccessNotGrantedBanner message="Access not granted for this user. Platform Super-Admin privileges required." />
      </PageContainer>
    );
  }

  if (overviewQuery.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading Platform Super-Admin Control Center..." />
      </PageContainer>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <PageContainer>
        <ErrorState description="Could not load platform companies and subscription metrics." />
      </PageContainer>
    );
  }

  const { kpis, companies, plans } = overviewQuery.data;

  const filteredCompanies = companies.filter((c) => {
    const matchesStatus = statusFilter === 'ALL' || c.subscriptionStatus === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.owner.email.toLowerCase().includes(q) ||
      c.owner.name.toLowerCase().includes(q) ||
      c.planTier.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const openPlanModal = (company: SuperAdminCompanyRow) => {
    setPlanModalCompany(company);
    setSelectedTier(company.planTier);
    setPaymentChannel('JazzCash');
    setPaymentReference('');
  };

  const openLimitsModal = (company: SuperAdminCompanyRow) => {
    setLimitsModalCompany(company);
    setUnlimitedStores(company.maxStores === null);
    setCustomMaxStores(company.maxStores === null ? '' : String(company.maxStores));
    setUnlimitedUsers(company.maxUsersPerStore === null);
    setCustomMaxUsers(company.maxUsersPerStore === null ? '' : String(company.maxUsersPerStore));
  };

  const openCustomSubModal = (company: SuperAdminCompanyRow) => {
    setCustomSubError(null);
    setCustomSubModalCompany(company);
    setCustomSubEnabled(true);
    setCustomSubPlanName(company.customPlanName || `Custom Deal - ${company.name}`);
    const defaultPrice =
      company.customPricePkr !== null && company.customPricePkr !== undefined
        ? company.customPricePkr
        : company.effectiveMonthlyPricePkr ?? 0;
    setCustomSubPricePkr(String(defaultPrice));

    const effectiveStores = company.isCustom ? company.customMaxStores : company.maxStores;
    setCustomSubUnlimitedStores(effectiveStores === null || effectiveStores === undefined);
    setCustomSubMaxStores(effectiveStores === null || effectiveStores === undefined ? '' : String(effectiveStores));

    const effectiveUsers = company.isCustom ? company.customMaxUsersPerStore : company.maxUsersPerStore;
    setCustomSubUnlimitedUsers(effectiveUsers === null || effectiveUsers === undefined);
    setCustomSubMaxUsers(effectiveUsers === null || effectiveUsers === undefined ? '' : String(effectiveUsers));

    setCustomSubFlags({
      ...DEFAULT_CUSTOM_FLAGS,
      ...(company.customFeatureFlags ?? {}),
    });
    setCustomSubExpiresAt(company.customExpiresAt ? company.customExpiresAt.slice(0, 10) : '');
    setCustomSubNotes(company.customBillingNotes || '');
  };

  const getPlanDraft = (plan: PlatformPlanConfigRecord) => planDrafts[plan.tier] ?? plan;
  const updatePlanDraft = (plan: PlatformPlanConfigRecord, patch: Partial<PlatformPlanConfigRecord>) => {
    setPlanDrafts((prev) => ({
      ...prev,
      [plan.tier]: { ...(prev[plan.tier] ?? plan), ...patch },
    }));
  };

  const meta = SECTION_META[section];
  const showKpis = section === 'overview' || section === 'companies';

  return (
    <PageContainer>
      <PageHeader
        eyebrow={meta.eyebrow}
        title={meta.title}
        description={meta.description}
      />

      {banner && (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-500/30 bg-[#ECFDF5] dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-bold text-[#059669] dark:text-emerald-300">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-[13px] hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-red-300 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-4 py-2.5 text-xs font-bold text-[#DC2626] dark:text-red-300">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner(null)} className="text-[13px] hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* 5 Platform KPI Cards (Overview & Companies views) */}
      {showKpis && (
      <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Companies</p>
          <p className="mt-1.5 text-2xl font-black text-foreground">{kpis.totalCompanies}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Registered tenants</p>
        </div>
        <div className="rounded-2xl border border-emerald-500/30 bg-card p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Active Paid Plans
          </p>
          <p className="mt-1.5 text-2xl font-black text-foreground">{kpis.activePaidSubscriptions}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Basic / Pro / Enterprise</p>
        </div>
        <div className="rounded-2xl border border-blue-500/30 bg-card p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Active 3-Day Trials
          </p>
          <p className="mt-1.5 text-2xl font-black text-foreground">{kpis.activeTrials}</p>
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">Evaluating Dharix Retail ERP</p>
        </div>
        <div className="rounded-2xl border border-amber-500/30 bg-card p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Expired / Suspended
          </p>
          <p className="mt-1.5 text-2xl font-black text-foreground">{kpis.expiredOrSuspended}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Needs renewal or review</p>
        </div>
        <div className="rounded-2xl border border-blue-500/30 bg-blue-500/5 p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">
            Monthly Recurring (MRR)
          </p>
          <p className="mt-1.5 text-2xl font-black text-foreground font-mono">
            Rs. {kpis.totalMrrPkr.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Active paid subscriptions</p>
        </div>
      </section>
      )}

      {/* Route-driven Platform Sections (driven by Shell A Sidebar) */}
      {section === 'managers' && (
        <div className="mt-5">
          <DharixManagersTab />
        </div>
      )}

      {(section === 'overview' || section === 'companies') && (
        <section className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, owner email, or plan tier..."
                className="w-full h-9 rounded-xl border border-border bg-background pl-9 pr-3 text-xs"
              />
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-2.5" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {['ALL', 'ACTIVE', 'TRIALING', 'EXPIRED', 'SUSPENDED'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-[13px] font-bold transition-colors',
                    statusFilter === st
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground',
                  )}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                  <th className="py-2.5 px-2 text-left w-6"></th>
                  <th className="py-2.5 px-3 text-left">Company &amp; Owner</th>
                  <th className="py-2.5 px-3 text-left">Plan &amp; Status</th>
                  <th className="py-2.5 px-3 text-left">Trial / Renewal</th>
                  <th className="py-2.5 px-3 text-center">Stores</th>
                  <th className="py-2.5 px-3 text-center">Staff Seats</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredCompanies.map((company) => {
                  const isExpanded = expandedCompanyId === company.id;
                  const isSuspended = company.subscriptionStatus === 'SUSPENDED';

                  return (
                    <Fragment key={company.id}>
                      <tr className="hover:bg-muted/25 transition-colors">
                        <td className="py-3 px-2">
                          <button
                            type="button"
                            onClick={() => setExpandedCompanyId(isExpanded ? null : company.id)}
                            aria-label="Toggle branches and staff"
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          </button>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-bold text-foreground">{company.name}</p>
                          <p className="text-[13px] text-muted-foreground">
                            {company.owner.name} · <span className="font-mono">{company.owner.email}</span>
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-xs font-black">
                              {company.planTier}
                            </span>
                            {company.isCustom && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-[#1D4ED8]/40 bg-[#EFF6FF] dark:bg-blue-950/60 px-2 py-0.5 text-[11px] font-black tracking-wide text-[#1D4ED8] dark:text-blue-300">
                                <Sparkles className="h-3 w-3" />
                                CUSTOM
                              </span>
                            )}
                            <span
                              className={cn(
                                'rounded-md px-2 py-0.5 text-xs font-bold',
                                company.subscriptionStatus === 'ACTIVE' &&
                                  'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                                company.subscriptionStatus === 'TRIALING' &&
                                  'bg-blue-500/15 text-blue-700 dark:text-blue-300',
                                company.subscriptionStatus === 'EXPIRED' &&
                                  'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                                company.subscriptionStatus === 'SUSPENDED' &&
                                  'bg-destructive/15 text-destructive',
                              )}
                            >
                              {company.subscriptionStatus}
                            </span>
                          </div>
                          {company.isCustom && (
                            <p className="mt-1 text-xs font-semibold text-[#1D4ED8] dark:text-blue-300">
                              {company.customPlanName || 'Custom Subscription'} · Rs.{' '}
                              {Number(company.customPricePkr ?? company.effectiveMonthlyPricePkr ?? 0).toLocaleString()}/mo
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {company.isCustom && company.customExpiresAt ? (
                            <div>
                              <p className="font-semibold text-[#1D4ED8] dark:text-blue-300">
                                Custom ends {new Date(company.customExpiresAt).toLocaleDateString()}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {formatCountdown(company.customExpiresAt)}
                              </p>
                            </div>
                          ) : company.subscriptionStatus === 'TRIALING' ? (
                            <div>
                              <p className="font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                <span>{formatCountdown(company.trialEndsAt)}</span>
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Ends {new Date(company.trialEndsAt).toLocaleDateString()}
                              </p>
                            </div>
                          ) : company.subscriptionExpiresAt ? (
                            <div>
                              <p className="font-semibold text-foreground">
                                Renews {new Date(company.subscriptionExpiresAt).toLocaleDateString()}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {formatCountdown(company.subscriptionExpiresAt)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">
                              {new Date(company.trialEndsAt).toLocaleDateString()}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold">
                          {company.activeStoresCount} / {company.maxStores === null ? '∞' : company.maxStores}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold">
                          {company.staffSeatsUsed} /{' '}
                          {company.maxUsersPerStore === null ? '∞' : `${company.maxUsersPerStore} per store`}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openCustomSubModal(company)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] hover:bg-[#1D4ED8] px-2.5 py-1 text-xs font-bold text-white shadow-xs transition-colors"
                            >
                              <Sparkles className="h-3 w-3" />
                              <span>Custom Subscription</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openPlanModal(company)}
                              className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                            >
                              <CreditCard className="h-3 w-3" />
                              <span>Plan / Trial</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openLimitsModal(company)}
                              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-bold text-muted-foreground hover:text-foreground"
                            >
                              <Sliders className="h-3 w-3" />
                              <span>Limits</span>
                            </button>
                            <button
                              type="button"
                              disabled={statusMutation.isPending}
                              onClick={() =>
                                statusMutation.mutate({
                                  companyId: company.id,
                                  status: isSuspended ? 'ACTIVE' : 'SUSPENDED',
                                  reason: isSuspended ? undefined : 'Suspended by Platform Super Admin',
                                })
                              }
                              className={cn(
                                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors',
                                isSuspended
                                  ? 'border-emerald-500/40 bg-[#ECFDF5] dark:bg-emerald-950/40 text-[#059669] dark:text-emerald-300 hover:bg-emerald-600 hover:text-white'
                                  : 'border-amber-500/40 bg-[#FFFBEB] dark:bg-amber-950/40 text-[#D97706] dark:text-amber-300 hover:bg-amber-600 hover:text-white',
                              )}
                            >
                              {isSuspended ? <CheckCircle2 className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                              <span>{isSuspended ? 'Reactivate' : 'Suspend'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteConfirmInput('');
                                setDeleteCompanyModal(company);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-2.5 py-1 text-xs font-bold text-[#DC2626] dark:text-red-300 hover:bg-[#DC2626] hover:text-white transition-colors"
                              title={`Permanently delete ${company.name}`}
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Branches & Staff Inspector */}
                      {isExpanded && (
                        <tr className="bg-muted/20">
                          <td colSpan={7} className="p-4">
                            <div className="grid gap-4 lg:grid-cols-2">
                              <div className="rounded-xl border border-border bg-card p-3.5 space-y-2">
                                <p className="text-[13px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                  <MapPin className="h-3.5 w-3.5 text-primary" />
                                  <span>City Branches &amp; Registers ({company.stores.length})</span>
                                </p>
                                {company.stores.length === 0 ? (
                                  <p className="text-xs text-muted-foreground">No active branches.</p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {company.stores.map((store) => (
                                      <div
                                        key={store.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-[13px]"
                                      >
                                        <div className="min-w-0">
                                          <p className="font-bold text-foreground flex flex-wrap items-center gap-1.5">
                                            <span>{store.name}</span>
                                            <span className="text-[#1D4ED8] dark:text-blue-400">· {store.city}</span>
                                            <span
                                              className={cn(
                                                'rounded px-1.5 py-0.5 text-xs font-bold',
                                                store.isActive !== false
                                                  ? 'bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-300'
                                                  : 'bg-[#FEF2F2] text-[#DC2626] dark:bg-red-950/60 dark:text-red-300',
                                              )}
                                            >
                                              {store.isActive !== false ? 'Active' : 'Inactive'}
                                            </span>
                                          </p>
                                          <p className="text-xs text-muted-foreground">
                                            {store.registerNumber} {store.address ? `· ${store.address}` : ''} ·{' '}
                                            <span className="font-mono">
                                              {store.productsCount} SKUs · {store.salesCount} sales
                                            </span>
                                          </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                          <button
                                            type="button"
                                            disabled={storeStatusMutation.isPending}
                                            onClick={() =>
                                              storeStatusMutation.mutate({
                                                storeId: store.id,
                                                isActive: store.isActive === false,
                                              })
                                            }
                                            className={cn(
                                              'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-bold transition-colors whitespace-nowrap',
                                              store.isActive !== false
                                                ? 'border-amber-300 bg-[#FFFBEB] text-[#D97706] hover:bg-amber-600 hover:text-white dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                                : 'border-emerald-300 bg-[#ECFDF5] text-[#059669] hover:bg-emerald-600 hover:text-white dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
                                            )}
                                          >
                                            <Power className="h-3 w-3 shrink-0" />
                                            <span>{store.isActive !== false ? 'Deactivate' : 'Activate'}</span>
                                          </button>
                                          {company.stores.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setDeleteStoreModal({
                                                  companyName: company.name,
                                                  storeId: store.id,
                                                  storeName: store.name,
                                                  city: store.city,
                                                })
                                              }
                                              className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-2 py-1 text-xs font-bold text-[#DC2626] dark:text-red-300 hover:bg-[#DC2626] hover:text-white transition-colors whitespace-nowrap"
                                            >
                                              <Trash2 className="h-3 w-3 shrink-0" />
                                              <span>Remove Branch</span>
                                            </button>
                                          )}
                                          <Link
                                            href="/dashboard"
                                            title={`Open Store View (Impersonate) for ${company.name} — ${store.name}`}
                                            className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-[#EFF6FF] dark:bg-blue-950/50 px-2 py-1 text-xs font-bold text-[#1D4ED8] dark:text-blue-300 hover:bg-[#1D4ED8] hover:text-white transition-colors whitespace-nowrap"
                                          >
                                            <Store className="h-3 w-3 shrink-0" />
                                            <span>Open Store View</span>
                                          </Link>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="rounded-xl border border-border bg-card p-3.5 space-y-2">
                                <p className="text-[13px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                  <Users className="h-3.5 w-3.5 text-emerald-600" />
                                  <span>Staff Accounts ({company.staff.length})</span>
                                </p>
                                {company.staff.length === 0 ? (
                                  <p className="text-xs text-muted-foreground">No assigned staff accounts.</p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {company.staff.map((member) => (
                                      <div
                                        key={member.id}
                                        className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-[13px]"
                                      >
                                        <div className="min-w-0">
                                          <p className="font-bold text-foreground truncate">{member.name}</p>
                                          <p className="text-xs font-mono text-muted-foreground truncate">
                                            {member.email} · {member.storeName}
                                          </p>
                                        </div>
                                        <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-xs font-bold text-foreground">
                                          {member.role}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: SUBSCRIPTION PLANS MANAGER */}
      {section === 'plans' && (
        <section className="mt-5 grid gap-4 md:grid-cols-2">
          {plans.map((plan) => {
            const draft = getPlanDraft(plan);
            return (
              <div
                key={plan.tier}
                className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4"
              >
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <Crown className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <h3 className="text-sm font-black text-foreground">{draft.name}</h3>
                    <span className="rounded bg-muted px-2 py-0.5 text-xs font-mono font-bold">
                      {plan.tier}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={savePlanConfigMutation.isPending}
                    onClick={() => savePlanConfigMutation.mutate(draft)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Save Plan</span>
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-foreground">
                    Display Name
                    <input
                      type="text"
                      value={draft.displayName ?? draft.name}
                      onChange={(e) => updatePlanDraft(plan, { displayName: e.target.value, name: e.target.value })}
                      className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                    />
                  </label>
                  <label className="text-xs font-semibold text-foreground">
                    Tagline
                    <input
                      type="text"
                      value={draft.tagline ?? ''}
                      onChange={(e) => updatePlanDraft(plan, { tagline: e.target.value })}
                      className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-xs font-semibold text-foreground">
                    Monthly Price (Rs.)
                    <input
                      type="number"
                      min="0"
                      value={draft.monthlyPricePkr ?? draft.pricePkr}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value || 0));
                        updatePlanDraft(plan, { pricePkr: val, monthlyPricePkr: val });
                      }}
                      className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono font-bold tabular-nums"
                    />
                  </label>
                  <label className="text-xs font-semibold text-foreground">
                    Annual Price (Rs.)
                    <input
                      type="number"
                      min="0"
                      value={draft.annualPricePkr ?? (draft.pricePkr > 0 ? draft.pricePkr * 10 : 0)}
                      onChange={(e) =>
                        updatePlanDraft(plan, { annualPricePkr: Math.max(0, Number(e.target.value || 0)) })
                      }
                      className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono font-bold tabular-nums"
                    />
                  </label>
                  <label className="text-xs font-semibold text-foreground">
                    Max Stores (blank = ∞)
                    <input
                      type="number"
                      min="1"
                      value={draft.maxStores ?? ''}
                      placeholder="Unlimited"
                      onChange={(e) =>
                        updatePlanDraft(plan, {
                          maxStores: e.target.value === '' ? null : Math.max(1, Number(e.target.value)),
                        })
                      }
                      className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
                    />
                  </label>
                  <label className="text-xs font-semibold text-foreground">
                    Max Users/Store (blank = ∞)
                    <input
                      type="number"
                      min="1"
                      value={draft.maxUsersPerStore ?? ''}
                      placeholder="Unlimited"
                      onChange={(e) =>
                        updatePlanDraft(plan, {
                          maxUsersPerStore: e.target.value === '' ? null : Math.max(1, Number(e.target.value)),
                        })
                      }
                      className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
                    />
                  </label>
                </div>

                {plan.tier === 'TRIAL' && (
                  <div className="max-w-xs">
                    <label className="text-xs font-semibold text-foreground">
                      Trial Duration (Days)
                      <input
                        type="number"
                        min="1"
                        max="60"
                        value={draft.trialDurationDays ?? 3}
                        onChange={(e) =>
                          updatePlanDraft(plan, { trialDurationDays: Math.max(1, Number(e.target.value || 3)) })
                        }
                        className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono font-bold"
                      />
                    </label>
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Feature Flags
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {FEATURE_LABELS.map((feat) => {
                      const enabled = Boolean(draft.featureFlags?.[feat.key]);
                      return (
                        <label
                          key={feat.key}
                          className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[13px] font-semibold cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(e) =>
                              updatePlanDraft(plan, {
                                featureFlags: {
                                  ...draft.featureFlags,
                                  [feat.key]: e.target.checked,
                                },
                              })
                            }
                            className="h-3.5 w-3.5 rounded text-primary"
                          />
                          <span>{feat.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* TAB 1B: PENDING PAYMENTS VERIFICATION */}
      {section === 'payments' && (
        <div className="mt-5">
          <BillingPaymentsTab mode="payments" />
        </div>
      )}

      {/* TAB 1C: PLATFORM PAYMENT RECEIVING ACCOUNTS & MASTER SUPER ADMIN SECURITY */}
      {section === 'settings' && (
        <div className="mt-5 space-y-6">
          <PlatformSessionsSummaryBanner />
          <SecuritySessionsPanel />
          <BillingPaymentsTab mode="accounts" />
        </div>
      )}

      {/* TAB 2B: DEDICATED REAL-TIME SECURITY, ACTIVE SESSIONS & ACTIVITY AUDIT LOG */}
      {section === 'audit' && (
        <div className="mt-5 space-y-6">
          <PlatformSessionsMonitor />
          <AuditLogViewer scope="platform" />
        </div>
      )}

      {/* TAB 3: BACKUPS & SYSTEM HEALTH */}
      {section === 'backups' && (
        <div className="mt-5 space-y-6">
          <PlatformSessionsSummaryBanner />
          <BackupsHealthTab />
          <AuditLogViewer scope="platform" />
        </div>
      )}

      {/* MODAL 1: CHANGE PLAN / EXTEND TRIAL / MANUAL PAYMENT ACTIVATION */}
      {planModalCompany && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setPlanModalCompany(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black text-foreground">Manage Plan &amp; Subscription</h3>
                <p className="text-[13px] text-muted-foreground">{planModalCompany.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPlanModalCompany(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-foreground mb-1">Select Plan Tier</label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {(['TRIAL', 'SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'] as PlanTierKey[]).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setSelectedTier(tier)}
                      className={cn(
                        'h-9 rounded-xl border text-xs font-bold transition-all px-1 truncate',
                        selectedTier === tier
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {tier === 'SIMPLE_SHOP' ? 'SIMPLE' : tier}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
                <p className="text-[13px] font-bold text-foreground">Quick Extend 3-Day Free Trial</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={planMutation.isPending}
                    onClick={() =>
                      planMutation.mutate({ companyId: planModalCompany.id, extendTrialDays: 3 })
                    }
                    className="flex-1 h-8 rounded-lg border border-blue-500/40 bg-blue-500/10 text-[13px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white"
                  >
                    +3 Days Trial
                  </button>
                  <button
                    type="button"
                    disabled={planMutation.isPending}
                    onClick={() =>
                      planMutation.mutate({ companyId: planModalCompany.id, extendTrialDays: 7 })
                    }
                    className="flex-1 h-8 rounded-lg border border-blue-500/40 bg-blue-500/10 text-[13px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white"
                  >
                    +7 Days Trial
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2.5">
                <p className="text-[13px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Manual Payment Activation (Bank / JazzCash / EasyPaisa)</span>
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={paymentChannel}
                    onChange={(e) => setPaymentChannel(e.target.value)}
                    className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
                  >
                    <option value="JazzCash">JazzCash</option>
                    <option value="EasyPaisa">EasyPaisa</option>
                    <option value="Bank / Raast">Bank / Raast</option>
                    <option value="Cash">Cash Receipt</option>
                  </select>
                  <input
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="TID / Ref # (opt)"
                    className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-mono"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={planMutation.isPending}
                    onClick={() =>
                      planMutation.mutate({
                        companyId: planModalCompany.id,
                        planTier: selectedTier === 'TRIAL' ? 'BASIC' : selectedTier,
                        activateDays: 30,
                        paymentChannel,
                        paymentReference: paymentReference.trim() || undefined,
                      })
                    }
                    className="flex-1 h-9 rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Activate 30 Days
                  </button>
                  <button
                    type="button"
                    disabled={planMutation.isPending}
                    onClick={() =>
                      planMutation.mutate({
                        companyId: planModalCompany.id,
                        planTier: selectedTier === 'TRIAL' ? 'PRO' : selectedTier,
                        activateDays: 365,
                        paymentChannel,
                        paymentReference: paymentReference.trim() || undefined,
                      })
                    }
                    className="flex-1 h-9 rounded-xl bg-primary text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    Activate 365 Days
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={planMutation.isPending}
                onClick={() => planMutation.mutate({ companyId: planModalCompany.id, planTier: selectedTier })}
                className="w-full h-9 rounded-xl border border-border bg-background text-xs font-bold text-foreground hover:bg-muted"
              >
                Apply Tier Change Only ({selectedTier})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: OVERRIDE ENTERPRISE LIMITS */}
      {limitsModalCompany && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setLimitsModalCompany(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black text-foreground">Override Company Limits</h3>
                <p className="text-[13px] text-muted-foreground">{limitsModalCompany.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setLimitsModalCompany(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                limitsMutation.mutate({
                  companyId: limitsModalCompany.id,
                  maxStores: unlimitedStores ? null : Math.max(1, Number(customMaxStores || 1)),
                  maxUsersPerStore: unlimitedUsers ? null : Math.max(1, Number(customMaxUsers || 1)),
                });
              }}
              className="space-y-3 text-xs"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-foreground">Max Stores / Branches</label>
                  <label className="inline-flex items-center gap-1.5 text-[13px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={unlimitedStores}
                      onChange={(e) => setUnlimitedStores(e.target.checked)}
                    />
                    <span>Unlimited</span>
                  </label>
                </div>
                <input
                  type="number"
                  min="1"
                  disabled={unlimitedStores}
                  value={unlimitedStores ? '' : customMaxStores}
                  onChange={(e) => setCustomMaxStores(e.target.value)}
                  placeholder={unlimitedStores ? 'Unlimited' : 'e.g. 10'}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono disabled:opacity-50"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-foreground">Max Users per Store</label>
                  <label className="inline-flex items-center gap-1.5 text-[13px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={unlimitedUsers}
                      onChange={(e) => setUnlimitedUsers(e.target.checked)}
                    />
                    <span>Unlimited</span>
                  </label>
                </div>
                <input
                  type="number"
                  min="1"
                  disabled={unlimitedUsers}
                  value={unlimitedUsers ? '' : customMaxUsers}
                  onChange={(e) => setCustomMaxUsers(e.target.value)}
                  placeholder={unlimitedUsers ? 'Unlimited' : 'e.g. 25'}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono disabled:opacity-50"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLimitsModalCompany(null)}
                  className="flex-1 h-9 rounded-xl border border-border bg-background text-xs font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={limitsMutation.isPending}
                  className="flex-1 h-9 rounded-xl bg-primary text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {limitsMutation.isPending ? 'Saving...' : 'Save Limits'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* MODAL 2B: CUSTOM SUBSCRIPTION PER COMPANY / STORE */}
      {customSubModalCompany && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setCustomSubModalCompany(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Brand Header (#0B1E3B -> #1D4ED8) */}
            <div
              className="flex items-center justify-between px-6 py-4 text-white"
              style={{ background: 'linear-gradient(135deg, #0B1E3B 0%, #1D4ED8 100%)' }}
            >
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-300" />
                  <h3 className="text-base font-black tracking-tight">Custom Subscription Deal</h3>
                  {customSubModalCompany.isCustom && (
                    <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold uppercase">
                      Active Custom Override
                    </span>
                  )}
                </div>
                <p className="text-xs text-blue-100 mt-0.5">
                  {customSubModalCompany.name} · Base Tier: <strong>{customSubModalCompany.planTier}</strong> (does not affect public pricing tiers)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomSubModalCompany(null)}
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white transition-colors"
                aria-label="Close custom subscription modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setCustomSubError(null);
                const priceNum = Number(customSubPricePkr === '' ? 0 : customSubPricePkr);
                if (!Number.isFinite(priceNum) || priceNum < 0) {
                  setCustomSubError('Please enter a valid non-negative monthly price in PKR.');
                  return;
                }
                const parsedStores = customSubUnlimitedStores ? null : Number(customSubMaxStores);
                if (!customSubUnlimitedStores && (!Number.isInteger(parsedStores) || (parsedStores ?? 0) < 1)) {
                  setCustomSubError('Max Stores must be a whole number ≥ 1, or check Unlimited.');
                  return;
                }
                const parsedUsers = customSubUnlimitedUsers ? null : Number(customSubMaxUsers);
                if (!customSubUnlimitedUsers && (!Number.isInteger(parsedUsers) || (parsedUsers ?? 0) < 1)) {
                  setCustomSubError('Max Users per Store must be a whole number ≥ 1, or check Unlimited.');
                  return;
                }

                const payload: UpsertCustomSubscriptionPayload = {
                  isCustom: customSubEnabled,
                  customPlanName: customSubPlanName.trim() || `Custom Deal - ${customSubModalCompany.name}`,
                  customPricePkr: priceNum,
                  customMaxStores: parsedStores,
                  customMaxUsersPerStore: parsedUsers,
                  customFeatureFlags: customSubFlags,
                  customBillingNotes: customSubNotes.trim() || null,
                  customExpiresAt: customSubExpiresAt.trim() ? new Date(`${customSubExpiresAt.trim()}T23:59:59.000Z`).toISOString() : null,
                };
                saveCustomSubMutation.mutate({ tenantId: customSubModalCompany.id, data: payload });
              }}
              className="p-6 space-y-5 text-xs max-h-[80vh] overflow-y-auto"
            >
              {customSubError && (
                <div className="rounded-xl border border-red-300 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-4 py-3 text-xs font-semibold text-[#DC2626] dark:text-red-300">
                  {customSubError}
                </div>
              )}

              {/* Enable Custom Subscription Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-4 py-3">
                <div>
                  <p className="font-bold text-sm text-foreground">Enable Custom Subscription</p>
                  <p className="text-xs text-muted-foreground">
                    Overrides base {customSubModalCompany.planTier} limits, pricing, and feature flags for this company only.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customSubEnabled}
                    onChange={(e) => setCustomSubEnabled(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:bg-[#1D4ED8] after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
                </label>
              </div>

              {/* Custom Plan Name & Price */}
              <div className={cn('grid grid-cols-1 sm:grid-cols-2 gap-4', !customSubEnabled && 'opacity-50 pointer-events-none')}>
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground">Custom Plan Label</label>
                  <input
                    type="text"
                    value={customSubPlanName}
                    onChange={(e) => setCustomSubPlanName(e.target.value)}
                    placeholder="e.g. Enterprise Custom - XYZ Mart"
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground">Custom Monthly Price (PKR)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={customSubPricePkr}
                    onChange={(e) => setCustomSubPricePkr(e.target.value)}
                    placeholder="e.g. 8500"
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm font-mono font-bold text-foreground"
                  />
                </div>
              </div>

              {/* Branch & User Limits */}
              <div className={cn('grid grid-cols-1 sm:grid-cols-2 gap-4', !customSubEnabled && 'opacity-50 pointer-events-none')}>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-foreground">Max Stores / Branches</label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-blue-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={customSubUnlimitedStores}
                        onChange={(e) => setCustomSubUnlimitedStores(e.target.checked)}
                      />
                      <span>Unlimited</span>
                    </label>
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    disabled={customSubUnlimitedStores}
                    value={customSubUnlimitedStores ? '' : customSubMaxStores}
                    onChange={(e) => setCustomSubMaxStores(e.target.value)}
                    placeholder={customSubUnlimitedStores ? 'Unlimited branches' : 'e.g. 10'}
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm font-mono disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-foreground">Max Users per Store</label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-blue-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={customSubUnlimitedUsers}
                        onChange={(e) => setCustomSubUnlimitedUsers(e.target.checked)}
                      />
                      <span>Unlimited</span>
                    </label>
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    disabled={customSubUnlimitedUsers}
                    value={customSubUnlimitedUsers ? '' : customSubMaxUsers}
                    onChange={(e) => setCustomSubMaxUsers(e.target.value)}
                    placeholder={customSubUnlimitedUsers ? 'Unlimited staff per store' : 'e.g. 15'}
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm font-mono disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Feature Flags */}
              <div className={cn('space-y-2', !customSubEnabled && 'opacity-50 pointer-events-none')}>
                <label className="block font-bold text-foreground">Feature Flags</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {CUSTOM_FEATURE_FLAG_OPTIONS.map((opt) => {
                    const checked = Boolean(customSubFlags[opt.key]);
                    return (
                      <label
                        key={opt.key}
                        className={cn(
                          'flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors',
                          checked
                            ? 'border-[#1D4ED8]/50 bg-[#EFF6FF]/60 dark:bg-blue-950/30'
                            : 'border-border bg-background hover:bg-muted/30',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setCustomSubFlags((prev) => ({
                              ...prev,
                              [opt.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-4 w-4 accent-[#1D4ED8]"
                        />
                        <div className="leading-snug">
                          <p className="font-bold text-foreground">{opt.label}</p>
                          <p className="text-[11px] text-muted-foreground">{opt.description}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Expiry Date & Internal Billing Notes */}
              <div className={cn('grid grid-cols-1 sm:grid-cols-2 gap-4', !customSubEnabled && 'opacity-50 pointer-events-none')}>
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground">
                    Custom Expiry Date <span className="font-normal text-muted-foreground">(Optional)</span>
                  </label>
                  <input
                    type="date"
                    value={customSubExpiresAt}
                    onChange={(e) => setCustomSubExpiresAt(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Leave blank for ongoing custom billing without automatic expiry.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground">Internal Billing Notes</label>
                  <textarea
                    rows={3}
                    value={customSubNotes}
                    onChange={(e) => setCustomSubNotes(e.target.value)}
                    placeholder="e.g. Negotiated annual B2B contract, Raast settlement every 1st of month..."
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground resize-none"
                  />
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <div>
                  {customSubModalCompany.isCustom && (
                    <button
                      type="button"
                      disabled={revertCustomSubMutation.isPending || saveCustomSubMutation.isPending}
                      onClick={() => revertCustomSubMutation.mutate(customSubModalCompany.id)}
                      className="inline-flex items-center gap-1.5 h-10 rounded-xl border border-red-300 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-3.5 text-xs font-bold text-[#DC2626] dark:text-red-300 hover:bg-[#DC2626] hover:text-white transition-colors disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{revertCustomSubMutation.isPending ? 'Reverting...' : 'Revert to Standard Plan'}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCustomSubModalCompany(null)}
                    className="h-10 rounded-xl border border-border bg-background px-4 text-xs font-bold text-muted-foreground hover:text-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saveCustomSubMutation.isPending || revertCustomSubMutation.isPending}
                    className="inline-flex items-center gap-1.5 h-10 rounded-xl bg-[#0B1E3B] hover:bg-[#1D4ED8] px-5 text-xs font-bold text-white shadow-sm transition-colors disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {saveCustomSubMutation.isPending
                        ? 'Saving...'
                        : customSubEnabled
                          ? 'Save Custom Subscription'
                          : 'Disable Custom & Revert'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: PERMANENTLY DELETE COMPANY (TYPE COMPANY NAME OR DELETE) */}
      {deleteCompanyModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setDeleteCompanyModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-red-300 dark:border-red-900 bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black text-[#DC2626] dark:text-red-400">Delete Company Permanently</h3>
                <p className="text-xs text-muted-foreground">{deleteCompanyModal.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteCompanyModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-red-200 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 p-3 text-xs text-[#DC2626] dark:text-red-300 space-y-1">
              <p className="font-bold">This action cannot be undone.</p>
              <p>
                All branches ({deleteCompanyModal.stores.length}), inventory records, sales history, and staff
                memberships for <strong>{deleteCompanyModal.name}</strong> will be permanently removed.
              </p>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="block font-bold text-foreground">
                Type <code className="font-mono text-[#DC2626]">{deleteCompanyModal.name}</code> or{' '}
                <code className="font-mono text-[#DC2626]">DELETE</code> to confirm:
              </label>
              <input
                value={deleteConfirmInput}
                onChange={(e) => setDeleteConfirmInput(e.target.value)}
                placeholder={deleteCompanyModal.name}
                className="w-full h-10 rounded-xl border border-red-300 dark:border-red-900 bg-background px-3 text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setDeleteCompanyModal(null)}
                className="h-9 rounded-xl border border-border px-4 text-xs font-bold text-muted-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  deleteCompanyMutation.isPending ||
                  (deleteConfirmInput.trim().toUpperCase() !== 'DELETE' &&
                    deleteConfirmInput.trim().toLowerCase() !== deleteCompanyModal.name.trim().toLowerCase())
                }
                onClick={() =>
                  deleteCompanyMutation.mutate({
                    companyId: deleteCompanyModal.id,
                    confirmText: deleteConfirmInput.trim(),
                  })
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deleteCompanyMutation.isPending ? 'Deleting...' : 'Delete Company'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: REMOVE SINGLE BRANCH CONFIRMATION */}
      {deleteStoreModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setDeleteStoreModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-red-300 dark:border-red-900 bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black text-[#DC2626] dark:text-red-400">Remove Store Branch</h3>
                <p className="text-xs text-muted-foreground">{deleteStoreModal.companyName}</p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteStoreModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-foreground leading-relaxed">
              Permanently remove branch <strong>{deleteStoreModal.storeName}</strong> ({deleteStoreModal.city})? Historical
              company sales remain archived, while this branch register will be removed.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setDeleteStoreModal(null)}
                className="h-9 rounded-xl border border-border px-4 text-xs font-bold text-muted-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteStoreMutation.isPending}
                onClick={() => deleteStoreMutation.mutate(deleteStoreModal.storeId)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deleteStoreMutation.isPending ? 'Removing...' : 'Remove Branch'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
