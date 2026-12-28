'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Bell, Building2, CheckCircle2, CreditCard, Crown, FileText, KeyRound, Lock, MapPin, MessageCircle, Palette, Percent, Plus, Printer, Save, ShieldCheck, Trash2, Users } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AccessNotGrantedBanner } from '@/components/auth/permission-guard';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { AuditLogViewer } from '@/components/settings/audit-log-viewer';
import { BrandingReceiptDesigner } from '@/components/settings/branding-receipt-designer';
import { DataBackupsSection } from '@/components/settings/data-backups-section';
import { LoyaltyConfigSection } from '@/components/settings/loyalty-config-section';
import { NotificationsConfigSection } from '@/components/settings/notifications-config-section';
import { SecuritySessionsPanel } from '@/components/settings/security-sessions-panel';
import { StoreStaffIdsPanel } from '@/components/settings/staff-ids-panel';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/contexts/auth-context';
import {
  DEFAULT_LABEL_PREFERENCES,
  LABEL_FORMAT_META,
  loadLabelPreferences,
  saveLabelPreferences,
  type LabelFormatId,
  type LabelPrintPreferences,
} from '@/lib/label-settings';
import { resources } from '@/lib/resources';
import {
  DEFAULT_WHATSAPP_SETTINGS,
  loadWhatsAppSettings,
  saveWhatsAppSettings,
  type WhatsAppSettings,
} from '@/lib/whatsapp';

const schema = z.object({
  name: z.string().min(2, 'Enter a business name'),
  slug: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  currency: z.string().min(3).max(3),
  timezone: z.string().min(3),
  ntn: z.string().optional(),
  strn: z.string().optional(),
  fbrPosId: z.string().optional(),
  fbrApiUrl: z.string().optional(),
  fbrToken: z.string().optional(),
  defaultTaxRate: z.coerce.number().min(0).max(100).optional(),
  isFbrEnabled: z.boolean().optional(),
});
type FormValues = z.infer<typeof schema>;

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { user, refetch: refetchAuth } = useAuth();
  const normalizedRole = String(user?.role?.name ?? '').toUpperCase();
  const isSalesperson = Boolean(
    user &&
      (user.storeRole === 'SALESPERSON' ||
        (!user.storeRole && (normalizedRole === 'CASHIER' || normalizedRole === 'SALESPERSON'))),
  );
  const [activeSettingsTab, setActiveSettingsTab] = useState<
    'invoice' | 'branding' | 'loyalty' | 'notifications' | 'tax' | 'security' | 'staff-ids' | 'workspace'
  >('invoice');
  const [showAddBranch, setShowAddBranch] = useState(false);
  const [branchName, setBranchName] = useState('');
  const [branchCity, setBranchCity] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchPhone, setBranchPhone] = useState('');
  const [branchError, setBranchError] = useState<string | null>(null);

  // Tax & GST Rules state
  const [taxName, setTaxName] = useState('');
  const [taxRateVal, setTaxRateVal] = useState('');
  const [taxPctCode, setTaxPctCode] = useState('');
  const [taxIsDefault, setTaxIsDefault] = useState(false);
  const [taxError, setTaxError] = useState<string | null>(null);

  // Security & POS Rules state
  const [maxDiscountPct, setMaxDiscountPct] = useState('5');
  const [requirePinReturns, setRequirePinReturns] = useState(true);
  const [blindClose, setBlindClose] = useState(false);
  const [securitySavedMsg, setSecuritySavedMsg] = useState<string | null>(null);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinSavedMsg, setPinSavedMsg] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  // Printing & Hardware (Receipts & Barcode Labels) state
  const labelPrefScopeId = user?.activeStore?.id ?? user?.activeBusinessId;
  const [labelPrefs, setLabelPrefs] = useState<LabelPrintPreferences>(DEFAULT_LABEL_PREFERENCES);
  const [labelPrefsSavedMsg, setLabelPrefsSavedMsg] = useState<string | null>(null);

  // WhatsApp Receipt & Khata Reminder Templates state
  const [waSettings, setWaSettings] = useState<WhatsAppSettings>(DEFAULT_WHATSAPP_SETTINGS);
  const [waSavedMsg, setWaSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setLabelPrefs(loadLabelPreferences(labelPrefScopeId));
    setWaSettings(loadWhatsAppSettings(labelPrefScopeId));
  }, [labelPrefScopeId]);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      currency: 'PKR',
      timezone: 'Asia/Karachi',
      ntn: '',
      strn: '',
      fbrPosId: '',
      fbrApiUrl: '',
      fbrToken: '',
      defaultTaxRate: 0,
      isFbrEnabled: false,
    },
  });
  const businesses = useQuery({ queryKey: ['businesses'], queryFn: resources.businesses, enabled: !isSalesperson });
  const storesQuery = useQuery({ queryKey: ['stores'], queryFn: resources.stores, enabled: !isSalesperson });
  const taxRulesQuery = useQuery({ queryKey: ['tax-rules'], queryFn: resources.taxRules, enabled: !isSalesperson });
  const securityQuery = useQuery({
    queryKey: ['pos-security-settings'],
    queryFn: resources.posSecuritySettings,
    enabled: !isSalesperson,
  });

  useEffect(() => {
    if (securityQuery.data) {
      setMaxDiscountPct(String(securityQuery.data.maxSalespersonDiscountPercent ?? 5));
      setRequirePinReturns(Boolean(securityQuery.data.requireManagerPinForReturns));
      setBlindClose(Boolean(securityQuery.data.blindShiftClose));
    }
  }, [securityQuery.data]);

  const updateSecurityMutation = useMutation({
    mutationFn: () =>
      resources.updatePosSecuritySettings({
        maxSalespersonDiscountPercent: Number(maxDiscountPct || 0),
        requireManagerPinForReturns: requirePinReturns,
        blindShiftClose: blindClose,
      }),
    onSuccess: () => {
      setSecurityError(null);
      setSecuritySavedMsg('Security & POS control rules updated.');
      queryClient.invalidateQueries({ queryKey: ['pos-security-settings'] });
      queryClient.invalidateQueries({ queryKey: ['current-register-shift'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setSecuritySavedMsg(null);
      setSecurityError(err?.response?.data?.message || err?.message || 'Could not update security rules');
    },
  });

  const updatePinMutation = useMutation({
    mutationFn: () => resources.setManagerPin(newPin.trim()),
    onSuccess: () => {
      setNewPin('');
      setConfirmPin('');
      setPinError(null);
      setPinSavedMsg('Your personal 4-digit Manager Override PIN has been securely hashed and saved.');
      queryClient.invalidateQueries({ queryKey: ['pos-security-settings'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setPinSavedMsg(null);
      setPinError(err?.response?.data?.message || err?.message || 'Could not save manager PIN');
    },
  });

  const createTaxRuleMutation = useMutation({
    mutationFn: () =>
      resources.createTaxRule({
        name: taxName.trim() || `${taxRateVal}% GST`,
        rate: Number(taxRateVal),
        pctCode: taxPctCode.trim() || undefined,
        isDefault: taxIsDefault,
      }),
    onSuccess: () => {
      setTaxName('');
      setTaxRateVal('');
      setTaxPctCode('');
      setTaxIsDefault(false);
      setTaxError(null);
      queryClient.invalidateQueries({ queryKey: ['tax-rules'] });
      queryClient.invalidateQueries({ queryKey: ['pos-tax-rules'] });
      queryClient.invalidateQueries({ queryKey: ['businesses'] });
      queryClient.invalidateQueries({ queryKey: ['pos-business'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setTaxError(err?.response?.data?.message || err?.message || 'Could not add GST slab');
    },
  });

  const setDefaultTaxMutation = useMutation({
    mutationFn: (ruleId: string) => resources.updateTaxRule(ruleId, { isDefault: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tax-rules'] });
      queryClient.invalidateQueries({ queryKey: ['pos-tax-rules'] });
      queryClient.invalidateQueries({ queryKey: ['businesses'] });
      queryClient.invalidateQueries({ queryKey: ['pos-business'] });
    },
  });

  const deleteTaxRuleMutation = useMutation({
    mutationFn: (ruleId: string) => resources.deleteTaxRule(ruleId),
    onSuccess: () => {
      setTaxError(null);
      queryClient.invalidateQueries({ queryKey: ['tax-rules'] });
      queryClient.invalidateQueries({ queryKey: ['pos-tax-rules'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setTaxError(err?.response?.data?.message || err?.message || 'Could not remove GST slab');
    },
  });
  const createBranchMutation = useMutation({
    mutationFn: () =>
      resources.createStore({
        name: branchName.trim(),
        city: branchCity.trim(),
        address: branchAddress.trim() || undefined,
        phone: branchPhone.trim() || undefined,
      }),
    onSuccess: async () => {
      setShowAddBranch(false);
      setBranchName('');
      setBranchCity('');
      setBranchAddress('');
      setBranchPhone('');
      setBranchError(null);
      await refetchAuth();
      await queryClient.invalidateQueries({ queryKey: ['stores'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBranchError(err?.response?.data?.message || err?.message || 'Could not create branch');
    },
  });
  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const existing = businesses.data?.[0];
      return existing ? resources.updateBusiness(existing.id, values) : resources.createBusiness(values);
    },
    onSuccess: (business) => {
      window.localStorage.setItem('dharix-tenant-id', business.id);
      form.reset({
        name: business.name,
        slug: business.slug,
        phone: business.phone ?? '',
        address: business.address ?? '',
        currency: business.currency,
        timezone: business.timezone,
        ntn: business.ntn ?? '',
        strn: business.strn ?? '',
        fbrPosId: business.fbrPosId ?? '',
        fbrApiUrl: business.fbrApiUrl ?? '',
        fbrToken: business.fbrToken ?? '',
        defaultTaxRate: Number(business.defaultTaxRate ?? 0),
        isFbrEnabled: Boolean(business.isFbrEnabled),
      });
    },
  });
  useEffect(() => {
    const business = businesses.data?.[0];
    if (business && !form.getValues('name')) {
      form.reset({
        name: business.name,
        slug: business.slug,
        phone: business.phone ?? '',
        address: business.address ?? '',
        currency: business.currency,
        timezone: business.timezone,
        ntn: business.ntn ?? '',
        strn: business.strn ?? '',
        fbrPosId: business.fbrPosId ?? '',
        fbrApiUrl: business.fbrApiUrl ?? '',
        fbrToken: business.fbrToken ?? '',
        defaultTaxRate: Number(business.defaultTaxRate ?? 0),
        isFbrEnabled: Boolean(business.isFbrEnabled),
      });
      window.localStorage.setItem('dharix-tenant-id', business.id);
    }
  }, [businesses.data, form]);

  if (isSalesperson) {
    return (
      <PageContainer>
        <AccessNotGrantedBanner message="Access not granted for this user. Contact the Store Owner or Manager to request permission." />
      </PageContainer>
    );
  }

  if (businesses.isLoading) return <PageContainer><LoadingState label="Loading workspace settings" /></PageContainer>;
  if (businesses.isError) return <PageContainer><ErrorState description="The business profile could not be loaded." /></PageContainer>;
  const onSubmit = (values: FormValues) => mutation.mutate(values);

  return (
    <PageContainer>
      <PageHeader
        title="Settings & Store Configuration"
        description="Cleanly separated configuration tabs for Invoice Setup, White-Label Branding, Tax & FBR, Security PIN Rules, and Store Staff IDs."
        eyebrow="Workspace"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/invoice-setup"
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-all"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Standalone Invoice Setup</span>
            </Link>
            <Link
              href="/settings/subscription"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground hover:bg-muted transition-all"
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>Subscription</span>
            </Link>
          </div>
        }
      />

      {/* Clean Dedicated Settings Tabs (Unified Floating Pill Track) */}
      <div className="mt-5 dharix-tab-track">
        {(
          [
            { id: 'invoice', label: 'Invoice Setup', icon: FileText },
            { id: 'branding', label: 'Branding & Theme', icon: Palette },
            { id: 'loyalty', label: 'Loyalty & Promotions', icon: Award },
            { id: 'notifications', label: 'Notifications & Alerts', icon: Bell },
            { id: 'tax', label: 'Tax & FBR Compliance', icon: Percent },
            { id: 'security', label: 'Security & POS PINs', icon: ShieldCheck },
            { id: 'staff-ids', label: 'Store Staff IDs', icon: KeyRound },
            { id: 'workspace', label: 'Branches, Data & Hardware', icon: Building2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSettingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSettingsTab(tab.id)}
              className={`inline-flex items-center gap-1.5 ${
                active ? 'dharix-tab-active' : 'dharix-tab-idle'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: INVOICE SETUP ONLY (Zero clutter) */}
      {activeSettingsTab === 'invoice' && (
        <div className="mt-6">
          <BrandingReceiptDesigner mode="invoice" />
        </div>
      )}

      {/* TAB 2: STORE BRANDING & THEME ONLY */}
      {activeSettingsTab === 'branding' && (
        <div className="mt-6">
          <BrandingReceiptDesigner mode="branding" />
        </div>
      )}

      {/* TAB 2B: LOYALTY & PROMOTIONS CONFIG */}
      {activeSettingsTab === 'loyalty' && (
        <div className="mt-6">
          <LoyaltyConfigSection />
        </div>
      )}

      {/* TAB 2C: NOTIFICATIONS & ALERTS */}
      {activeSettingsTab === 'notifications' && (
        <div className="mt-6">
          <NotificationsConfigSection />
        </div>
      )}

      {/* TAB 5: STORE STAFF LOGIN IDS (OWN-001 / MGR-001 / SLS-001) */}
      {activeSettingsTab === 'staff-ids' && (
        <div className="mt-6 space-y-4">
          <StoreStaffIdsPanel />
          <div className="grid gap-4 md:grid-cols-2">
            <Link href="/settings/users">
              <Card className="hover:border-primary/50 transition-colors cursor-pointer">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Users className="h-4 w-4" />
                    Legacy Team &amp; Roles Directory
                  </CardTitle>
                  <CardDescription className="text-xs">View workspace role permissions matrix</CardDescription>
                </CardHeader>
              </Card>
            </Link>
            <Link href="/settings/subscription">
              <Card className="hover:border-primary/50 transition-colors cursor-pointer">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <CreditCard className="h-4 w-4" />
                    Subscription Seat Limits
                  </CardTitle>
                  <CardDescription className="text-xs">Manage branch and staff seat quotas</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </div>
        </div>
      )}

      {/* TAB 6: BRANCHES / MULTI-STORE MANAGEMENT */}
      {activeSettingsTab === 'workspace' && storesQuery.data && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-foreground">
                  Store Branches ({storesQuery.data.stores.length} /{' '}
                  {storesQuery.data.company.maxStores === null ? 'Unlimited' : storesQuery.data.company.maxStores})
                </h3>
                <p className="text-xs text-muted-foreground">
                  {storesQuery.data.company.planTier} Plan · Switch active branches from the sidebar store card.
                </p>
              </div>
            </div>

            {storesQuery.data.canAddStore ? (
              <button
                type="button"
                onClick={() => setShowAddBranch((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 transition-all"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{showAddBranch ? 'Close' : 'Add City Branch'}</span>
              </button>
            ) : (
              <Link
                href="/subscription"
                title={
                  storesQuery.data.company.planTier === 'TRIAL'
                    ? 'Multi-branch creation is locked during the 3-day free trial — upgrade to Pro or Enterprise'
                    : `Branch limit reached (${storesQuery.data.stores.length}/${storesQuery.data.company.maxStores}) — upgrade to add more branches`
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Upgrade to Add Branch</span>
                <Crown className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {showAddBranch && storesQuery.data.canAddStore && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createBranchMutation.mutate();
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-border bg-muted/30 p-4"
            >
              {branchError && (
                <p className="sm:col-span-2 lg:col-span-4 text-xs font-semibold text-destructive">{branchError}</p>
              )}
              <label className="text-xs font-semibold text-foreground">
                Branch Name *
                <input
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="e.g. Super Mart — Clifton"
                  className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </label>
              <label className="text-xs font-semibold text-foreground">
                City *
                <input
                  required
                  value={branchCity}
                  onChange={(e) => setBranchCity(e.target.value)}
                  placeholder="e.g. Karachi"
                  className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </label>
              <label className="text-xs font-semibold text-foreground">
                Phone
                <input
                  value={branchPhone}
                  onChange={(e) => setBranchPhone(e.target.value)}
                  placeholder="021-35812345"
                  className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </label>
              <label className="text-xs font-semibold text-foreground">
                Address
                <input
                  value={branchAddress}
                  onChange={(e) => setBranchAddress(e.target.value)}
                  placeholder="Block 4, Clifton"
                  className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </label>
              <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddBranch(false)}
                  className="rounded-xl border border-border px-3.5 py-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBranchMutation.isPending || !branchName.trim() || !branchCity.trim()}
                  className="rounded-xl bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground disabled:opacity-50"
                >
                  {createBranchMutation.isPending ? 'Creating Branch...' : 'Create Branch'}
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {storesQuery.data.stores.map((store) => (
              <div key={store.id} className="rounded-xl border border-border bg-background p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-xs text-foreground truncate">{store.name}</p>
                  <span className="shrink-0 rounded bg-emerald-500/10 px-1.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    {store.registerNumber}
                  </span>
                </div>
                <p className="text-[13px] text-muted-foreground flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span>{store.city}{store.address ? ` · ${store.address}` : ''}</span>
                </p>
                {store._count && (
                  <p className="text-xs text-muted-foreground pt-1 border-t border-border/60">
                    {store._count.products} products · {store._count.sales} sales
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: TAX & GST RULES CONFIGURATION (COMPANY_OWNER & STORE_MANAGER only) */}
      {activeSettingsTab === 'tax' && (
      <section className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Percent className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-foreground">Tax &amp; GST Rules (POS Slabs)</h3>
              <p className="text-xs text-muted-foreground">
                Configure pre-approved GST slabs and default POS tax rate. Salespersons can only select from these slabs.
              </p>
            </div>
          </div>
          <span className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-bold text-muted-foreground">
            {(taxRulesQuery.data ?? []).length} Active Slabs
          </span>
        </div>

        {taxError && (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
            {taxError}
          </p>
        )}

        {/* Active GST Slabs Grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(taxRulesQuery.data ?? []).map((rule) => (
            <div
              key={rule.id}
              className={`rounded-xl border p-3.5 space-y-2 transition-colors ${
                rule.isDefault ? 'border-primary bg-primary/5' : 'border-border bg-background'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-black text-foreground">{Number(rule.rate)}%</p>
                  <p className="text-xs font-semibold text-muted-foreground">{rule.name}</p>
                </div>
                {rule.isDefault ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary">
                    <CheckCircle2 className="h-3 w-3" />
                    Default
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={setDefaultTaxMutation.isPending}
                    onClick={() => setDefaultTaxMutation.mutate(rule.id)}
                    className="rounded-lg border border-border px-2 py-0.5 text-xs font-bold text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                  >
                    Set Default
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between pt-1.5 border-t border-border/60 text-xs text-muted-foreground">
                <span className="font-mono">PCT: {rule.pctCode || '00000000'}</span>
                {(taxRulesQuery.data ?? []).length > 1 && (
                  <button
                    type="button"
                    disabled={deleteTaxRuleMutation.isPending}
                    onClick={() => deleteTaxRuleMutation.mutate(rule.id)}
                    className="inline-flex items-center gap-0.5 text-destructive hover:underline font-semibold"
                  >
                    <Trash2 className="h-3 w-3" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Add New GST Slab Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (taxRateVal === '') return;
            createTaxRuleMutation.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end rounded-xl border border-dashed border-border bg-muted/20 p-4"
        >
          <label className="text-xs font-semibold text-foreground lg:col-span-2">
            Slab Label
            <input
              required
              value={taxName}
              onChange={(e) => setTaxName(e.target.value)}
              placeholder="e.g. 12% Bakery / Reduced GST"
              className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
            />
          </label>
          <label className="text-xs font-semibold text-foreground">
            Rate (%) *
            <input
              required
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={taxRateVal}
              onChange={(e) => setTaxRateVal(e.target.value)}
              placeholder="12"
              className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
            />
          </label>
          <label className="text-xs font-semibold text-foreground">
            PCT Code
            <input
              value={taxPctCode}
              onChange={(e) => setTaxPctCode(e.target.value)}
              placeholder="00000000"
              className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-mono"
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <label className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={taxIsDefault}
                onChange={(e) => setTaxIsDefault(e.target.checked)}
                className="h-3.5 w-3.5 rounded text-primary"
              />
              <span>Default POS Rate</span>
            </label>
            <button
              type="submit"
              disabled={createTaxRuleMutation.isPending || taxRateVal === ''}
              className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{createTaxRuleMutation.isPending ? 'Adding...' : 'Add Slab'}</span>
            </button>
          </div>
        </form>
      </section>
      )}

      {/* TAB 4: SECURITY & POS RULES (Manager 4-Digit PIN Override & Shift Blind Close) */}
      {activeSettingsTab === 'security' && (
      <section className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-foreground">Security &amp; POS Control Rules</h3>
              <p className="text-xs text-muted-foreground">
                Control salesperson discount ceilings, return/refund PIN gates, blind register close, and your personal 4-digit override PIN.
              </p>
            </div>
          </div>
          <span className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-bold text-muted-foreground">
            {securityQuery.data?.hasPersonalPin ? 'Personal PIN Active' : 'PIN Not Set'}
          </span>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* POS Thresholds Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSecuritySavedMsg(null);
              updateSecurityMutation.mutate();
            }}
            className="rounded-xl border border-border bg-muted/20 p-4 space-y-3"
          >
            <h4 className="text-xs font-bold text-foreground">Counter Override Thresholds</h4>
            {securityError && (
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-[13px] font-semibold text-destructive">
                {securityError}
              </p>
            )}
            {securitySavedMsg && (
              <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[13px] font-semibold text-emerald-700 dark:text-emerald-400">
                {securitySavedMsg}
              </p>
            )}

            <label className="block text-xs font-semibold text-foreground">
              Max Salesperson Discount Without Manager PIN (%)
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={maxDiscountPct}
                onChange={(e) => setMaxDiscountPct(e.target.value)}
                className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
              />
              <span className="mt-1 block text-xs text-muted-foreground">
                Default: 5%. Discounts above this require a Manager&apos;s 4-digit PIN on POS.
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={requirePinReturns}
                onChange={(e) => setRequirePinReturns(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded text-primary"
              />
              <div>
                <span className="block text-xs font-bold text-foreground">Require Manager PIN for Returns / Refunds</span>
                <span className="block text-xs text-muted-foreground">
                  Prompt for a 4-digit Manager PIN whenever a salesperson switches POS into Return / Refund mode.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={blindClose}
                onChange={(e) => setBlindClose(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded text-primary"
              />
              <div>
                <span className="block text-xs font-bold text-foreground">Blind Shift Close (Hide Expected Cash from Salespersons)</span>
                <span className="block text-xs text-muted-foreground">
                  When enabled, salespersons enter counted cash blindly; Managers &amp; Owners still see expected cash and variance.
                </span>
              </div>
            </label>

            <button
              type="submit"
              disabled={updateSecurityMutation.isPending}
              className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{updateSecurityMutation.isPending ? 'Saving Rules...' : 'Save Security Rules'}</span>
            </button>
          </form>

          {/* Personal 4-Digit Manager Override PIN Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPinSavedMsg(null);
              if (!/^\d{4}$/.test(newPin.trim())) {
                setPinError('PIN must be exactly 4 numeric digits.');
                return;
              }
              if (newPin.trim() !== confirmPin.trim()) {
                setPinError('PIN confirmation does not match.');
                return;
              }
              setPinError(null);
              updatePinMutation.mutate();
            }}
            className="rounded-xl border border-border bg-muted/20 p-4 space-y-3"
          >
            <h4 className="text-xs font-bold text-foreground">Personal 4-Digit Manager Override PIN</h4>
            <p className="text-[13px] text-muted-foreground">
              Used at the POS counter to approve high discounts or refunds. Stored securely hashed in your StoreUser profile.
            </p>
            {pinError && (
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-[13px] font-semibold text-destructive">
                {pinError}
              </p>
            )}
            {pinSavedMsg && (
              <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[13px] font-semibold text-emerald-700 dark:text-emerald-400">
                {pinSavedMsg}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-foreground">
                New 4-Digit PIN
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-sm font-mono tracking-[0.4em] text-center"
                />
              </label>
              <label className="block text-xs font-semibold text-foreground">
                Confirm 4-Digit PIN
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-sm font-mono tracking-[0.4em] text-center"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={updatePinMutation.isPending || newPin.length !== 4}
              className="h-9 rounded-xl bg-foreground px-4 text-xs font-bold text-background shadow-xs hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{updatePinMutation.isPending ? 'Updating PIN...' : securityQuery.data?.hasPersonalPin ? 'Update Manager PIN' : 'Set 4-Digit PIN'}</span>
            </button>
          </form>
        </div>
      </section>
      )}

      {activeSettingsTab === 'security' && (
        <div className="mt-6 space-y-6">
          <SecuritySessionsPanel />
          <AuditLogViewer scope="tenant" />
        </div>
      )}

      {/* TAB 6: PRINTING & HARDWARE (Receipts & Barcode Labels) */}
      {activeSettingsTab === 'workspace' && (
      <section className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-foreground">
                Printing &amp; Hardware (Receipts &amp; Barcode Labels)
              </h3>
              <p className="text-xs text-muted-foreground">
                Configure thermal receipt width ({labelPrefs.receiptWidth}) and default barcode sticker / shelf-tag preferences for{' '}
                <strong>{user?.activeStore?.name ?? user?.activeBusinessName ?? 'this store'}</strong>.
              </p>
            </div>
          </div>
          {labelPrefsSavedMsg && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {labelPrefsSavedMsg}
            </span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveLabelPreferences(labelPrefs, labelPrefScopeId);
            setLabelPrefsSavedMsg('Printing & label defaults saved for this branch.');
            setTimeout(() => setLabelPrefsSavedMsg(null), 4000);
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-semibold text-foreground">
              POS Thermal Receipt Roll Width
              <select
                value={labelPrefs.receiptWidth}
                onChange={(e) =>
                  setLabelPrefs((p) => ({
                    ...p,
                    receiptWidth: e.target.value === '58mm' ? '58mm' : '80mm',
                  }))
                }
                className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
              >
                <option value="80mm">80mm Standard Thermal Receipt</option>
                <option value="58mm">58mm Compact Thermal Receipt</option>
              </select>
            </label>

            <label className="block text-xs font-semibold text-foreground lg:col-span-2">
              Default Barcode Label / Shelf-Tag Format
              <select
                value={labelPrefs.defaultFormat}
                onChange={(e) =>
                  setLabelPrefs((p) => ({
                    ...p,
                    defaultFormat: e.target.value as LabelFormatId,
                  }))
                }
                className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
              >
                {(Object.keys(LABEL_FORMAT_META) as LabelFormatId[]).map((key) => (
                  <option key={key} value={key}>
                    {LABEL_FORMAT_META[key].label}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold text-foreground">
                A4 Top (mm)
                <input
                  type="number"
                  min="0"
                  max="40"
                  step="0.5"
                  value={labelPrefs.a4MarginTopMm}
                  onChange={(e) =>
                    setLabelPrefs((p) => ({
                      ...p,
                      a4MarginTopMm: Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                    }))
                  }
                  className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-mono"
                />
              </label>
              <label className="block text-xs font-semibold text-foreground">
                A4 Left (mm)
                <input
                  type="number"
                  min="0"
                  max="30"
                  step="0.5"
                  value={labelPrefs.a4MarginLeftMm}
                  onChange={(e) =>
                    setLabelPrefs((p) => ({
                      ...p,
                      a4MarginLeftMm: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                    }))
                  }
                  className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-mono"
                />
              </label>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={labelPrefs.showStoreName}
                onChange={(e) => setLabelPrefs((p) => ({ ...p, showStoreName: e.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded text-primary"
              />
              <div>
                <span className="block text-xs font-bold text-foreground">Show Store Name</span>
                <span className="block text-xs text-muted-foreground">Print branch title on label header</span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={labelPrefs.showPrice}
                onChange={(e) => setLabelPrefs((p) => ({ ...p, showPrice: e.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded text-primary"
              />
              <div>
                <span className="block text-xs font-bold text-foreground">Show Price (Rs.)</span>
                <span className="block text-xs text-muted-foreground">Display bold PKR price on tags</span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={labelPrefs.showTaxStatus}
                onChange={(e) => setLabelPrefs((p) => ({ ...p, showTaxStatus: e.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded text-primary"
              />
              <div>
                <span className="block text-xs font-bold text-foreground">Show Tax Status</span>
                <span className="block text-xs text-muted-foreground">&ldquo;Incl. GST&rdquo; / &ldquo;Tax Exempt&rdquo; on shelf tags</span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={labelPrefs.showSerialBarcode}
                onChange={(e) => setLabelPrefs((p) => ({ ...p, showSerialBarcode: e.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded text-primary"
              />
              <div>
                <span className="block text-xs font-bold text-foreground">Show IMEI / Serial Barcode</span>
                <span className="block text-xs text-muted-foreground">Allow individual IMEI stickers on GRNs</span>
              </div>
            </label>
          </div>

          <button
            type="submit"
            className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-xs hover:bg-primary/90 inline-flex items-center gap-1.5"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Printing Defaults</span>
          </button>
        </form>
      </section>
      )}

      {/* WhatsApp Receipt & Khata Reminder Templates */}
      {activeSettingsTab === 'workspace' && (
      <section className="mt-6 rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-foreground">
                WhatsApp Receipts &amp; Khata Reminder Templates
              </h3>
              <p className="text-xs text-muted-foreground">
                Customize the header greeting and payment IBAN/JazzCash/EasyPaisa footer used on one-click WhatsApp receipts and Khata reminders.
              </p>
            </div>
          </div>
          {waSavedMsg && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {waSavedMsg}
            </span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveWhatsAppSettings(waSettings, labelPrefScopeId);
            setWaSavedMsg('WhatsApp message templates saved.');
            setTimeout(() => setWaSavedMsg(null), 4000);
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-xs font-semibold text-foreground">
              Receipt Header Greeting
              <input
                value={waSettings.headerNote}
                onChange={(e) => setWaSettings((s) => ({ ...s, headerNote: e.target.value }))}
                placeholder="Thank you for shopping with us!"
                className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
              />
            </label>
            <label className="block text-xs font-semibold text-foreground">
              Default Khata Reminder Language
              <select
                value={waSettings.defaultReminderLang}
                onChange={(e) =>
                  setWaSettings((s) => ({
                    ...s,
                    defaultReminderLang: e.target.value === 'english' ? 'english' : 'bilingual',
                  }))
                }
                className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
              >
                <option value="bilingual">Urdu / English Polite Reminder (Recommended)</option>
                <option value="english">English Formal Reminder</option>
              </select>
            </label>
          </div>

          <label className="block text-xs font-semibold text-foreground">
            Payment Footer Note (JazzCash / EasyPaisa / Bank Raast IBAN)
            <textarea
              rows={2}
              value={waSettings.footerNote}
              onChange={(e) => setWaSettings((s) => ({ ...s, footerNote: e.target.value }))}
              placeholder="e.g. EasyPaisa / JazzCash: 0300-1234567 | Meezan Bank Raast IBAN: PK00MEZN..."
              className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
            />
          </label>

          <button
            type="submit"
            className="h-9 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 inline-flex items-center gap-1.5"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save WhatsApp Templates</span>
          </button>
        </form>
      </section>
      )}

      {(activeSettingsTab === 'tax' || activeSettingsTab === 'workspace') && (
      <div className="mt-6">
        <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-6 rounded-2xl border border-border bg-card p-6 shadow-sm">
          {mutation.isError ? <ErrorState title="Could not save profile" description="Check the form and try again." /> : null}
          {mutation.isSuccess ? <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-400">Business profile &amp; tax settings saved successfully.</p> : null}

          {/* Store Profile Section */}
          <div className="space-y-4">
            <h3 className="font-bold text-sm text-foreground border-b border-border pb-2">Business &amp; Store Identity</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-semibold text-foreground">
                Store / Business Name
                <input {...form.register('name')} className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs" />
                {form.formState.errors.name && <span className="text-xs text-destructive">{form.formState.errors.name.message}</span>}
              </label>

              <label className="block text-xs font-semibold text-foreground">
                Store Slug
                <input {...form.register('slug')} className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs" />
              </label>

              <label className="block text-xs font-semibold text-foreground">
                Phone Number
                <input {...form.register('phone')} placeholder="042-31234567" className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs" />
              </label>

              <label className="block text-xs font-semibold text-foreground">
                Currency
                <input {...form.register('currency')} className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs uppercase" />
              </label>
            </div>

            <label className="block text-xs font-semibold text-foreground">
              Physical Address
              <input {...form.register('address')} placeholder="Shop #12, Commercial Market, Lahore" className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs" />
            </label>
          </div>

          {/* FBR Fiscalization & GST Setup */}
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <h3 className="font-bold text-sm text-foreground">FBR POS Fiscalization &amp; GST Tax</h3>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
                <input type="checkbox" {...form.register('isFbrEnabled')} className="rounded h-4 w-4 text-primary" />
                <span>Enable FBR Mode</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block text-xs font-semibold text-foreground">
                FBR POS ID
                <input {...form.register('fbrPosId')} placeholder="e.g. 78601" className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono" />
              </label>

              <label className="block text-xs font-semibold text-foreground">
                NTN (National Tax #)
                <input {...form.register('ntn')} placeholder="e.g. 1234567-8" className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono" />
              </label>

              <label className="block text-xs font-semibold text-foreground">
                STRN (Sales Tax #)
                <input {...form.register('strn')} placeholder="e.g. 9876543-2" className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono" />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-semibold text-foreground">
                FBR IMS API URL (Optional — Live/Sandbox Endpoint)
                <input
                  {...form.register('fbrApiUrl')}
                  placeholder="https://esp.fbr.gov.pk:8244/FBR/v1/api/Live/PostData"
                  className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono"
                />
                <span className="text-xs text-muted-foreground mt-0.5 block">
                  Leave blank for local sandbox fiscalization; failed remote calls auto-queue for retry.
                </span>
              </label>

              <label className="block text-xs font-semibold text-foreground">
                FBR IMS Bearer Token
                <input
                  type="password"
                  {...form.register('fbrToken')}
                  placeholder="••••••••••••"
                  className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono"
                />
              </label>
            </div>

            <label className="block text-xs font-semibold text-foreground">
              Default GST Tax Rate (%)
              <input type="number" step="0.1" min="0" max="100" {...form.register('defaultTaxRate')} placeholder="18" className="mt-1 block w-full sm:w-48 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold" />
              <span className="text-xs text-muted-foreground mt-0.5 block">Applied to standard POS checkout transactions unless overridden at checkout.</span>
            </label>
          </div>

          <button type="submit" disabled={mutation.isPending} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-all active:scale-95 disabled:opacity-60">
            <Save className="h-4 w-4" />
            {mutation.isPending ? 'Saving...' : 'Save Configuration'}
          </button>
        </form>

        {/* Data, Backups & Tenant JSON/CSV Exports (COMPANY_OWNER ONLY) */}
        {activeSettingsTab === 'workspace' && <DataBackupsSection />}
      </div>
      )}
    </PageContainer>
  );
}
